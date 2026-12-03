// Fetches Notion page content and renders it as HTML.

export const NOTION_VERSION = "2026-03-11";
const MAX_DEPTH = 3;

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Accepts a Notion page URL or ID and returns the 32-char ID, or null. */
export function normalizePageId(value) {
  if (!value) return null;
  const match = String(value).replace(/-/g, "").match(/([0-9a-f]{32})(?:\?|$)/i)
    || String(value).replace(/-/g, "").match(/([0-9a-f]{32})/i);
  return match ? match[1].toLowerCase() : null;
}

async function notionGet(path, token) {
  const res = await fetch(`https://api.notion.com/v1${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
    },
  });
  if (!res.ok) {
    throw new Error(`Notion API ${res.status} on ${path}`);
  }
  return res.json();
}

async function listChildren(blockId, token) {
  const results = [];
  let cursor;
  do {
    const query = new URLSearchParams({ page_size: "100" });
    if (cursor) query.set("start_cursor", cursor);
    const data = await notionGet(`/blocks/${blockId}/children?${query}`, token);
    results.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return results;
}

/** Loads a page's blocks, including nested children up to MAX_DEPTH. */
export async function fetchBlocks(blockId, token, depth = 0) {
  const blocks = await listChildren(blockId, token);
  if (depth >= MAX_DEPTH) return blocks;
  for (const block of blocks) {
    if (block.has_children && block.type !== "child_page" && block.type !== "child_database") {
      block.children = await fetchBlocks(block.id, token, depth + 1);
    }
  }
  return blocks;
}

export function renderRichText(richText = []) {
  return richText.map((item) => {
    let html = escapeHtml(item.plain_text).replace(/\n/g, "<br>");
    const a = item.annotations || {};
    if (a.code) html = `<code>${html}</code>`;
    if (a.bold) html = `<strong>${html}</strong>`;
    if (a.italic) html = `<em>${html}</em>`;
    if (a.strikethrough) html = `<s>${html}</s>`;
    if (a.underline) html = `<u>${html}</u>`;
    const href = item.href ? safeUrl(item.href) : null;
    if (href) html = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${html}</a>`;
    return html;
  }).join("");
}

function fileUrl(file) {
  if (!file) return null;
  return safeUrl(file.type === "external" ? file.external?.url : file.file?.url);
}

function renderChildren(block) {
  return block.children ? renderBlocks(block.children) : "";
}

function renderBlock(block) {
  const value = block[block.type] || {};
  const text = renderRichText(value.rich_text);
  switch (block.type) {
    case "paragraph":
      return text ? `<p>${text}</p>${renderChildren(block)}` : "";
    case "heading_1":
      return `<h2>${text}</h2>`;
    case "heading_2":
      return `<h3>${text}</h3>`;
    case "heading_3":
      return `<h4>${text}</h4>`;
    case "bulleted_list_item":
    case "numbered_list_item":
      return `<li>${text}${renderChildren(block)}</li>`;
    case "to_do":
      return `<li class="todo"><input type="checkbox" disabled${value.checked ? " checked" : ""}> ${text}</li>`;
    case "quote":
      return `<blockquote>${text}${renderChildren(block)}</blockquote>`;
    case "callout":
      return `<aside class="callout">${text}${renderChildren(block)}</aside>`;
    case "toggle":
      return `<details><summary>${text}</summary>${renderChildren(block)}</details>`;
    case "code": {
      const lang = escapeHtml(value.language || "");
      const code = escapeHtml((value.rich_text || []).map((t) => t.plain_text).join(""));
      return `<pre data-lang="${lang}"><code>${code}</code></pre>`;
    }
    case "divider":
      return "<hr>";
    case "image": {
      const src = fileUrl(value);
      if (!src) return "";
      const caption = renderRichText(value.caption);
      return `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml((value.caption || []).map((t) => t.plain_text).join(""))}" loading="lazy">${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
    }
    case "video":
    case "file":
    case "pdf":
    case "bookmark":
    case "embed":
    case "link_preview": {
      const url = block.type === "bookmark" || block.type === "embed" || block.type === "link_preview"
        ? safeUrl(value.url)
        : fileUrl(value);
      if (!url) return "";
      const label = renderRichText(value.caption) || escapeHtml(url);
      return `<p class="link-card"><a href="${escapeHtml(url)}" target="_blank" rel="noopener">${label}</a></p>`;
    }
    case "table": {
      const rows = (block.children || []).filter((r) => r.type === "table_row");
      const body = rows.map((row, i) => {
        const tag = i === 0 && value.has_column_header ? "th" : "td";
        return `<tr>${row.table_row.cells.map((cell) => `<${tag}>${renderRichText(cell)}</${tag}>`).join("")}</tr>`;
      }).join("");
      return `<div class="table-wrap"><table>${body}</table></div>`;
    }
    case "column_list":
      return `<div class="columns">${renderChildren(block)}</div>`;
    case "column":
      return `<div class="column">${renderChildren(block)}</div>`;
    case "synced_block":
      return renderChildren(block);
    default:
      // Unsupported blocks (child pages, databases, etc.) are skipped.
      return "";
  }
}

/** Renders a list of blocks, grouping consecutive list items into <ul>/<ol>. */
export function renderBlocks(blocks = []) {
  let html = "";
  let openList = null;
  const listTag = (type) => (type === "numbered_list_item" ? "ol" : type === "bulleted_list_item" || type === "to_do" ? "ul" : null);
  for (const block of blocks) {
    const tag = listTag(block.type);
    if (tag !== openList) {
      if (openList) html += `</${openList}>`;
      if (tag) html += tag === "ul" && block.type === "to_do" ? `<ul class="todo-list">` : `<${tag}>`;
      openList = tag;
    }
    html += renderBlock(block);
  }
  if (openList) html += `</${openList}>`;
  return html;
}
