// Worker entry: serves /works/:id detail pages rendered from Notion.
// Every other request falls through to the static assets in ./public.

import data from "../public/data/works.json";
import { escapeHtml, fetchBlocks, normalizePageId, renderBlocks } from "./notion.js";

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
  },
  en: {
    back: "← Back to works",
    pending: "A detailed write-up is coming soon.",
    error: "Couldn't load the write-up. Please try again later.",
    links: "Links",
    other: "日本語",
  },
};

function findWork(id) {
  return [...data.works, ...data.beforeAi].find((w) => w.id === id);
}

async function renderNotion(work, lang, env) {
  const notion = work.notion || {};
  const pageId = normalizePageId(notion[lang]) || normalizePageId(notion.ja);
  if (!pageId || !env.NOTION_TOKEN) return null;
  const blocks = await fetchBlocks(pageId, env.NOTION_TOKEN);
  return renderBlocks(blocks);
}

function page(work, lang, bodyHtml, url) {
  const t = T[lang];
  const otherLang = lang === "ja" ? "en" : "ja";
  const otherUrl = new URL(url);
  otherUrl.searchParams.set("lang", otherLang);
  const status = work.status
    ? `<span class="${work.status === "wip" ? "badge badge-wip" : "badge"}">${escapeHtml(STATUS_LABEL[work.status] || work.status)}</span>`
    : `<span class="badge">Before AI</span>`;
  const series = work.series ? escapeHtml(SERIES_LABEL[work.series] || work.series) : "Before AI";
  const links = (work.links || []).map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a>`).join("");
  const stack = (work.stack || []).length ? `<p class="stack">${escapeHtml(work.stack.join(" · "))}</p>` : "";
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(work.title)} — Kackey</title>
  <meta name="description" content="${escapeHtml(work.desc?.[lang] || "")}">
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
      <div class="card-meta"><span>${series}</span>${status}</div>
      <h1>${escapeHtml(work.title)}</h1>
      <p class="lead">${escapeHtml(work.desc?.[lang] || "")}</p>
      ${stack}
      ${links ? `<div class="card-links" aria-label="${t.links}">${links}</div>` : ""}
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

async function handleWork(request, env, ctx, id) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "en" ? "en" : "ja";
  const work = findWork(id);
  if (!work) {
    return env.ASSETS.fetch(new Request(new URL("/404.html", url), request)).then(
      (res) => new Response(res.body, { status: 404, headers: res.headers }),
    );
  }

  const cacheKey = new Request(`${url.origin}/works/${id}?lang=${lang}`, { method: "GET" });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let body;
  let cacheable = true;
  try {
    const html = await renderNotion(work, lang, env);
    body = html || `<p class="muted">${T[lang].pending}</p>`;
  } catch (err) {
    console.error(err);
    body = `<p class="muted">${T[lang].error}</p>`;
    cacheable = false;
  }

  const response = new Response(page(work, lang, body, url), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cacheable ? `public, max-age=${CACHE_SECONDS}` : "no-store",
    },
  });
  if (cacheable) ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/works\/([a-z0-9-]+)\/?$/);
    if (match && request.method === "GET") {
      return handleWork(request, env, ctx, match[1]);
    }
    return env.ASSETS.fetch(request);
  },
};
