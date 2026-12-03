// Fetches Notion page content and renders it as HTML.

export const NOTION_VERSION = "2026-03-11";
const MAX_DEPTH = 3;
const MAX_DB_ROWS = 100;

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

/**
 * A Notion API client with a request budget.
 * Workers limit how many requests one visit may make (50 on the Free plan),
 * so once the budget runs out we stop loading deeper content instead of failing.
 */
export class NotionClient {
  constructor(token, budget = 45) {
    this.token = token;
    this.remaining = budget;
    this.truncated = false;
  }

  canFetch() {
    if (this.remaining > 0) return true;
    this.truncated = true;
    return false;
  }

  async request(path, init = {}) {
    this.remaining -= 1;
    const res = await fetch(`https://api.notion.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Notion-Version": NOTION_VERSION,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    if (!res.ok) {
      const err = new Error(`Notion API ${res.status} on ${path}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  get(path) {
    return this.request(path);
  }

  post(path, body) {
    return this.request(path, { method: "POST", body: JSON.stringify(body) });
  }
}

async function listChildren(client, blockId) {
  const results = [];
  let cursor;
  do {
    if (!client.canFetch()) break;
    const query = new URLSearchParams({ page_size: "100" });
    if (cursor) query.set("start_cursor", cursor);
    const data = await client.get(`/blocks/${blockId}/children?${query}`);
    results.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return results;
}

/** Loads a database's first data source: its columns and up to MAX_DB_ROWS rows. */
async function fetchDatabase(client, databaseId) {
  if (!client.canFetch()) return { skipped: true };
  try {
    const db = await client.get(`/databases/${databaseId}`);
    const source = (db.data_sources || [])[0];
    if (!source || !client.canFetch()) return { title: db.title, skipped: true };
    const schema = await client.get(`/data_sources/${source.id}`);
    if (!client.canFetch()) return { title: db.title, skipped: true };
    const query = await client.post(`/data_sources/${source.id}/query`, { page_size: MAX_DB_ROWS });
    return {
      title: db.title,
      properties: schema.properties || {},
      rows: query.results || [],
      hasMore: Boolean(query.has_more),
    };
  } catch (err) {
    // Linked views of other databases and unshared databases cannot be read via the API.
    console.error(err);
    return { skipped: true };
  }
}

/** Loads a page's blocks, nested children up to MAX_DEPTH, and inline database rows. */
export async function fetchBlocks(client, blockId, depth = 0) {
  const blocks = await listChildren(client, blockId);
  for (const block of blocks) {
    if (block.type === "child_database") {
      block.database = await fetchDatabase(client, block.id);
    } else if (block.has_children && block.type !== "child_page") {
      if (depth >= MAX_DEPTH || !client.canFetch()) {
        block.childrenSkipped = true;
      } else {
        block.children = await fetchBlocks(client, block.id, depth + 1);
      }
    }
  }
  return blocks;
}

/** Fetches a page object (properties, icon, parent). */
export function fetchPage(client, pageId) {
  return client.get(`/pages/${pageId}`);
}

/**
 * Walks up a page's parents and returns true if `rootId` is among them.
 * Used so that /works/:id/p/:pageId only serves pages under that work's Notion page.
 */
export async function isDescendant(client, page, rootId, maxSteps = 12) {
  let parent = page.parent;
  for (let i = 0; i < maxSteps && parent; i += 1) {
    let next;
    if (parent.type === "page_id") {
      if (normalizePageId(parent.page_id) === rootId) return true;
      next = await client.get(`/pages/${parent.page_id}`);
    } else if (parent.type === "data_source_id" || parent.type === "database_id") {
      next = await client.get(`/databases/${parent.database_id}`);
    } else if (parent.type === "block_id") {
      next = await client.get(`/blocks/${parent.block_id}`);
    } else {
      return false; // workspace or unknown
    }
    parent = next.parent;
  }
  return false;
}

export function plainText(richText = []) {
  return richText.map((t) => t.plain_text).join("");
}

export function pageTitle(page) {
  const prop = Object.values(page.properties || {}).find((p) => p.type === "title");
  return prop ? plainText(prop.title) : "";
}

export function pageIcon(page) {
  return page.icon?.type === "emoji" ? page.icon.emoji : "";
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

function formatDate(date) {
  if (!date?.start) return "";
  const fmt = (s) => s.slice(0, 10);
  return date.end ? `${fmt(date.start)} → ${fmt(date.end)}` : fmt(date.start);
}

const tag = (text) => `<span class="tag">${escapeHtml(text)}</span>`;

/** Renders one database property value as HTML. */
export function renderProperty(prop) {
  if (!prop) return "";
  switch (prop.type) {
    case "title":
    case "rich_text":
      return renderRichText(prop[prop.type]);
    case "number":
      return prop.number == null ? "" : escapeHtml(prop.number);
    case "select":
    case "status":
      return prop[prop.type] ? tag(prop[prop.type].name) : "";
    case "multi_select":
      return prop.multi_select.map((o) => tag(o.name)).join("");
    case "date":
      return escapeHtml(formatDate(prop.date));
    case "checkbox":
      return prop.checkbox ? "✓" : "";
    case "url": {
      const url = safeUrl(prop.url);
      return url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(new URL(url).hostname)}</a>` : "";
    }
    case "created_time":
    case "last_edited_time":
      return escapeHtml(prop[prop.type].slice(0, 10));
    case "unique_id":
      return escapeHtml(`${prop.unique_id.prefix ? `${prop.unique_id.prefix}-` : ""}${prop.unique_id.number}`);
    case "formula": {
      const f = prop.formula;
      if (f.type === "date") return escapeHtml(formatDate(f.date));
      if (f.type === "boolean") return f.boolean ? "✓" : "";
      return escapeHtml(f[f.type] ?? "");
    }
    case "rollup": {
      const r = prop.rollup;
      if (r.type === "number") return escapeHtml(r.number ?? "");
      if (r.type === "date") return escapeHtml(formatDate(r.date));
      if (r.type === "array") return escapeHtml(r.array.length || "");
      return "";
    }
    case "relation":
      return prop.relation.length ? escapeHtml(`${prop.relation.length}`) : "";
    default:
      // People, emails, phone numbers and files are not shown on the public site.
      return "";
  }
}

const HIDDEN_PROPERTY_TYPES = new Set(["people", "created_by", "last_edited_by", "email", "phone_number", "files", "button", "verification"]);

/** Visible columns: the title first, then the rest in schema order. */
export function visibleColumns(properties) {
  const entries = Object.values(properties).filter((p) => !HIDDEN_PROPERTY_TYPES.has(p.type));
  return [...entries.filter((p) => p.type === "title"), ...entries.filter((p) => p.type !== "title")];
}

function renderDatabase(block, ctx) {
  const db = block.database || {};
  const title = plainText(db.title) || block.child_database?.title || "";
  const heading = title ? `<h3 class="db-title">${escapeHtml(title)}</h3>` : "";
  if (db.skipped || !db.rows) {
    return `<section class="db">${heading}<p class="more">${escapeHtml(ctx.t.dbUnavailable)}</p></section>`;
  }
  const columns = visibleColumns(db.properties);
  const head = columns.map((c) => `<th>${escapeHtml(c.name)}</th>`).join("");
  const body = db.rows.map((row) => {
    const cells = columns.map((c) => {
      const value = row.properties?.[c.name];
      if (c.type === "title") {
        const text = escapeHtml(plainText(value?.title)) || escapeHtml(ctx.t.untitled);
        return `<td><a href="${escapeHtml(ctx.pageLink(row.id))}">${text}</a></td>`;
      }
      return `<td>${renderProperty(value)}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const more = db.hasMore ? `<p class="more">${escapeHtml(ctx.t.moreRows)}</p>` : "";
  const empty = db.rows.length ? "" : `<p class="more">${escapeHtml(ctx.t.noRows)}</p>`;
  return `<section class="db">${heading}${db.rows.length ? `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>` : ""}${empty}${more}</section>`;
}

function renderChildren(block, ctx) {
  if (block.childrenSkipped) return `<p class="more">${escapeHtml(ctx.t.skipped)}</p>`;
  return block.children ? renderBlocks(block.children, ctx) : "";
}

function renderBlock(block, ctx) {
  const value = block[block.type] || {};
  const text = renderRichText(value.rich_text);
  switch (block.type) {
    case "paragraph":
      return text ? `<p>${text}</p>${renderChildren(block, ctx)}` : "";
    case "heading_1":
      return `<h2>${text}</h2>${value.is_toggleable ? renderChildren(block, ctx) : ""}`;
    case "heading_2":
      return `<h3>${text}</h3>${value.is_toggleable ? renderChildren(block, ctx) : ""}`;
    case "heading_3":
      return `<h4>${text}</h4>${value.is_toggleable ? renderChildren(block, ctx) : ""}`;
    case "bulleted_list_item":
    case "numbered_list_item":
      return `<li>${text}${renderChildren(block, ctx)}</li>`;
    case "to_do":
      return `<li class="todo"><input type="checkbox" disabled${value.checked ? " checked" : ""}> ${text}</li>`;
    case "quote":
      return `<blockquote>${text}${renderChildren(block, ctx)}</blockquote>`;
    case "callout":
      return `<aside class="callout">${text}${renderChildren(block, ctx)}</aside>`;
    case "toggle":
      return `<details><summary>${text}</summary>${renderChildren(block, ctx)}</details>`;
    case "code": {
      const lang = escapeHtml(value.language || "");
      const code = escapeHtml(plainText(value.rich_text));
      return `<pre data-lang="${lang}"><code>${code}</code></pre>`;
    }
    case "divider":
      return "<hr>";
    case "image": {
      const src = fileUrl(value);
      if (!src) return "";
      const caption = renderRichText(value.caption);
      return `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(plainText(value.caption))}" loading="lazy">${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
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
        const cellTag = i === 0 && value.has_column_header ? "th" : "td";
        return `<tr>${row.table_row.cells.map((cell) => `<${cellTag}>${renderRichText(cell)}</${cellTag}>`).join("")}</tr>`;
      }).join("");
      return `<div class="table-wrap"><table>${body}</table></div>`;
    }
    case "column_list":
      return `<div class="columns">${renderChildren(block, ctx)}</div>`;
    case "column":
      return `<div class="column">${renderChildren(block, ctx)}</div>`;
    case "synced_block":
      return renderChildren(block, ctx);
    case "child_page":
      return `<p class="subpage"><a href="${escapeHtml(ctx.pageLink(block.id))}">${escapeHtml(value.title || ctx.t.untitled)}</a></p>`;
    case "child_database":
      return renderDatabase(block, ctx);
    case "link_to_page": {
      const id = value.page_id;
      return id ? `<p class="subpage"><a href="${escapeHtml(ctx.pageLink(id))}">${escapeHtml(ctx.t.linkedPage)}</a></p>` : "";
    }
    default:
      // Other unsupported blocks are skipped.
      return "";
  }
}

/**
 * Renders a list of blocks, grouping consecutive list items into <ul>/<ol>.
 * ctx: { pageLink(id) => url, t: UI strings }
 */
export function renderBlocks(blocks = [], ctx) {
  let html = "";
  let openList = null;
  const listTag = (type) => (type === "numbered_list_item" ? "ol" : type === "bulleted_list_item" || type === "to_do" ? "ul" : null);
  for (const block of blocks) {
    const tagName = listTag(block.type);
    if (tagName !== openList) {
      if (openList) html += `</${openList}>`;
      if (tagName) html += tagName === "ul" && block.type === "to_do" ? `<ul class="todo-list">` : `<${tagName}>`;
      openList = tagName;
    }
    html += renderBlock(block, ctx);
  }
  if (openList) html += `</${openList}>`;
  return html;
}

/** Renders a database row's properties (all but the title) as a definition list. */
export function renderPageProperties(page) {
  // Page objects key properties by name and do not repeat the name inside.
  const items = Object.entries(page.properties || {})
    .filter(([, p]) => p.type !== "title" && !HIDDEN_PROPERTY_TYPES.has(p.type))
    .map(([name, p]) => [name, renderProperty(p)])
    .filter(([, html]) => html !== "");
  if (!items.length) return "";
  return `<dl class="props">${items.map(([name, html]) => `<dt>${escapeHtml(name)}</dt><dd>${html}</dd>`).join("")}</dl>`;
}
