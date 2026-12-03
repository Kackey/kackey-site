// Worker entry: serves /works/:id detail pages rendered from Notion,
// and /works/:id/p/:pageId for pages and database rows under that work's Notion page.
// Every other request falls through to the static assets in ./public.

import data from "../public/data/works.json";
import {
  NotionClient,
  escapeHtml,
  fetchBlocks,
  fetchPage,
  isDescendant,
  normalizePageId,
  pageIcon,
  pageTitle,
  renderBlocks,
  renderPageProperties,
} from "./notion.js";

const CACHE_SECONDS = 1800; // Notion file URLs expire after about an hour.

const SERIES_LABEL = {
  "build-log": "Build Log",
  "lab-log": "Lab Log",
  "dojo": "Dojo",
  "ops-notes": "Ops Notes",
};
const STATUS_LABEL = { live: "Live", wip: "WIP", "in-use": "In use" };

const T = {
  ja: {
    back: "← 作品一覧へ",
    pending: "詳しい説明は準備中です。",
    error: "説明を読み込めませんでした。時間をおいて開き直してください。",
    links: "リンク",
    other: "English",
    untitled: "（無題）",
    linkedPage: "関連ページ",
    dbUnavailable: "このデータベースは表示できませんでした。",
    noRows: "まだ項目がありません。",
    moreRows: "先頭の100件を表示しています。",
    skipped: "（この部分は省略しました）",
    truncated: "ページが長いため、一部の内容を省略して表示しています。",
  },
  en: {
    back: "← Back to works",
    pending: "A detailed write-up is coming soon.",
    error: "Couldn't load the write-up. Please try again later.",
    links: "Links",
    other: "日本語",
    untitled: "(Untitled)",
    linkedPage: "Linked page",
    dbUnavailable: "This database couldn't be shown.",
    noRows: "No entries yet.",
    moreRows: "Showing the first 100 entries.",
    skipped: "(Omitted)",
    truncated: "This page is long, so part of it is omitted here.",
  },
};

function findWork(id) {
  return [...data.works, ...data.beforeAi].find((w) => w.id === id);
}

function titleOf(work, lang) {
  return typeof work.title === "string" ? work.title : (work.title[lang] || work.title.ja);
}

function rootPageId(work, lang) {
  const notion = work.notion || {};
  return normalizePageId(notion[lang]) || normalizePageId(notion.ja);
}

function makeContext(work, lang) {
  const suffix = lang === "en" ? "?lang=en" : "";
  return {
    t: T[lang],
    pageLink: (id) => `/works/${work.id}/p/${normalizePageId(id)}${suffix}`,
  };
}

function newClient(env) {
  const budget = Number(env.NOTION_FETCH_BUDGET) || 45;
  return new NotionClient(env.NOTION_TOKEN, budget);
}

function truncatedNote(client, lang) {
  return client.truncated ? `<p class="muted">${T[lang].truncated}</p>` : "";
}

function layout({ lang, url, title, description, header, bodyHtml }) {
  const t = T[lang];
  const otherUrl = new URL(url);
  otherUrl.searchParams.set("lang", lang === "ja" ? "en" : "ja");
  return `<!doctype html>
<html lang="${lang}">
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
        <a href="/#works">${t.back}</a>
        <a class="lang-toggle" href="${escapeHtml(otherUrl.pathname + otherUrl.search)}">${t.other}</a>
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
</html>`;
}

