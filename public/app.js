// Renders works from /data/works.json, handles series filter and JP/EN toggle.

const SERIES_LABEL = {
  "build-log": "Build Log",
  "lab-log": "Lab Log",
  "dojo": "Dojo",
  "ops-notes": "Ops Notes",
};

const STATUS_LABEL = { live: "Live", wip: "WIP", "in-use": "In use", archive: "Archive" };

const STRINGS = {
  ja: {
    heroTitle: "AIと一緒に、<br>小さな道具をつくる。",
    heroLead: "Web developer building small, useful tools with AI. 作ったものと、AIとの協業のしかたをここに並べています。",
    ctaWorks: "作品を見る",
    ctaSetup: "AIとの協業のしかた",
    setupBody: "Claude Codeを司令塔にして、設計と実装はClaude、UIはMuse、テストはGemini、レビューはCodexへ。分担は検証しながら育てています。",
    linksTitle: "Links / 相互リンク",
    linksBody: "相互リンク歓迎です。バナーはご自由にお使いください。",
    screenshot: "[スクリーンショット]",
    featured: "注目",
  },
  en: {
    heroTitle: "Building small tools,<br>together with AI.",
    heroLead: "Web developer building small, useful tools with AI. Here are the things I've made, and how I work with AI.",
    ctaWorks: "See the works",
    ctaSetup: "How I work with AI",
    setupBody: "Claude Code leads; Claude designs and implements, Muse handles UI, Gemini tests and Codex reviews. The split keeps evolving as I experiment.",
    linksTitle: "Links",
    linksBody: "Link exchanges welcome. Feel free to use the banner.",
    screenshot: "[screenshot]",
    featured: "Featured",
  },
};

const state = { lang: "ja", filter: "all", data: null };

function loadLang() {
  try {
    const saved = localStorage.getItem("lang");
    if (saved === "ja" || saved === "en") return saved;
  } catch (_) {}
  return navigator.language && navigator.language.startsWith("ja") ? "ja" : "en";
}

function saveLang(lang) {
  try { localStorage.setItem("lang", lang); } catch (_) {}
}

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

/** Titles may be a plain string or { ja, en }. */
function titleOf(w) {
  return typeof w.title === "string" ? w.title : (w.title[state.lang] || w.title.ja);
}

/** Detail pages are prebuilt: /works/<id>/ (Japanese) and /en/works/<id>/ (English). */
function detailPath(id) {
  return `${state.lang === "en" ? "/en" : ""}/works/${encodeURIComponent(id)}/`;
}

function renderStrings() {
  document.documentElement.lang = state.lang;
  const t = STRINGS[state.lang];
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.dataset.i18n;
    if (t[key] !== undefined) node.innerHTML = t[key]; // trusted, static strings only
  });
}

function renderWorks() {
  const grid = document.getElementById("works-grid");
  grid.replaceChildren();
  const t = STRINGS[state.lang];
  const items = state.data.works
    .filter((w) => state.filter === "all" || w.series === state.filter)
    .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  for (const w of items) {
    const badge = el("span", {
      class: w.status === "wip" ? "badge badge-wip" : "badge",
      text: STATUS_LABEL[w.status] || w.status,
    });
    const links = el("div", { class: "card-links" },
      w.links.map((l) => el("a", { href: l.url, text: l.label, target: "_blank", rel: "noopener" })));
    const detailUrl = detailPath(w.id);
    const metaLabel = w.featured
      ? el("span", {}, [el("span", { class: "featured-label", text: t.featured }), ` ${SERIES_LABEL[w.series] || w.series}`])
      : el("span", { text: SERIES_LABEL[w.series] || w.series });
    grid.append(el("article", { class: w.featured ? "card card-featured" : "card" }, [
      w.thumbnail
        ? el("div", { class: "thumb has-image" }, [el("img", { src: w.thumbnail, alt: "", loading: "lazy", decoding: "async" })])
        : el("div", { class: "thumb", text: t.screenshot }),
      el("div", { class: "card-body" }, [
        el("div", { class: "card-meta" }, [metaLabel, badge]),
        el("h3", {}, [el("a", { class: "card-link", href: detailUrl, text: titleOf(w) })]),
        el("p", { class: "desc", text: w.desc[state.lang] }),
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
    h.append(el("a", { href: detailPath(b.id), text: titleOf(b) }));
    box.append(h, el("p", { text: b.desc[state.lang] }));
  }
}

function renderUpdates() {
  const list = document.getElementById("updates");
  list.replaceChildren(...state.data.updates.map((u) => el("li", { text: `${u.date} — ${u.text[state.lang]}` })));
}

function renderCounter(value) {
  // TODO: replace with a real count from a Worker endpoint (KV / D1).
  const digits = String(value).padStart(7, "0").slice(-7);
  document.getElementById("counter-digits")
    .replaceChildren(...[...digits].map((d) => el("span", { text: d })));
}

function renderAll() {
  renderStrings();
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
  state.lang = loadLang();
  document.getElementById("lang-toggle").addEventListener("click", () => {
    state.lang = state.lang === "ja" ? "en" : "ja";
    saveLang(state.lang);
    renderAll();
  });
  setupFilters();
  renderCounter(0);
  const res = await fetch("/data/works.json");
  state.data = await res.json();
  renderAll();
}

main();
