// Builds the static site into ./dist.
//
// 1. Copies ./public to ./dist.
// 2. Reads each work's Notion page (and its child pages and database rows),
//    downloads Notion-hosted images and files, and writes plain HTML pages:
//      /works/<id>/                 the work's detail page
//      /works/<id>/p/<pageId>/      a child page or database row under that work
// The site is Japanese only.
//
// NOTION_TOKEN is read from the environment (or .dev.vars when run locally).
// Without it, every detail page shows a "coming soon" note.

import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  NotionClient,
  escapeHtml,
  fetchBlocks,
  normalizePageId,
  renderBlocks,
  renderPageProperties,
} from "../src/notion.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const DIST = path.join(ROOT, "dist");
const ASSET_DIR = "notion-assets";

const SERIES_LABEL = {
  "build-log": "Build Log",
  "lab-log": "Lab Log",
  "dojo": "Dojo",
  "ops-notes": "Ops Notes",
  "before-ai": "Before AI",
};
// Status labels are written out in full: "WIP" is not familiar to Japanese readers.
const STATUS_LABEL = { public: "Public", private: "Private", wip: "Work in Progress" };
// UI strings for the detail pages (the site is Japanese only).
const T = {
  back: "← 作品一覧へ",
  pending: "詳しい説明は準備中です。",
  error: "説明を読み込めませんでした。",
  links: "リンク",
  untitled: "（無題）",
  linkedPage: "関連ページ",
  dbUnavailable: "このデータベースは表示できませんでした。",
  noRows: "まだ項目がありません。",
  moreRows: "先頭の100件を表示しています。",
  skipped: "（この部分は省略しました）",
  updated: "Notionから更新",
  openNotion: "Notionで見る ↗",
};

async function loadToken() {
  if (process.env.NOTION_TOKEN) return process.env.NOTION_TOKEN;
  const devVars = path.join(ROOT, ".dev.vars");
  if (!existsSync(devVars)) return null;
  const match = (await readFile(devVars, "utf8")).match(/^NOTION_TOKEN=(.+)$/m);
  return match ? match[1].trim() : null;
}

const workPath = (workId) => `/works/${workId}/`;
const subPath = (workId, pageId) => `/works/${workId}/p/${pageId}/`;

// ---------------------------------------------------------------------------
// Crawling Notion

/** Visits every block, including nested children. */
function walk(blocks, visit) {
  for (const block of blocks || []) {
    visit(block);
    if (block.children) walk(block.children, visit);
  }
}

/**
 * Loads a page and everything under it: child pages and database rows.
 * Results go into `pages` (id -> { title, properties, blocks }), shared by all works.
 * Returns the set of page IDs in this tree.
 */
async function crawl(client, pages, rootId, rootTitle) {
  const tree = new Set();
  const queue = [{ id: rootId, title: rootTitle, properties: null }];
  while (queue.length) {
    const item = queue.shift();
    const id = normalizePageId(item.id);
    if (tree.has(id)) continue;
    tree.add(id);
    if (!pages.has(id)) {
      const blocks = await fetchBlocks(client, id);
      pages.set(id, { title: item.title, properties: item.properties, blocks });
    }
    walk(pages.get(id).blocks, (block) => {
      if (block.type === "child_page") {
        queue.push({ id: block.id, title: block.child_page.title, properties: null });
      } else if (block.type === "child_database") {
        for (const row of block.database?.rows || []) {
          const titleProp = Object.values(row.properties || {}).find((p) => p.type === "title");
          const title = titleProp ? titleProp.title.map((t) => t.plain_text).join("") : "";
          queue.push({ id: row.id, title, properties: row.properties });
        }
      }
    });
  }
  return tree;
}

