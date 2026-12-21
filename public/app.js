// Renders works from /data/works.json and handles the series filter. The site is Japanese only.

const SERIES_LABEL = {
  "build-log": "Build Log",
  "lab-log": "Lab Log",
  "dojo": "Dojo",
  "ops-notes": "Ops Notes",
};

const STATUS_LABEL = { public: "Public", private: "Private", wip: "Work in Progress" };

const state = { filter: "all", data: null };

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

/** Detail pages are prebuilt at /works/<id>/. */
function detailPath(id) {
  return `/works/${encodeURIComponent(id)}/`;
}

function renderWorks() {
  const grid = document.getElementById("works-grid");
  grid.replaceChildren();
  const items = state.data.works
    .filter((w) => state.filter === "all" || w.series === state.filter)
    .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  for (const w of items) {
    const badge = el("span", {
      class: w.status === "wip" ? "badge badge-wip" : "badge",
      text: STATUS_LABEL[w.status] || w.status,
    });
    const links = el("div", { class: "card-links" },
      // Works in progress get no links, same as on the detail pages.
      (w.status === "wip" ? [] : w.links).map((l) => el("a", { href: l.url, text: l.label, target: "_blank", rel: "noopener" })));
    const detailUrl = detailPath(w.id);
    const metaLabel = w.featured
      ? el("span", {}, [el("span", { class: "featured-label", text: "注目" }), ` ${SERIES_LABEL[w.series] || w.series}`])
      : el("span", { text: SERIES_LABEL[w.series] || w.series });
    grid.append(el("article", { class: w.featured ? "card card-featured" : "card" }, [
      w.thumbnail
        ? el("div", { class: "thumb has-image" }, [el("img", { src: w.thumbnail, alt: "", loading: "lazy", decoding: "async" })])
        : el("div", { class: "thumb", text: "[スクリーンショット]" }),
      el("div", { class: "card-body" }, [
        el("div", { class: "card-meta" }, [metaLabel, badge]),
        el("h3", {}, [el("a", { class: "card-link", href: detailUrl, text: w.title })]),
        el("p", { class: "desc", text: w.desc }),
        w.stack.length ? el("p", { class: "stack", text: w.stack.join(" · ") }) : el("span"),
        links,
      ]),
    ]));
  }
}

function renderBeforeAi() {
  const box = document.getElementById("before-ai");
  box.replaceChildren();
  for (const b of state.data.beforeAi) {
    const h = el("h3");
    h.append(el("a", { href: detailPath(b.id), text: b.title }));
    box.append(h, el("p", { text: b.desc }));
  }
}

function renderUpdates() {
  const list = document.getElementById("updates");
  list.replaceChildren(...state.data.updates.map((u) => el("li", { text: `${u.date} — ${u.text}` })));
}

function renderCounter(value) {
  // TODO: replace with a real count from a Worker endpoint (KV / D1).
  const digits = String(value).padStart(7, "0").slice(-7);
  document.getElementById("counter-digits")
    .replaceChildren(...[...digits].map((d) => el("span", { text: d })));
}

function renderAll() {
  renderWorks();
  renderBeforeAi();
  renderUpdates();
}

function setupFilters() {
  const buttons = document.querySelectorAll("#filters button");
  buttons.forEach((btn) => btn.addEventListener("click", () => {
    state.filter = btn.dataset.filter;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    renderWorks();
  }));
}

async function main() {
  setupFilters();
  renderCounter(0);
  const res = await fetch("/data/works.json");
  state.data = await res.json();
  renderAll();
}

main();