function workHeader(work, lang) {
  const t = T[lang];
  const status = work.status
    ? `<span class="${work.status === "wip" ? "badge badge-wip" : "badge"}">${escapeHtml(STATUS_LABEL[work.status] || work.status)}</span>`
    : `<span class="badge">Before AI</span>`;
  const series = work.series ? escapeHtml(SERIES_LABEL[work.series] || work.series) : "Before AI";
  const links = (work.links || []).map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a>`).join("");
  const stack = (work.stack || []).length ? `<p class="stack">${escapeHtml(work.stack.join(" · "))}</p>` : "";
  return `<div class="card-meta"><span>${series}</span>${status}</div>
      <h1>${escapeHtml(titleOf(work, lang))}</h1>
      <p class="lead">${escapeHtml(work.desc?.[lang] || "")}</p>
      ${stack}
      ${links ? `<div class="card-links" aria-label="${t.links}">${links}</div>` : ""}`;
}

function notFound(request, env) {
  const url = new URL(request.url);
  return env.ASSETS.fetch(new Request(new URL("/404.html", url), request)).then(
    (res) => new Response(res.body, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }),
  );
}

function htmlResponse(html, cacheable) {
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cacheable ? `public, max-age=${CACHE_SECONDS}` : "no-store",
    },
  });
}

async function withCache(cacheKeyUrl, ctx, build) {
  const cacheKey = new Request(cacheKeyUrl, { method: "GET" });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;
  const response = await build();
  if (response.headers.get("Cache-Control")?.startsWith("public")) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

async function handleWork(request, env, ctx, id) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "en" ? "en" : "ja";
  const work = findWork(id);
  if (!work) return notFound(request, env);

  return withCache(`${url.origin}/works/${id}?lang=${lang}`, ctx, async () => {
    let body;
    let cacheable = true;
    const rootId = rootPageId(work, lang);
    if (!rootId || !env.NOTION_TOKEN) {
      body = `<p class="muted">${T[lang].pending}</p>`;
    } else {
      try {
        const client = newClient(env);
        const blocks = await fetchBlocks(client, rootId);
        body = truncatedNote(client, lang) + renderBlocks(blocks, makeContext(work, lang));
      } catch (err) {
        console.error(err);
        body = `<p class="muted">${T[lang].error}</p>`;
        cacheable = false;
      }
    }
    const html = layout({
      lang, url, title: titleOf(work, lang), description: work.desc?.[lang] || "",
      header: workHeader(work, lang), bodyHtml: body,
    });
    return htmlResponse(html, cacheable);
  });
}

async function handleSubpage(request, env, ctx, id, rawPageId) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "en" ? "en" : "ja";
  const work = findWork(id);
  const pageId = normalizePageId(rawPageId);
  const rootId = work && rootPageId(work, lang);
  if (!work || !pageId || !rootId || !env.NOTION_TOKEN) return notFound(request, env);

  return withCache(`${url.origin}/works/${id}/p/${pageId}?lang=${lang}`, ctx, async () => {
    // The parent walk uses its own budget so it never eats into the page content.
    const guard = new NotionClient(env.NOTION_TOKEN, 14);
    let page;
    try {
      page = await fetchPage(guard, pageId);
      if (!(await isDescendant(guard, page, rootId))) return notFound(request, env);
    } catch (err) {
      if (err.status === 404 || err.status === 400) return notFound(request, env);
      console.error(err);
      const html = layout({
        lang, url, title: titleOf(work, lang), description: "",
        header: `<p class="breadcrumb"><a href="/works/${work.id}${lang === "en" ? "?lang=en" : ""}">${escapeHtml(titleOf(work, lang))}</a></p>`,
        bodyHtml: `<p class="muted">${T[lang].error}</p>`,
      });
      return htmlResponse(html, false);
    }

    let body;
    let cacheable = true;
    try {
      const client = newClient(env);
      const blocks = await fetchBlocks(client, pageId);
      body = renderPageProperties(page) + truncatedNote(client, lang) + renderBlocks(blocks, makeContext(work, lang));
    } catch (err) {
      console.error(err);
      body = `<p class="muted">${T[lang].error}</p>`;
      cacheable = false;
    }

    const title = pageTitle(page) || T[lang].untitled;
    const icon = pageIcon(page);
    const header = `<p class="breadcrumb"><a href="/works/${work.id}${lang === "en" ? "?lang=en" : ""}">${escapeHtml(titleOf(work, lang))}</a></p>
      <h1>${icon ? `${escapeHtml(icon)} ` : ""}${escapeHtml(title)}</h1>`;
    const html = layout({ lang, url, title: `${title} · ${titleOf(work, lang)}`, description: "", header, bodyHtml: body });
    return htmlResponse(html, cacheable);
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET") {
      const sub = url.pathname.match(/^\/works\/([a-z0-9-]+)\/p\/([0-9a-f-]{32,36})\/?$/i);
      if (sub) return handleSubpage(request, env, ctx, sub[1], sub[2]);
      const match = url.pathname.match(/^\/works\/([a-z0-9-]+)\/?$/);
      if (match) return handleWork(request, env, ctx, match[1]);
    }
    return env.ASSETS.fetch(request);
  },
};