/** Downloads Notion-hosted images and files into dist and points blocks at the local copy. */
async function localizeFiles(blocks) {
  const types = new Set(["image", "file", "pdf", "video", "audio"]);
  const jobs = [];
  walk(blocks, (block) => {
    const value = block[block.type];
    if (!types.has(block.type) || value?.type !== "file" || !value.file?.url) return;
    if (value.file.url.startsWith(`/${ASSET_DIR}/`)) return;
    jobs.push(async () => {
      const remote = value.file.url;
      const ext = (path.extname(new URL(remote).pathname) || ".bin").toLowerCase().slice(0, 8);
      const name = `${createHash("sha1").update(block.id).digest("hex").slice(0, 16)}${ext}`;
      const target = path.join(DIST, ASSET_DIR, name);
      if (!existsSync(target)) {
        const res = await fetch(remote);
        if (!res.ok) throw new Error(`Download failed (${res.status}) for block ${block.id}`);
        await writeFile(target, Buffer.from(await res.arrayBuffer()));
      }
      value.file.url = `/${ASSET_DIR}/${name}`;
    });
  });
  for (const job of jobs) {
    try {
      await job();
    } catch (err) {
      console.warn(`  ! ${err.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// HTML

function layout({ title, description, header, bodyHtml }) {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} — Kackey</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&family=Noto+Sans+JP:wght@400;500;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div class="wrap">
    <header class="site-header">
      <a class="logo" href="/">Kackey<span class="dot">.</span></a>
      <nav aria-label="Main" class="nav">
        <a href="/#works">${T.back}</a>
      </nav>
    </header>
    <main class="detail">
      ${header}
      <article class="prose">${bodyHtml}</article>
    </main>
    <footer class="site-footer">
      <span>© 2026 Kackey — Built with AI</span>
      <span class="footer-links"><a href="/">Home</a></span>
    </footer>
  </div>
</body>
</html>
`;
}

function workHeader(work) {
  const status = work.status
    ? `<span class="${work.status === "wip" ? "badge badge-wip" : "badge"}">${escapeHtml(STATUS_LABEL[work.status] || work.status)}</span>`
    : `<span class="badge">Before AI</span>`;
  const series = work.series ? escapeHtml(SERIES_LABEL[work.series] || work.series) : "Before AI";
  // Every outbound link (the Notion page and the "リンク" rows) is a solid button, so readers
  // can tell at a glance what they can open. All links look the same: none outranks the others.
  // Works in progress get no links: there is nothing finished to open yet.
  const actions = work.status === "wip" ? [] : [
    ...(work.publicUrl ? [{ label: T.openNotion, url: work.publicUrl }] : []),
    ...(work.links || []).map((l) => ({ label: `${l.label} ↗`, url: l.url })),
  ];
  const buttons = actions
    .map((a) => `<a class="btn btn-solid" href="${escapeHtml(a.url)}" target="_blank" rel="noopener">${escapeHtml(a.label)}</a>`)
    .join("");
  const stack = (work.stack || []).length ? `<p class="stack">${escapeHtml(work.stack.join(" · "))}</p>` : "";
  return `<div class="card-meta"><span>${series}</span>${status}</div>
      <h1>${escapeHtml(work.title)}</h1>
      <p class="lead">${escapeHtml(work.desc || "")}</p>
      ${buttons ? `<div class="cta work-actions" aria-label="${T.links}">${buttons}</div>` : ""}
      ${stack}`;
}

// ---------------------------------------------------------------------------
// Works data (from the "Portfolio detail pages" Notion database)
//
// The database is the source of truth for the works list: one row per work.
// Only rows with "掲載" checked and "公開範囲" = "公開" are published.
// Without NOTION_TOKEN the build falls back to public/data/works.json.

// Data source of the works database in Notion (teamspace "Kackey-Site").
const WORKS_DATA_SOURCE = process.env.WORKS_DATA_SOURCE || "42b9abbb-b505-800f-a36d-000bc007ff8c";
const THUMB_DIR = "thumbs";

const SERIES_KEY = {
  "Build Log": "build-log",
  "Lab Log": "lab-log",
  "Dojo": "dojo",
  "Ops Notes": "ops-notes",
  "Before AI": "before-ai",
};
const STATUS_KEY = { "Public": "public", "Private": "private", "Work in Progress": "wip" };

const plainText = (prop) => (prop?.rich_text || prop?.title || []).map((t) => t.plain_text).join("").trim();
const selectName = (prop) => prop?.select?.name || "";

function fileSource(file) {
  if (!file) return null;
  return file.type === "external" ? file.external?.url : file.file?.url;
}

// Base URL of the owner's Notion web-published pages. When a notion.site URL is pasted
// into the "リンク" property, Notion turns it into a page/database mention, which has no
// URL in its plain text. Such mentions are written back as public notion.site URLs.
const NOTION_SITE = "https://horn-wheel-af6.notion.site";

/** Plain text of the "リンク" property, with page/database mentions turned into public URLs. */
function linksText(prop) {
  return (prop?.rich_text || [])
    .map((t) => {
      const m = t.type === "mention" ? t.mention : null;
      const id = m?.page?.id || m?.database?.id;
      if (id) return `${NOTION_SITE}/${id.replace(/-/g, "")}`;
      return t.plain_text;
    })
    .join("")
    .trim();
}

/** Parses the "リンク" property: one "label | URL" per line. */
function parseLinks(text) {
  const links = [];
  for (const line of text.split("\n")) {
    const at = line.lastIndexOf("|");
    if (at < 0) continue;
    const label = line.slice(0, at).replace(/\\$/, "").trim();
    const url = line.slice(at + 1).trim();
    if (label && /^https?:\/\//.test(url)) links.push({ label, url });
  }
  return links;
}

async function queryWorksDatabase(client) {
  const rows = [];
  let cursor;
  do {
    const body = { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) };
    const res = await client.post(`/data_sources/${WORKS_DATA_SOURCE}/query`, body);
    rows.push(...res.results);
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor);
  return rows;
}

/** Downloads a row's thumbnail ("サムネイル", falling back to the page cover) into dist/thumbs. */
async function downloadThumbnail(row, id) {
  const files = row.properties?.["サムネイル"]?.files || [];
  const remote = fileSource(files[0]) || fileSource(row.cover);
  if (!remote) return undefined;
  try {
    const res = await fetch(remote);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const ext = (path.extname(new URL(remote).pathname) || ".png").toLowerCase().slice(0, 6);
    const name = `${id}-${createHash("sha1").update(buf).digest("hex").slice(0, 8)}${ext}`;
    await writeFile(path.join(DIST, THUMB_DIR, name), buf);
    return `/${THUMB_DIR}/${name}`;
  } catch (err) {
    console.warn(`  ! thumbnail for ${id}: ${err.message}`);
    return undefined;
  }
}

// "表示方法" (how the detail page is made):
//   サイト内（本文）       the row's own body, rendered on the site (default)
//   サイト内（外部ページ） the page in "外部ページURL", rendered on the site
//   Notion公開ページ       the row's body as a short intro, plus a button to the
//                          Notion web-published page in "Notion公開URL"
const DISPLAY_KEY = {
  "サイト内（本文）": "page",
  "サイト内（外部ページ）": "external",
  "Notion公開ページ": "notion-public",
};

/** Turns one database row into the work object the site uses. */
async function rowToWork(row) {
  const p = row.properties || {};
  const id = plainText(p["作品ID"]);
  const display = DISPLAY_KEY[selectName(p["表示方法"])] || "page";
  return {
    id,
    series: SERIES_KEY[selectName(p["シリーズ"])] || "build-log",
    status: STATUS_KEY[selectName(p["状態"])] || "wip",
    featured: Boolean(p["注目"]?.checkbox),
    order: p["並び順"]?.number ?? 9999,
    title: plainText(p["名前"]),
    desc: plainText(p["説明（日本語）"]),
    stack: (p["技術"]?.multi_select || []).map((o) => o.name),
    links: parseLinks(linksText(p["リンク"])),
    display,
    notion: display === "external" ? (p["外部ページURL"]?.url || "") : row.id,
    ...(display === "notion-public" ? { publicUrl: p["Notion公開URL"]?.url || "" } : {}),
    thumbnail: await downloadThumbnail(row, id),
  };
}

/**
 * Loads the works list from the Notion database.
 * Returns { works, beforeAi } sorted by "並び順".
 */
async function loadWorksFromNotion(client) {
  const rows = await queryWorksDatabase(client);
  await mkdir(path.join(DIST, THUMB_DIR), { recursive: true });
  const works = [];
  const beforeAi = [];
  const seen = new Set();
  for (const row of rows) {
    const p = row.properties || {};
    if (!p["掲載"]?.checkbox) continue;
    const id = plainText(p["作品ID"]);
    const name = plainText(p["名前"]);
    if (!/^[a-z0-9-]+$/.test(id) || seen.has(id)) {
      console.warn(`  ! skipped "${name}": missing, invalid or duplicate 作品ID (${id || "empty"})`);
      continue;
    }
    const access = selectName(p["公開範囲"]) || "公開";
    if (access !== "公開") {
      console.log(`  - skipped ${id}: 公開範囲 is ${access} (protected pages are not published yet)`);
      continue;
    }
    const display = selectName(p["表示方法"]);
    if (display === "Notion公開ページ" && !/^https:\/\//.test(p["Notion公開URL"]?.url || "")) {
      console.warn(`  ! skipped ${id}: 表示方法 is Notion公開ページ but Notion公開URL is empty`);
      continue;
    }
    seen.add(id);
    const work = await rowToWork(row);
    (work.series === "before-ai" ? beforeAi : works).push(work);
  }
  const byOrder = (a, b) => a.order - b.order;
  works.sort(byOrder);
  beforeAi.sort(byOrder);
  const thumbs = [...works, ...beforeAi].filter((w) => w.thumbnail).length;
  console.log(`Works from Notion: ${works.length} (+${beforeAi.length} Before AI), thumbnails: ${thumbs}`);
  return { works, beforeAi };
}

async function writePage(pathname, html) {
  const file = path.join(DIST, pathname, "index.html");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
}

// ---------------------------------------------------------------------------

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await cp(PUBLIC, DIST, { recursive: true });
  await mkdir(path.join(DIST, ASSET_DIR), { recursive: true });

  const data = JSON.parse(await readFile(path.join(PUBLIC, "data", "works.json"), "utf8"));
  const token = await loadToken();
  const client = token ? new NotionClient(token) : null;
  if (client) {
    // The Notion database replaces the works lists; "updates" stays in works.json.
    // If the database cannot be read, the build fails rather than publish stale data.
    Object.assign(data, await loadWorksFromNotion(client));
  } else {
    console.warn("NOTION_TOKEN is not set: using public/data/works.json, and detail pages will show a coming-soon note.");
  }
  const works = [...data.works, ...data.beforeAi];
  await writeFile(path.join(DIST, "data", "works.json"), `${JSON.stringify(data, null, 2)}\n`);

  const pages = new Map();
  let failures = 0;

  for (const work of works) {
    const rootId = normalizePageId(work.notion);
    let tree = new Set();
    let body;
    if (!client || !rootId) {
      body = `<p class="muted">${T.pending}</p>`;
    } else {
      try {
        tree = await crawl(client, pages, rootId, work.title);
        for (const id of tree) await localizeFiles(pages.get(id).blocks);
        body = null;
      } catch (err) {
        failures += 1;
        console.warn(`  ! ${work.id}: ${err.message}`);
        body = `<p class="muted">${T.error}</p>`;
        tree = new Set();
      }
    }

    const ctx = {
      t: T,
      pageLink: (id) => {
        const pid = normalizePageId(id);
        if (pid === rootId) return workPath(work.id);
        return tree.has(pid) ? subPath(work.id, pid) : null;
      },
    };

    const rootPath = workPath(work.id);
    await writePage(rootPath, layout({
      title: work.title,
      description: work.desc || "",
      header: workHeader(work),
      bodyHtml: body ?? renderBlocks(pages.get(rootId).blocks, ctx),
    }));

    for (const pid of tree) {
      if (pid === rootId) continue;
      const page = pages.get(pid);
      const title = page.title || T.untitled;
      const props = page.properties ? renderPageProperties({ properties: page.properties }) : "";
      await writePage(subPath(work.id, pid), layout({
        title: `${title} · ${work.title}`,
        description: "",
        header: `<p class="breadcrumb"><a href="${rootPath}">${escapeHtml(work.title)}</a></p>
      <h1>${escapeHtml(title)}</h1>`,
        bodyHtml: props + renderBlocks(page.blocks, ctx),
      }));
    }
    console.log(`${work.id}: ${tree.size} page(s)`);
  }

  console.log(`Done. Notion API calls: ${client ? client.count : 0}${failures ? `, failures: ${failures}` : ""}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
