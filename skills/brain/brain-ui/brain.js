// The Brain's pages in the browser. Plain browser code, no framework, no build:
// (one of two hand-kept files of the bundle, with brain.mjs: this one runs in the browser, brain.mjs in Node; neither
// is built from the other, and each is tested on its own, in the repository's tests/)
// the product serves this file at /brain/ui/brain.js inside the bundle's own document (index.html), so neither the
// product's styles nor its scripts meet the Brain's. Every page reads the data that `brain generate` wrote
// (/brain/data/<name>.json), the product's own pages framed on the same origin, and the read-only list of the office's
// issues (/brain/api/issues). No word is written here: every word is in words.json, in each language.
(() => {
  "use strict";
  const BASE = "/brain";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = {
    get: (k, d) => {
      try {
        return localStorage.getItem(k) ?? d;
      } catch {
        return d;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* a browser that keeps nothing still shows every page */
      }
    },
  };

  // ── words ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  let WORDS = { en: {} };
  let ORDERS = [];
  let SITE = { languages: ["en"], product: null, repo: "" };
  let lang = "en";
  const t = (k, v = {}) => String(WORDS[lang]?.[k] ?? WORDS.en?.[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => (isRtl() && /^\d{4}-\d\d-\d\d$/.test(v[x]) ? `\u2066${v[x]}\u2069` : (v[x] ?? `{${x}}`)));
  // (a date keeps its order inside a line that runs from the right)
  const auto = (s) => `<span dir="auto">${esc(s)}</span>`;
  const mono = (s) => `<code>${esc(s)}</code>`;
  const named = (names, fallback = "") => (names ? (names[lang] ?? names[SITE.languages[0]] ?? names.en ?? fallback) : fallback);
  const count = (n, one, many) => t(n === 1 ? one : many, { n });
  const isRtl = () => lang === "ar";
  const cut = (s, max) => (s && s.length > max ? `${s.slice(0, max - 1)}…` : s || "");

  // ── data ───────────────────────────────────────────────────────────────────────────────────────────────────────────
  const cache = new Map();
  /** One data file, read once: null when it is not there. */
  const load = (name) => {
    if (!cache.has(name))
      cache.set(
        name,
        fetch(`${BASE}/data/${name}.json`, { headers: { accept: "application/json" } }).then(async (r) => {
          if (r.status === 404) return null;
          if (!r.ok) throw new Error(t("errStatus", { name, status: r.status }));
          const data = await r.json();
          if (name === "orders" && data?.orders) ORDERS = data.orders;
          return data;
        }),
      );
    return cache.get(name);
  };
  /** The office's issues, read through the product's read-only endpoint: null when it is not there. */
  const issues = () => {
    if (!cache.has("@issues"))
      cache.set(
        "@issues",
        fetch(`${BASE}/api/issues`, { headers: { accept: "application/json" } })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => (d && Array.isArray(d.tasks) ? d : null))
          .catch(() => null),
      );
    return cache.get("@issues");
  };

  // ── the address ────────────────────────────────────────────────────────────────────────────────────────────────────
  // Real paths under /brain, every choice in the query; /brain/#/map?… works where a product cannot route paths.
  const here = () => {
    const hash = location.hash.startsWith("#/") ? location.hash.slice(1) : "";
    const [path, query = ""] = hash ? hash.split("?") : [location.pathname.slice(BASE.length) || "/", location.search.slice(1)];
    return { parts: path.split("/").filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(query) };
  };
  const useHash = () => location.hash.startsWith("#/");
  const keep = ["lang"];
  /** An address of a page: its path under /brain and its choices; the language rides along. */
  const link = (path, params = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== "" && v !== null && v !== undefined) q.set(k, v);
    const now = here().q;
    for (const k of keep) if (!q.has(k) && now.get(k)) q.set(k, now.get(k));
    const s = q.toString();
    const p = `${path.startsWith("/") ? path : `/${path}`}`.replace(/\/$/, "") || "";
    return useHash() ? `${BASE}/#${p || "/"}${s ? `?${s}` : ""}` : `${BASE}${p}${s ? `?${s}` : ""}`;
  };
  /** Changes a choice of this page: the address is replaced, not pushed. */
  const choose = (changes) => {
    const { parts, q } = here();
    for (const [k, v] of Object.entries(changes)) {
      if (v === "" || v === null || v === undefined) q.delete(k);
      else q.set(k, v);
    }
    const s = q.toString();
    const p = `/${parts.map(encodeURIComponent).join("/")}`;
    history.replaceState(null, "", useHash() ? `${BASE}/#${p}${s ? `?${s}` : ""}` : `${BASE}${p === "/" ? "" : p}${s ? `?${s}` : ""}`);
    render();
  };
  const go = (href) => {
    history.pushState(null, "", href);
    render(true);
  };

  // ── the device, the theme and the language ─────────────────────────────────────────────────────────────────────────
  let device = store.get("brain.device", matchMedia("(min-width: 900px)").matches ? "desktop" : "phone");
  const width = () => (device === "desktop" ? 1280 : 390);
  const SIZE = { phone: [390, 844], desktop: [1280, 900] };
  const THEMES = ["auto", "light", "dark"];
  const setTheme = (th) => {
    store.set("brain.theme", th);
    if (th === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = th;
    const b = $("#theme");
    if (b) {
      b.dataset.on = th;
      b.title = t("theme", { theme: t(`theme_${th}`) });
      b.setAttribute("aria-label", b.title);
    }
  };
  /** The pages' languages: every language of their words, the product's own first (2.5). */
  const pageLangs = () => [...new Set([...SITE.languages.filter((l) => WORDS[l]), ...Object.keys(WORDS)])];
  const pickLang = () => {
    const asked = here().q.get("lang");
    const kept = store.get("brain.lang", "");
    lang = [asked, kept].find((l) => l && pageLangs().includes(l)) ?? pageLangs()[0] ?? "en";
    if (!WORDS[lang]) lang = "en";
    if (asked && pageLangs().includes(asked)) store.set("brain.lang", asked);
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl() ? "rtl" : "ltr";
  };

  // ── small parts ────────────────────────────────────────────────────────────────────────────────────────────────────
  const CHEV = `<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
  const a = (href, inner, cls = "") => `<a class="${cls}" href="${esc(href)}">${inner}</a>`;
  const ext = (href, inner, cls = "") => `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener">${inner}</a>`;
  const row = (href, main, side = "", sub = "") => `<a class="row" href="${esc(href)}"><span class="grow"><span class="line">${main}</span>${sub ? `<span class="sub">${sub}</span>` : ""}</span>${side}${CHEV}</a>`;
  const still = (main, side = "", sub = "") => `<div class="row still"><span class="grow"><span class="line">${main}</span>${sub ? `<span class="sub">${sub}</span>` : ""}</span>${side}</div>`;
  const empty = (k, v) => `<p class="empty">${esc(t(k, v))}</p>`;
  const h2 = (text, n, more = "") => `<h2 class="h">${text}${n === undefined ? "" : ` <span class="note num">${n}</span>`}${more}</h2>`;
  const seg = (name, items, on, label = "") => `<div class="seg" role="group"${label ? ` aria-label="${esc(label)}"` : ""}>${items.map(([k, text]) => `<button type="button" data-${name}="${esc(k)}" aria-pressed="${String(k) === String(on)}">${text}</button>`).join("")}</div>`;
  const chip = (name, k, text, on, cls = "") => `<button type="button" class="chip ${cls} ${String(k) === String(on) ? "on" : ""}" data-${name}="${esc(k)}" aria-pressed="${String(k) === String(on)}">${text}</button>`;
  const wire = (root, name, fn) => $$(`[data-${name}]`, root).forEach((b) => (b.onclick = (e) => (e.preventDefault(), fn(b.dataset[name], b))));
  const gh = (path) => (SITE.repo ? `https://github.com/${SITE.repo}/${path}` : "");
  const ghFile = (file, line) => gh(`blob/${SITE.testBranch || "test"}/${file}${line ? `#L${line}` : ""}`);
  const fileLink = (file, text) => (file && SITE.repo ? ext(ghFile(file), text ?? mono(file)) : mono(file ?? ""));
  const STAGE_COLOR = { office: "#5319e7", proposed: "#d4c5f9", "not-ready": "#e4e669", ready: "#0e8a16", "needs-human": "#d93f0b", accepted: "#1d76db", "on-test": "#0052cc", released: "#0b6b3a", "prio:1": "#b60205", "prio:2": "#d93f0b", "prio:3": "#fbca04", "prio:4": "#c2e0c6" };
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const inkOn = (hex) => {
    const l = lum(hex);
    return (l + 0.05) / (lum("#15211c") + 0.05) > 1.05 / (l + 0.05) ? "#15211c" : "#fff";
  };
  const label = (name, text = t(`stage_${name}`)) => {
    const c = STAGE_COLOR[name] ?? "#c5def5";
    return `<span class="pill lab" style="background:${c};color:${inkOn(c)}">${esc(text)}</span>`;
  };
  const prio = (n) => label(`prio:${n}`, `P${n}`);
  const STAGES = ["not-ready", "ready", "needs-human", "accepted", "on-test"];
  // the stages an order on the map may be at: the issue's, and the two ends only its own file says
  const MAP_STAGES = ["proposed", ...STAGES, "released"];

  // ── roles and pictures ─────────────────────────────────────────────────────────────────────────────────────────────
  const ROLE_COLORS = ["#4f6bed", "#2f80ed", "#e8912d", "#8e4ec6", "#12a594", "#d6409f"];
  let ROLES = [];
  const roleColor = (id) => (id === "public" ? "#9aa8a1" : id === "no-role" ? "#8b8d98" : ROLE_COLORS[ROLES.findIndex((r) => r.id === id)] ?? "#8b8d98");
  const roleName = (id) => (id === "public" || id === "no-role" ? t(`role_${id}`) : named(ROLES.find((r) => r.id === id)?.label, id));
  const dot = (id) => `<i class="dot" style="background:${roleColor(id)}" title="${esc(roleName(id))}"></i>`;
  const dots = (s) => `<span class="dots">${s.roles.map(dot).join("")}</span>`;
  /** Whether a role may open a screen: «public» opens to everyone, signed in or not. */
  const opens = (s, role) => !role || s.roles.includes(role) || s.roles.includes("public");
  /** A screen's picture: the role's own, else the first role's, at this width, else the phone's, else in another
   *  language; null when none was taken. */
  const shot = (map, s, role, w = width()) => {
    const all = map.shots.filter((x) => x.screen === s.id && !x.state);
    const tries = [
      [role, w, lang],
      [s.roles[0], w, lang],
      [role, 390, lang],
      [s.roles[0], 390, lang],
      ...SITE.languages.flatMap((x) => [
        [role, w, x],
        [s.roles[0], w, x],
        [s.roles[0], 390, x],
      ]),
    ];
    for (const [r, wd, l] of tries) {
      const found = all.find((x) => x.role === r && x.width === wd && x.lang === l);
      if (found) return { src: `${BASE}/files/shots/${found.file.split("/").pop()}`, own: r === role, width: wd, lang: l, taken: found.taken, served: found.served, stale: Boolean(found.stale) };
    }
    return null;
  };
  /** Why a screen has no picture, in words, and what would capture it: never a silent blank. */
  const whyNone = (s) => {
    const w = s.why ?? { code: "notYet" };
    if (w.code === "waits") return t("whyWaits", { what: named(w.say, "") || Object.values(w.say ?? {})[0] || "" });
    if (w.code === "sample") return t("whySample", { param: w.param });
    if (w.code === "elsewhere") return t("whyElsewhere", { at: w.at });
    if (w.code === "failed") return t("whyFailed", { what: w.say });
    return t("whyNotYet");
  };
  const noShot = (s, cls = "") => `<span class="noshot ${cls}"><span><b>${esc(t("noPicture"))}</b><span dir="auto">${esc(whyNone(s))}</span>${mono(s.path)}</span></span>`;
  /** A picture's language, when it is not the page's: the tile says so instead of passing it off as this language's. */
  const otherLang = (p) => (p && p.lang && p.lang !== lang ? `<span class="badge lang">${esc(t("pictureIn", { lang: t(`lang_${p.lang}`) }))}</span>` : "");
  /** When a picture was taken and at which commit. */
  const takenLine = (p) => (p?.taken ? t(p.served ? "takenAt" : "takenOn", { date: p.taken.slice(0, 10), sha: (p.served ?? "").slice(0, 7) }) : "");
  const ARABIC = /[\u0600-\u06ff]/;
  const titleOf = (title) => {
    if (title && typeof title === "object") return named(title, "");
    const parts = String(title ?? "").split(" · ");
    const arabicOnly = (x) => ARABIC.test((/[A-Za-z\u0600-\u06ff]/.exec(x.replace(/«[^»]*»|"[^"]*"/g, "")) ?? [""])[0]);
    const ar = parts.filter(arabicOnly);
    const other = parts.filter((x) => !arabicOnly(x));
    if (!ar.length || !other.length) return String(title ?? "");
    return (lang === "ar" ? ar : other).join(" · ");
  };
  /** The words of an id: «shelfOfMember» reads «Shelf of member». */
  const wordsOf = (id) => {
    const s = String(id ?? "").replace(/[-_.]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim().toLowerCase();
    return s ? s[0].toUpperCase() + s.slice(1) : "";
  };
  /** A sketch screen's title: {en, ar} in the page's language, a plain string as it is, else the words of its id. */
  const screenTitle = (title, id) => (title && typeof title === "object" ? named(title, "") || Object.values(title)[0] || wordsOf(id) : typeof title === "string" && title ? title : wordsOf(id));
  const pathOf = (s) => s.path.replace(/\[([^\]]+)\]/g, (_, k) => encodeURIComponent(s.sample?.[k] ?? k));
  const screenName = (s) => named(s.names, "") || wordsOf(s.id);
  const moduleName = (map, id) => named(map?.modules?.[id]?.names, "") || Object.values(map?.modules?.[id]?.names ?? {})[0] || wordsOf(id);
  /** How a fact is known: a small sign, told apart by its shape and its colour, with its words beside the pointer. */
  const KNOWN = ["seen", "from-code", "by-a-person", "sketch", "unproven"];
  const sign = (k) => `<i class="sign ${k}" role="img" title="${esc(t(`known_${k}`))}" aria-label="${esc(t(`known_${k}`))}"></i>`;
  const signsLegend = () => `<p class="note signs">${esc(t("howKnown"))} ${KNOWN.map((k) => `<span>${sign(k)} ${esc(t(`known_${k}`))}</span>`).join(" ")}</p>`;
  /** A journey's name, then its id, small: the name is what a person knows it by. */
  const journeyName = (j, max = 0) => `${auto(max ? cut(titleOf(j.title), max) : titleOf(j.title))} <small class="id">${esc(j.id)}</small>`;

  // the orders: their pictures, and the stage of their issue when the issues are known
  const picUrl = (p) => `${BASE}/files/${p.file.replace(/^brain\//, "")}`;
  /** The newest version that has a picture of this view (and screen): the map and the lists show that one. */
  const newestPictured = (o, screenId, when) => Math.max(1, ...o.pictures.filter((p) => p.view === when && (!screenId || p.screen === screenId)).map((p) => p.v));
  /** Which state stands for a screen when none is asked for: the one with data, never an empty or a failed one while
   *  there is another. */
  const stateRank = (s) => (/^with-data/.test(s) ? 0 : /^(empty|first-time|loading|failed|no-permission)/.test(s) ? 2 : 1);
  /** An order's picture: this view, version, screen and state, at this width and language, else the nearest. */
  const orderPic = (o, screenId, when, w = width(), v = newestPictured(o, screenId, when), state = null, l = lang) => {
    const pick = (wd, ln) => o.pictures.filter((p) => p.view === when && p.v === v && p.width === wd && p.lang === ln && (!screenId || p.screen === screenId) && (!state || p.state === state)).sort((x, y) => stateRank(x.state) - stateRank(y.state))[0];
    // another language's picture before none: the product's first, then any it has
    const p = [l, ...SITE.languages].reduce((found, x) => found ?? pick(w, x) ?? pick(390, x) ?? pick(1280, x), null);
    return p ? picUrl(p) : null;
  };
  /** An order's sketch drawn from the product's own components, as a page of the product: null where this version has
   *  none, or none in this state. */
  const liveSketch = (o, { v = 1, screen = "", state = "", l = lang } = {}) => {
    const own = (o.live ?? []).find((x) => x.v === v);
    if (!own || (state && !own.states.includes(state))) return null;
    const q = new URLSearchParams({ v: String(v), lang: l });
    if (screen) q.set("screen", screen);
    if (state) q.set("state", state);
    return `${BASE}/orders/${o.n}/sketch?${q}`;
  };
  /** An order's stage: its issue's where the issues are read, else the one the master wrote in its order.json, which is
   *  also the only place that says «released». */
  const stageOf = (tasks, n) => {
    const own = ORDERS.find((x) => x.n === n)?.stage ?? null;
    return own === "released" ? own : (tasks?.find((x) => x.n === n)?.stage ?? own);
  };
  const waiting = (orders, tasks) => orders.filter((o) => stageOf(tasks, o.n) === "ready");
  const orderTitle = (o, tasks) => named(o.title) || Object.values(o.title ?? {})[0] || tasks?.find((x) => x.n === o.n)?.title || `#${o.n}`;

  // ── a device frame: a page at its real width, scaled to the room it has ────────────────────────────────────────────
  const frame = (src, dev = device, cls = "") => `<div class="device ${dev} ${cls}" data-w="${SIZE[dev][0]}" data-h="${SIZE[dev][1]}"><div class="screenbox"><iframe src="${esc(src)}" title="${esc(t("liveFrame"))}" loading="lazy" referrerpolicy="same-origin"></iframe></div></div>`;
  const fitDevices = (root) =>
    $$(".device", root).forEach((d) => {
      const w = Number(d.dataset.w);
      const h = Number(d.dataset.h);
      const box = $(".screenbox", d);
      const inner = d.clientWidth - (d.offsetWidth - d.clientWidth);
      const k = Math.min(1, (d.clientWidth || inner) / w);
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;
      box.style.transform = `scale(${k})`;
      d.style.height = `${h * k + (d.offsetHeight - d.clientHeight)}px`;
    });
  addEventListener("resize", () => fitDevices(document));

  // ── markdown, drawn safely: every word is escaped first ────────────────────────────────────────────────────────────
  const inline = (s, from = "") =>
    esc(s)
      .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
        const h = href.replace(/&amp;/g, "&");
        if (/^https?:\/\//.test(h)) return `<a href="${esc(h)}" target="_blank" rel="noopener">${text}</a>`;
        if (/\.md(#.*)?$/.test(h)) {
          const dir = from.split("/").slice(0, -1);
          for (const p of h.split("#")[0].split("/")) p === ".." ? dir.pop() : p !== "." && dir.push(p);
          return `<a href="${esc(link("/md", { path: dir.join("/") }))}">${text}</a>`;
        }
        return text;
      });
  function markdown(text, from = "") {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) {
        const code = [];
        for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
        i++;
        out.push(`<pre dir="ltr"><code>${esc(code.join("\n"))}</code></pre>`);
      } else if (/^#{1,6}\s/.test(l)) {
        const n = Math.min(6, l.match(/^#+/)[0].length + 1);
        out.push(`<h${n} dir="auto">${inline(l.replace(/^#+\s*/, ""), from)}</h${n}>`);
        i++;
      } else if (/^\s*\|/.test(l)) {
        const rows = [];
        for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) if (!/^\s*\|\s*:?-{2,}/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        out.push(`<div class="tablebox"><table>${rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td dir="auto">${inline(c, from)}</td>` : `<th dir="auto">${inline(c, from)}</th>`)).join("")}</tr>`).join("")}</table></div>`);
      } else if (/^\s*([-*]|\d+\.)\s/.test(l)) {
        const ordered = /^\s*\d+\./.test(l);
        const items = [];
        for (; i < lines.length && /^\s*([-*]|\d+\.)\s|^\s{2,}\S/.test(lines[i]) && lines[i].trim(); i++) {
          if (/^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s/, ""));
          else items[items.length - 1] += ` ${lines[i].trim()}`;
        }
        out.push(`<${ordered ? "ol" : "ul"} class="md-list">${items.map((x) => `<li dir="auto">${inline(x, from)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
      } else if (/^>\s?/.test(l)) {
        const q = [];
        for (; i < lines.length && /^>\s?/.test(lines[i]); i++) q.push(lines[i].replace(/^>\s?/, ""));
        out.push(`<blockquote dir="auto">${inline(q.join(" "), from)}</blockquote>`);
      } else if (l.trim()) {
        const p = [];
        for (; i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*\||\s*([-*]|\d+\.)\s|>)/.test(lines[i]); i++) p.push(lines[i]);
        // a line that begins with a name and a colon («Base: …», «What must stay: …») stays a line of its own
        out.push(`<p dir="auto">${p.map((x, k) => `${k ? (/^[A-Z][\w ]{1,30}:/.test(x) ? "<br>" : " ") : ""}${x}`).join("").split("<br>").map((x) => inline(x, from)).join("<br>")}</p>`);
      } else i++;
    }
    return `<div class="md">${out.join("")}</div>`;
  }

  /** Buttons that each show a sentence to say to a chat, with one that copies it. `list`: [[label, sentence, class]]. */
  const sayings = (list, more = "") => `<div class="two" data-sayings>${list.map(([text, sentence, cls = ""]) => `<button type="button" class="btn ${cls}" data-sentence="${esc(sentence)}">${esc(text)}</button>`).join("")}${more}
      <div class="say" hidden><p class="note">${esc(t("sayToChat"))}</p><p class="sentence" dir="auto"></p><div class="actions"><button type="button" class="btn" data-copy>${esc(t("copy"))}</button></div></div></div>`;
  const wireCopy = (say) => {
    const copy = $("[data-copy]", say);
    copy.onclick = () => navigator.clipboard?.writeText($(".sentence", say).textContent).then(() => (copy.textContent = t("copied")));
    return (sentence) => {
      $(".sentence", say).textContent = sentence;
      copy.textContent = t("copy");
      say.hidden = false;
    };
  };
  const wireSayings = (root) =>
    $$("[data-sayings]", root).forEach((box) => {
      const show = wireCopy($(".say", box));
      $$("[data-sentence]", box).forEach((b) => (b.onclick = () => show(b.dataset.sentence)));
    });

  // ── the two buttons of a sketch, without the live endpoint: the sentence to say to a chat (6.4) ────────────────────
  const twoButtons = (n, v = null) => `<div class="two" data-two="${n}">
      <button type="button" class="btn primary" data-say="accept">${esc(t("accept"))}</button>
      <button type="button" class="btn" data-say="change">${esc(t("sendToChat"))}</button>
      <div class="say" hidden><p class="note">${esc(t("sayToChat"))}</p><p class="sentence" dir="auto"></p>
      <div class="actions"><button type="button" class="btn" data-copy>${esc(t("copy"))}</button>${SITE.repo ? ext(gh(`issues/${n}`), esc(t("openIssue", { n }))) : ""}</div></div></div>`;
  /** What to say to accept an order: its version where it has several, and the commit of the sketch as it is seen here, so
   *  that the master can tell whether it is still that one. */
  const acceptWords = (n, v, seen) => `${t(v ? "sayAcceptV" : "sayAccept", { n, v })}${seen ? t("sayAt", { sha: seen.slice(0, 7) }) : ""}`;
  const wireTwo = (root, version = () => null) =>
    $$("[data-two]", root).forEach((box) => {
      const n = Number(box.dataset.two);
      const show = wireCopy($(".say", box));
      $$("[data-say]", box).forEach((b) => (b.onclick = () => show(b.dataset.say === "accept" ? acceptWords(n, version(), ORDERS.find((o) => o.n === n)?.seen) : t("sayChange", { n }))));
    });
  /** What changed under an order, where its stage makes it matter: the screen's code since the sketch was drawn, before the
   *  accept and before the build; the sketch since its accept, before the build. */
  const movedLines = (o, stage) => {
    const m = o?.moved;
    if (!m || !["ready", "needs-human", "accepted"].includes(stage)) return "";
    const out = [];
    if (stage === "accepted" && m.afterAccept?.length) out.push(t("changedAfterAccept", { files: m.afterAccept.join(", ") }));
    if (m.base === "changed") out.push(t(stage === "accepted" ? "baseChangedBuild" : "baseChanged", { screens: m.screens.map((id) => named(m.names[id], "") || wordsOf(id)).join(" · ") }));
    else if (m.base === "unsaid") out.push(t("baseUnsaid"));
    return `${out.map((x) => `<p class="warn" dir="auto">${esc(x)}</p>`).join("")}${m.base === "unknown" ? `<p class="note">${esc(t("baseUnknown", { sha: o.base.slice(0, 7) }))}</p>` : ""}`;
  };

  // ── the pages ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const notFound = () => ({ title: t("notFound"), back: link("/"), body: `<p class="empty">${esc(t("notFoundLine"))} ${a(link("/"), esc(t("toFront")))}</p>` });
  const noMap = () => ({ title: t("map"), body: `<p class="empty">${esc(t("noMap"))}</p>` });
  const notRead = (x) => (x?.notRead ? `<p class="warn" dir="auto">${esc(t("notRead", { what: x.notRead }))}</p>` : "");
  const thumb = (map, s, role, cls = "", known = "") => {
    const p = shot(map, s, role);
    return `<a class="thumb ${device} ${cls}" href="${esc(link(`/screens/${s.id}`, { role }))}">${p ? `<img loading="lazy" src="${esc(p.src)}" alt="">${otherLang(p)}` : noShot(s)}<span class="cap"><b dir="auto">${known ? `${sign(known)} ` : ""}${esc(screenName(s))}</b><code>${esc(s.path)}</code>${dots(s)}</span></a>`;
  };

  /** The milestones the goals name and those GitHub has, as one list: each with its goal, or with none. */
  const milestonesOf = (goals, iss) => {
    const there = iss?.milestones ?? null;
    const out = goals.flatMap((g) => g.milestones.map((title) => ({ title, goal: g.title, ...(there?.find((m) => m.title === title) ?? { missing: Boolean(there) }) })));
    for (const m of there ?? []) if (!out.some((x) => x.title === m.title)) out.push({ ...m, goal: null });
    return out;
  };
  const milestoneTile = (m) => {
    const all = (m.open ?? 0) + (m.closed ?? 0);
    const inside = `<b dir="auto">${esc(m.title)}</b>${m.due ? `<span class="note">${esc(t("due", { date: m.due }))}</span>` : ""}${m.url ? `<span class="bar" role="img" aria-label="${esc(t("tasksClosed", { n: m.closed, m: all }))}"><i style="width:${all ? (100 * m.closed) / all : 0}%"></i></span><span class="note num">${esc(t("tasksClosed", { n: m.closed, m: all }))}</span>` : ""}${m.missing ? `<span class="warnpill pill">${esc(t("milestoneMissing"))}</span>` : m.goal ? `<span class="note" dir="auto">${esc(m.goal)}</span>` : `<span class="warnpill pill">${esc(t("milestoneNoGoal"))}</span>`}`;
    return m.url ? `<a class="tile" href="${esc(link("/issues", { milestone: m.title }))}">${inside}</a>` : `<div class="tile">${inside}</div>`;
  };

  // ── the journeys' decisions
  const DECIDE = ["keep", "change", "retire"];
  const decisionChip = (j) => (j.decision ? `<span class="pill dec ${j.decision.what}">${esc(t(`decided_${j.decision.what}`))}</span>` : `<span class="pill dec">${esc(t("undecided"))}${j.proposed ? ` · ${esc(t("proposedIs", { what: t(`decided_${j.proposed.what}`) }))}` : ""}</span>`);
  const decideButtons = (j) => {
    const first = j.proposed?.what;
    return sayings([...DECIDE].sort((x, y) => (y === first) - (x === first)).map((what) => [t(`decided_${what}`), t(`say_${what}`, { id: j.id }), what === first ? "primary" : ""]));
  };
  /** Decided to be changed or retired, with no order that is under way on any of its screens. */
  const noOrderYet = (j, os, tasks) => ["change", "retire"].includes(j.decision?.what) && !os.some((o) => !["on-test", "released"].includes(stageOf(tasks, o.n)) && o.screensTouched.some((s) => j.screens.includes(s)));

  const pages = {};

  // 3.1 the front
  pages[""] = async () => {
    const [checks, orders, iss, journeys, goals] = await Promise.all([load("checks"), load("orders"), issues(), load("journeys"), load("goals")]);
    const tasks = iss?.tasks ?? null;
    const os = orders?.orders ?? [];
    const days = (at) => Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 86400000));
    let needs = "";
    if (tasks) {
      const list = tasks.filter((x) => x.open && (x.stage === "needs-human" || x.stage === "ready")).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      needs = `${h2(esc(t("needsPerson")), list.length)}${
        list.length
          ? `<div class="list">${list
              .map((x) => {
                const o = os.find((y) => y.n === x.n);
                const pic = o && orderPic(o, null, "after");
                return `<div class="row still need"><span class="grow"><span class="line">${mono(`#${x.n}`)} ${auto(x.title)} ${label(x.stage)} <span class="note">${esc(count(days(x.createdAt), "dayOne", "dayMany"))}</span></span>
                  <span class="sub">${[o ? a(link(`/orders/${x.n}`), esc(t("brainLink"))) : "", SITE.repo ? ext(gh(`issues/${x.n}`), esc(t("onGitHub"))) : ""].filter(Boolean).join(" · ")}</span>
                  ${o ? movedLines(o, x.stage) : ""}${x.stage === "ready" ? twoButtons(x.n) : `<span class="sub">${esc(t("askQuestions", { n: x.n }))}</span>`}</span>${pic ? `<img class="pic ${device}" src="${esc(pic)}" alt="">` : ""}</div>`;
              })
              .join("")}</div>`
          : empty("nothingWaits")
      }`;
      const oldest = list[0];
      needs += `<p class="note">${esc(oldest ? t("oldestWait", { days: days(oldest.createdAt), n: oldest.n }) : t("noWait"))}</p>`;
      const chips = STAGES.map((st) => [st, tasks.filter((x) => x.stage === st && (st !== "on-test" || days(x.closedAt ?? x.createdAt) <= 14)).length]);
      needs += `${h2(esc(t("tasksByStage")))}<div class="chips">${chips.map(([st, n]) => `<a class="chip" href="${esc(link("/issues", { stage: st }))}">${label(st)} <b class="num">${n}</b></a>`).join("")}</div>`;
      const building = tasks.filter((x) => x.open && x.stage === "accepted");
      needs += `${h2(esc(t("beingBuilt")), building.length)}${building.length ? `<div class="list">${building.map((x) => row(link("/issues", { q: x.n }), `${mono(`#${x.n}`)} ${auto(x.title)}`, label(x.stage))).join("")}</div>` : empty("nothingBuilt")}`;
    } else {
      needs = `${h2(esc(t("needsPerson")))}<p class="note">${esc(t("noEndpoint"))}</p><div class="chips">${["needs-human", "ready", ...STAGES.filter((s) => s !== "needs-human" && s !== "ready")]
        .map((st) => (SITE.repo ? ext(gh(`issues?q=${encodeURIComponent(`is:issue is:open label:office label:${st}`)}`), `${label(st)}`, "chip") : ""))
        .join("")}</div>`;
    }
    const c = checks;
    const stones = milestonesOf(goals?.goals ?? [], iss);
    const open = (journeys ?? []).filter((j) => !j.decision && j.proposed);
    const toDo = (journeys ?? []).filter((j) => noOrderYet(j, os, tasks));
    const journeyRow = (j, buttons) => `<div class="row still need"><span class="grow"><span class="line">${a(link(`/journeys/${j.id}`), journeyName(j))} ${decisionChip(j)}</span><span class="sub" dir="auto">${esc((j.decision ?? j.proposed)?.why ?? "")}</span>${buttons}</span></div>`;
    const decide = `${open.length ? `${h2(esc(t("journeysToDecide")), open.length)}<div class="list">${open.slice(0, 3).map((j) => journeyRow(j, decideButtons(j))).join("")}${open.length > 3 ? row(link("/journeys", { view: "open" }), esc(t("allOfThem", { n: open.length }))) : ""}</div>` : ""}
      ${toDo.length ? `${h2(esc(t("decidedNoOrder")), toDo.length)}<div class="list">${toDo.slice(0, 3).map((j) => journeyRow(j, sayings([[t("newOrder"), t("sayJourneyOrder", { id: j.id, title: titleOf(j.title) }), "primary"]]))).join("")}${toDo.length > 3 ? row(link("/journeys", { view: "todo" }), esc(t("allOfThem", { n: toDo.length }))) : ""}</div>` : ""}`;
    const tiles = [
      ["map", "tabMap", "lineMap"],
      ["issues", "tabIssues", "lineIssues"],
      ["designsystem", "tabDesign", "lineDesign"],
      ["structure", "tabStructure", "lineStructure"],
      ["orders", "pageOrders", "lineOrders"],
      ["more", "tabMore", "lineMore"],
    ];
    return {
      title: t("front"),
      body: `<section class="hero"><span class="eyebrow">${esc(t("brainOf"))}</span><h2 dir="auto">${esc(named(SITE.product, SITE.repo))}</h2><p class="note">${esc(t("frontLead"))}</p>
        ${sayings([[t("newOrder"), t("sayNewOrder"), "primary"]], `${a(link("/map"), esc(t("tabMap")), "btn")}${SITE.repo ? ext(gh(`issues/new?labels=office,not-ready`), esc(t("newOrderForm")), "quiet") : ""}`)}</section>
        ${needs}
        ${decide}
        ${stones.length ? `${h2(esc(t("milestones")), stones.length)}<div class="tiles">${stones.map(milestoneTile).join("")}</div>` : ""}
        ${c ? `<p class="note">${a(link("/checks"), esc(t("checksLine", { n: c.tested, m: c.features })))}</p>` : ""}
        ${h2(esc(t("pages")))}<div class="tiles">${tiles.map(([p, k, l]) => `<a class="tile" href="${esc(link(`/${p}`))}"><b>${esc(t(k))}</b><span class="note">${esc(t(l))}</span></a>`).join("")}</div>`,
      after: (el) => wireTwo(el),
    };
  };

  // the filters of the map and the screens (4.1): every one kept in the address
  const filtersOf = (q) => ({ role: q.get("role") ?? "", flow: q.get("flow") ?? "", stage: q.get("stage") ?? "", module: q.get("module") ?? "", sketch: q.get("sketch") ?? "", order: q.get("order") ?? "", q: q.get("q") ?? "" });
  const shownScreens = (map, os, tasks, f) => {
    const flow = map.journeys.find((j) => j.id === f.flow);
    const touchedBy = (list) => new Set(list.flatMap((o) => o.screensTouched));
    const atStage = f.stage ? touchedBy(os.filter((o) => stageOf(tasks, o.n) === f.stage)) : null;
    const waitingSet = f.sketch === "waiting" ? touchedBy(waiting(os, tasks)) : null;
    const order = f.order && f.order !== "none" ? os.find((o) => String(o.n) === f.order) : null;
    const anyOrder = touchedBy(os);
    const words = f.q.trim().toLowerCase();
    return map.screens.filter(
      (s) =>
        !s.dev &&
        opens(s, f.role) &&
        (!flow || flow.steps.some((x) => x.screen === s.id)) &&
        (!atStage || atStage.has(s.id)) &&
        (!waitingSet || waitingSet.has(s.id)) &&
        (!f.module || s.module === f.module) &&
        (!order || order.screensTouched.includes(s.id)) &&
        (f.order !== "none" || !anyOrder.has(s.id)) &&
        (!words || `${s.id} ${s.path} ${screenName(s)}`.toLowerCase().includes(words)),
    );
  };
  const filterBar = (map, os, tasks, f, withSearch) => {
    const roles = map.roles;
    const modules = [...new Set(map.screens.filter((s) => !s.dev).map((s) => s.module))];
    return `<div class="mapbar">
      <div class="chips scroll">${seg("role", [["", esc(t("allRoles"))], ...roles.map((r) => [r, `${dot(r)} ${esc(roleName(r))}`])], f.role, t("filterRole"))}</div>
      ${map.journeys.length ? `<div class="chips scroll">${chip("flow", "", esc(t("allFlows")), f.flow)}${map.journeys.map((j) => chip("flow", j.id, journeyName(j, 28), f.flow)).join("")}</div>` : ""}
      ${os.some((o) => stageOf(tasks, o.n)) ? `<div class="chips scroll">${chip("stage", "", esc(t("allStages")), f.stage)}${MAP_STAGES.filter((s) => os.some((o) => stageOf(tasks, o.n) === s)).map((s) => chip("stage", s, esc(t(`stage_${s}`)), f.stage)).join("")}${chip("sketch", f.sketch === "waiting" ? "" : "waiting", esc(t("hasSketchWaiting")), f.sketch === "waiting" ? "" : "x", "sk")}</div>` : ""}
      <div class="chips scroll">${chip("module", "", esc(t("allModules")), f.module)}${modules.map((m) => chip("module", m, auto(moduleName(map, m)), f.module)).join("")}
      ${os.length ? `<span class="sep"></span>${chip("order", "", esc(t("allScreens")), f.order)}${chip("order", "none", esc(t("noSketch")), f.order)}${os.map((o) => chip("order", o.n, `#${o.n} ${auto(cut(orderTitle(o, tasks), 28))}`, f.order, "sk")).join("")}` : ""}</div>
      ${withSearch ? `<input class="search" type="search" data-search value="${esc(f.q)}" placeholder="${esc(t("searchScreens"))}" aria-label="${esc(t("searchScreens"))}">` : ""}
    </div>`;
  };
  const wireFilters = (el) => {
    for (const k of ["role", "flow", "stage", "module", "sketch", "order"]) wire(el, k, (v) => choose({ [k]: v }));
    const s = $("[data-search]", el);
    if (s)
      s.oninput = () => {
        const at = s.selectionStart;
        choose({ q: s.value });
        const again = $("[data-search]");
        again.focus();
        again.setSelectionRange(at, at);
      };
  };

  /** A sketch's own screens for its lane: those of its sketch.json, else, for an order drawn the older way, a frame per
   *  screen it pictures or touches; each with its name in words, never its id. */
  const sketchScreens = (o, nameOf) => {
    const own = (o.sketch?.screens ?? []).filter((x) => x.id ?? x.screen);
    const list = own.length ? own.map((x) => ({ sid: x.id ?? x.screen, title: x.title, replaces: x.replaces ?? null })) : [...new Set([...o.pictures.map((p) => p.screen), ...o.screensTouched])].map((sid) => ({ sid, title: null, replaces: sid }));
    return list.map((x) => ({ ...x, title: x.title ? screenTitle(x.title, x.sid) : nameOf(x.replaces ?? x.sid) }));
  };
  /** The orders that have a lane: every one with a sketch, under the filters. One that touches no screen of the map (a
   *  brand-new screen, tied to nothing yet) has its lane too, and says so. */
  const lanesOfSketches = (os, { ids, order, stage, filtered, stageOf: at }) =>
    os.filter((o) => (o.sketch?.screens?.length || o.pictures.length) && order !== "none" && (!order || String(o.n) === order) && (!stage || at(o.n) === stage) && (o.screensTouched.some((s) => ids.has(s)) || (!o.screensTouched.length && !filtered)));
  /** A sketch's arrows: those its sketch.json writes, and, from the real screen to each of its screens that changes it
   *  and that no written arrow reaches, one that says so. */
  const sketchArrows = (o, pos, words) => {
    const end = (id) => (pos[`#${o.n}:${id}`] ? `#${o.n}:${id}` : pos[id] ? id : null);
    const out = [];
    for (const x of o.sketch?.arrows ?? []) if (end(x.from) && end(x.to)) out.push({ from: end(x.from), to: end(x.to), label: (typeof x.label === "object" ? screenTitle(x.label, "") : x.label) || `#${o.n}`, kind: "sketch" });
    for (const x of sketchScreens(o, (id) => id)) {
      const to = `#${o.n}:${x.sid}`;
      if (x.replaces && pos[x.replaces] && pos[to] && !out.some((y) => y.from === x.replaces && y.to === to)) out.push({ from: x.replaces, to, label: words, kind: "sketch" });
    }
    return out;
  };

  /** The map's bands: one per role, its screens in order, each followed by the sketches that change it; a sketch of a
   *  new screen stands beside the screen an arrow says it is reached from, else beside its order's other screens; what
   *  is tied to nothing has a band of its own, last. A released order's tile is the screen itself: it is drawn only
   *  when asked for. */
  const bandsOf = (lanes, orders, nameOf) => {
    const home = new Map(lanes.flatMap((l) => l.screens.map((s) => [s.id, []])));
    const loose = [];
    for (const o of orders) {
      let last = null;
      for (const x of sketchScreens(o, nameOf)) {
        const from = (o.sketch?.arrows ?? []).find((y) => y.to === x.sid && home.has(y.from))?.from;
        const at = home.has(x.replaces) ? x.replaces : (from ?? last ?? (o.sketch?.screens?.length ? null : o.screensTouched.find((s) => home.has(s))) ?? null);
        (at ? home.get(at) : loose).push({ o, ...x });
        last = at ?? last;
      }
    }
    const bands = lanes.filter((l) => l.screens.length).map((l) => ({ role: l.role, count: l.screens.length, tiles: l.screens.flatMap((s) => [{ s }, ...home.get(s.id)]) }));
    return loose.length ? [...bands, { role: null, count: loose.length, tiles: loose }] : bands;
  };

  // 4 the map
  let view = null;
  pages.map = async ({ q }) => {
    const [map, orders, iss, cov] = await Promise.all([load("map"), load("orders"), issues(), load("coverage")]);
    if (!map) return noMap();
    const tasks = iss?.tasks ?? null;
    // every order that has drawn something, a brand-new screen's too: it is on the map the moment its folder is there
    const os = (orders?.orders ?? []).filter((o) => o.screensTouched.length || o.sketch?.screens?.length || o.pictures.length);
    const f = filtersOf(q);
    const shown = shownScreens(map, os, tasks, f);
    return {
      title: t("map"),
      full: true,
      body: `${filterBar(map, os, tasks, f, false)}
        <div class="mapbar count"><span>${[cov ? t("mapCount", { n: cov.pictures, of: cov.of, named: cov.named, screens: cov.screens }) : "", cov?.modules ? t("modulesNamed", { n: cov.modulesNamed, m: cov.modules }) : "", cov?.newest ? takenLine(cov.newest) : "", cov?.stale?.length ? [t("staleCount", { n: cov.stale.length })] : ""].filter((x) => x.length).map((x) => `<bdi class="${Array.isArray(x) ? "old" : ""}" dir="${isRtl() ? "rtl" : "ltr"}">${esc(x)}</bdi>`).join(" · ")}</span><button type="button" class="chip ${q.get("live") === "1" ? "on" : ""}" data-live aria-pressed="${q.get("live") === "1"}">${esc(t("liveFrames"))}</button></div>
        <div class="canvas" id="canvas" tabindex="0" aria-label="${esc(t("map"))}"><div class="world" id="world"></div>${shown.length ? "" : empty("noScreenMatches")}</div>
        <details class="legend" ${store.get("brain.legend", "closed") === "open" ? "open" : ""}><summary>${esc(t("legend"))}</summary>
          <p><i class="lg brain"></i> ${esc(t("lgMeant"))}</p><p><i class="lg code"></i> ${esc(t("lgCode"))}</p><p><i class="lg sketch"></i> ${esc(t("lgSketch"))}</p><p><span class="mark">#12</span> ${esc(t("lgMark"))}</p>
          <p>${map.roles.map((r) => `${dot(r)} ${esc(roleName(r))}`).join(" · ")}</p><p class="note">${esc(t("lgHow"))}</p><p class="note">${esc(t("lgLive"))}</p></details>
        <div class="zoom"><button type="button" class="btn" data-z="in" aria-label="${esc(t("zoomIn"))}">+</button><button type="button" class="btn" data-z="out" aria-label="${esc(t("zoomOut"))}">−</button><button type="button" class="btn" data-z="fit">${esc(t("fit"))}</button></div>
        <div class="sheet" id="sheet" hidden role="dialog" aria-modal="true"></div>`,
      after: (el) => {
        wireFilters(el);
        $("[data-live]", el).onclick = () => choose({ live: q.get("live") === "1" ? "" : "1" });
        $(".legend", el).ontoggle = (e) => store.set("brain.legend", e.target.open ? "open" : "closed");
        drawMap(el, map, os, tasks, f, shown, q.get("live") === "1");
      },
    };
  };

  function drawMap(el, map, os, tasks, f, shown, liveOn) {
    const canvas = $("#canvas", el);
    const world = $("#world", el);
    const desk = device === "desktop";
    const [FW, IH] = desk ? [288, 180] : [140, 303];
    const CAP = desk ? 66 : 56;
    // a tile's own head, over its picture and never on it: what a picture shows first is its heading
    const BAR = desk ? 36 : 28;
    const FH = BAR + IH + CAP;
    const [GX, GY, PAD, HEAD] = desk ? [36, 44, 28, 64] : [18, 26, 14, 48];
    const ids = new Set(shown.map((s) => s.id));
    // the bands: one per role the routes use (or the role picked), as wide as the window at a size that is read
    const lanes = (f.role ? [f.role] : map.roles).map((r) => ({ role: r, screens: [] }));
    for (const s of shown) {
      if (f.role) lanes[0].screens.push(s);
      else (lanes.find((l) => l.role === s.roles[0]) ?? lanes[0])?.screens.push(s);
    }
    const order = (x, y) => (y.id === map.start) - (x.id === map.start) || x.module.localeCompare(y.module) || x.id.localeCompare(y.id);
    for (const l of lanes) l.screens.sort(order);
    const nameOf = (id) => named(map.screens.find((s) => s.id === id)?.names, "") || wordsOf(id);
    const drawn = lanesOfSketches(os, { ids, order: f.order, stage: f.stage, filtered: Boolean(f.role || f.module || f.flow || f.sketch), stageOf: (n) => stageOf(tasks, n) }).filter((o) => f.order || f.stage || stageOf(tasks, o.n) !== "released");
    const bands = bandsOf(lanes, drawn, nameOf);
    const READ = desk ? 0.72 : 0.94;
    const per = Math.max(2, Math.floor((canvas.clientWidth / READ - PAD * 2 + GX) / (FW + GX)));
    const W = PAD * 2 + per * (FW + GX) - GX;
    const pos = {};
    let H = PAD;
    for (const b of bands) {
      b.y = H;
      H += HEAD;
      b.tiles.forEach((x, k) => (pos[x.s ? x.s.id : `#${x.o.n}:${x.sid}`] = { x: PAD + (k % per) * (FW + GX), y: H + Math.floor(k / per) * (FH + GY), ...x }));
      H += Math.ceil(b.tiles.length / per) * (FH + GY);
    }
    // right to left: the first tile on the right
    const X = (x, w = FW) => (isRtl() ? W - x - w : x);
    // the arrows: the map's own between shown screens (a flow shows only its own, with its step numbers), and each
    // order's from the real screen to its sketch
    const flow = map.journeys.find((j) => j.id === f.flow);
    let arrows = map.arrows.filter((x) => pos[x.from] && pos[x.to]);
    if (flow) {
      const steps = flow.steps.filter((x) => x.next);
      arrows = steps.filter((x) => pos[x.screen] && pos[x.next]).map((x) => ({ from: x.screen, to: x.next, label: `${x.n} · ${x.element}`, kind: "brain" }));
    }
    for (const o of drawn) arrows.push(...sketchArrows(o, pos, t("changesIt")));
    const curve = (x) => {
      const p = pos[x.from];
      const q = pos[x.to];
      const [ax, ay, bx, by] = [X(p.x) + FW / 2, p.y + FH / 2, X(q.x) + FW / 2, q.y + FH / 2];
      const across = Math.abs(bx - ax) * FH > Math.abs(by - ay) * FW;
      const s = (across ? bx - ax : by - ay) >= 0 ? 1 : -1;
      const e = across ? [X(p.x) + (s > 0 ? FW : 0), ay, X(q.x) + (s > 0 ? 0 : FW), by] : [ax, p.y + (s > 0 ? FH : 0), bx, q.y + (s > 0 ? 0 : FH)];
      const c = across ? `C${e[0] + s * 60},${e[1]} ${e[2] - s * 60},${e[3]}` : `C${e[0]},${e[1] + s * 60} ${e[2]},${e[3] - s * 60}`;
      return { d: `M${e[0]},${e[1]} ${c} ${e[2]},${e[3]}`, mx: (e[0] + e[2]) / 2, my: (e[1] + e[3]) / 2 };
    };
    const marks = os.filter((o) => stageOf(tasks, o.n) !== "released");
    // on a real screen: only that an order touches it, each by its number, on one line. Its stage stands on its sketch
    const ROOM = desk ? 3 : 2;
    const marksOn = (sid) => {
      const on = marks.filter((o) => o.screensTouched.includes(sid));
      const shownOn = on.length > ROOM ? on.slice(0, ROOM - 1) : on;
      return `${shownOn.map((o) => `<button type="button" class="mark" data-sheet="${o.n}" title="${esc(`${orderTitle(o, tasks)} · ${stageOf(tasks, o.n) ? t(`stage_${stageOf(tasks, o.n)}`) : t("stageUnknown")}`)}">#${o.n}</button>`).join("")}${on.length > shownOn.length ? `<a class="mark" href="${esc(link(`/screens/${sid}`, { tab: "issues" }))}" title="${esc(on.map((o) => `#${o.n}`).join(" "))}">+${on.length - shownOn.length}</a>` : ""}`;
    };
    world.classList.toggle("desk", desk);
    world.style.width = `${W}px`;
    world.style.height = `${H}px`;
    world.innerHTML = `<svg class="edges" width="${W}" height="${H}" aria-hidden="true"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker></defs>
      ${arrows.map((x) => { const c = curve(x); return `<g class="arrow" data-from="${esc(x.from)}" data-to="${esc(x.to)}"><path class="hit" d="${c.d}"/><path class="edge ${x.kind}" d="${c.d}" marker-end="url(#ah)"/><text x="${c.mx}" y="${c.my}" text-anchor="middle">${esc(cut(x.label, 40))}</text></g>`; }).join("")}</svg>
      ${bands.map((b) => `<div class="lane ${b.role ? "" : "sk"}" style="left:${PAD}px;width:${W - PAD * 2}px;top:${b.y}px">${b.role ? `${dot(b.role)} <b>${esc(roleName(b.role))}</b> <span class="note">${esc(count(b.count, "screenOne", "screenMany"))}</span>` : `<b>${esc(t("newScreens"))}</b> <span class="note">${esc(t("notTied"))}</span>`}</div>`).join("")}
      ${Object.entries(pos)
        .map(([key, p]) => {
          const style = `left:${X(p.x)}px;top:${p.y}px;width:${FW}px`;
          if (p.o) {
            const pic = orderPic(p.o, p.sid, "after", desk ? 1280 : 390);
            // no picture of it yet, but the product itself can draw it: the sketch, in a frame
            const drawnLive = pic ? null : liveSketch(p.o, { v: Math.max(0, ...(p.o.live ?? []).map((x) => x.v)), screen: p.sid });
            const st = stageOf(tasks, p.o.n);
            return `<a class="frame sketch" data-id="${esc(key)}" href="${esc(link(`/orders/${p.o.n}`, { screen: p.sid }))}" title="${esc(orderTitle(p.o, tasks))}" style="${style}"><span class="bar" style="height:${BAR}px"><span class="badge sk">${esc(t("sketchOf", { n: p.o.n }))} · ${esc(st ? t(`stage_${st}`) : t("stageUnknown"))}</span></span><span class="pic" style="height:${IH}px">${pic ? `<img loading="lazy" src="${esc(pic)}" alt="">` : drawnLive ? `<iframe tabindex="-1" loading="lazy" src="${esc(drawnLive)}" title="${esc(t("liveFrame"))}" style="width:${SIZE[device][0]}px;height:${SIZE[device][1]}px;transform:scale(${FW / SIZE[device][0]})"></iframe>` : `<span class="noshot"><span><b>${esc(t("noPicture"))}</b><span>${esc(t("whySketch"))}</span></span></span>`}</span><span class="cap"><b dir="auto">${esc(p.title)}</b><span class="sub" dir="auto">${esc(cut(orderTitle(p.o, tasks), 60))}</span></span></a>`;
          }
          const pic = shot(map, p.s, f.role || p.s.roles[0], desk ? 1280 : 390);
          const marked = marks.some((o) => o.screensTouched.includes(p.s.id));
          return `<div class="frame ${p.s.id === map.start ? "start" : ""} ${marked ? "marked" : ""}" data-id="${esc(p.s.id)}" data-path="${esc(pathOf(p.s))}" style="${style}"><span class="bar" style="height:${BAR}px">${marksOn(p.s.id)}${otherLang(pic)}${dots(p.s)}</span><a class="pic" href="${esc(link(`/screens/${p.s.id}`, { role: f.role }))}" style="height:${IH}px">${pic ? `<img loading="lazy" src="${esc(pic.src)}" alt="">` : noShot(p.s)}</a><a class="cap" href="${esc(link(`/screens/${p.s.id}`, { role: f.role }))}"><b dir="auto">${esc(screenName(p.s))}</b>${pic?.stale ? `<span class="sub old" title="${esc(p.s.path)}">${esc(t("changedSince"))}</span>` : `<code>${esc(p.s.path)}</code>`}</a></div>`;
        })
        .join("")}`;
    const keepView = view && view.key === `${device}|${lang}|${location.search}` ? view : null;
    view = keepView ?? { key: `${device}|${lang}|${location.search}`, x: 0, y: 0, k: 1 };
    const sizeCanvas = () => {
      const top = canvas.getBoundingClientRect().top + scrollY;
      const tabs = matchMedia("(min-width: 900px)").matches ? 0 : ($("#tabs")?.offsetHeight ?? 0);
      canvas.style.height = `${Math.max(320, innerHeight - top - tabs)}px`;
    };
    const apply = () => (world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`);
    const fit = () => {
      const [cw, ch] = [canvas.clientWidth, canvas.clientHeight];
      view.k = Math.max(0.12, Math.min(1, cw / W, ch / H));
      view.x = (cw - W * view.k) / 2;
      view.y = Math.max(0, (ch - H * view.k) / 2);
      apply();
      live();
    };
    const opening = () => {
      view.k = Math.min(1.2, canvas.clientWidth / W);
      view.x = (canvas.clientWidth - W * view.k) / 2;
      view.y = 0;
      apply();
      live();
    };
    const zoom = (by, cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2) => {
      const k = Math.max(0.12, Math.min(2.5, view.k * by));
      view.x = cx - (cx - view.x) * (k / view.k);
      view.y = cy - (cy - view.y) * (k / view.k);
      view.k = k;
      apply();
    };
    // live frames: the 16 frames nearest the middle of the view run the product's own page, at a zoom of 0.22 or more
    let settle = 0;
    const live = () => {
      clearTimeout(settle);
      if (!liveOn) return;
      settle = setTimeout(() => {
        const [cx, cy] = [(canvas.clientWidth / 2 - view.x) / view.k, (canvas.clientHeight / 2 - view.y) / view.k];
        const near =
          view.k >= 0.22
            ? Object.entries(pos)
                .filter(([, p]) => p.s)
                .map(([id, p]) => [id, Math.hypot(X(p.x) + FW / 2 - cx, p.y + FH / 2 - cy)])
                .sort((x, y) => x[1] - y[1])
                .slice(0, 16)
                .map(([id]) => id)
            : [];
        for (const fr of $$(".frame[data-path]", world)) {
          const on = near.includes(fr.dataset.id);
          const box = $(".pic", fr);
          const had = $("iframe", box);
          if (on && !had) {
            const [rw, rh] = SIZE[device];
            box.insertAdjacentHTML("beforeend", `<iframe tabindex="-1" loading="lazy" src="${esc(fr.dataset.path)}" title="${esc(t("liveFrame"))}" style="width:${rw}px;height:${rh}px;transform:scale(${FW / rw})"></iframe>`);
            fr.classList.add("live");
          } else if (!on && had) {
            had.remove();
            fr.classList.remove("live");
          }
        }
      }, 250);
    };
    sizeCanvas();
    if (keepView) {
      apply();
      live();
    } else opening();
    addEventListener("resize", sizeCanvas, { once: true });
    canvas.onwheel = (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
      else {
        // never past the world's own ends, so the map is not lost in the empty
        const by = e.deltaMode ? 32 : 1;
        view.y = Math.min(40, Math.max(Math.min(0, canvas.clientHeight - H * view.k) - 40, view.y - e.deltaY * by));
        view.x -= e.shiftKey ? 0 : e.deltaX * by;
        apply();
      }
      live();
    };
    const pts = new Map();
    let moved = false;
    let pinch = 0;
    canvas.onpointerdown = (e) => {
      if (e.target.closest(".mark")) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      moved = false;
      if (pts.size === 2) {
        const [p, q] = [...pts.values()];
        pinch = Math.hypot(p[0] - q[0], p[1] - q[1]);
      }
    };
    canvas.onpointermove = (e) => {
      const last = pts.get(e.pointerId);
      if (!last) return;
      const now = [e.clientX, e.clientY];
      pts.set(e.pointerId, now);
      if (pts.size === 2) {
        const [p, q] = [...pts.values()];
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        const r = canvas.getBoundingClientRect();
        if (pinch) zoom(d / pinch, (p[0] + q[0]) / 2 - r.left, (p[1] + q[1]) / 2 - r.top);
        pinch = d;
        moved = true;
        return;
      }
      const [dx, dy] = [now[0] - last[0], now[1] - last[1]];
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (moved) {
        canvas.setPointerCapture?.(e.pointerId);
        view.x += dx;
        view.y += dy;
        apply();
      }
    };
    const up = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (moved) live();
    };
    canvas.onpointerup = up;
    canvas.onpointercancel = up;
    // hovering a frame lights its own arrows; on a phone a first tap does, a second opens
    const light = (id) => $$(".arrow", world).forEach((g) => {
      const on = id && (g.dataset.from === id || g.dataset.to === id || g.dataset.lit === "1");
      g.classList.toggle("hi", Boolean(on));
      g.classList.toggle("off", Boolean(id) && !on);
    });
    let tapped = "";
    canvas.addEventListener(
      "click",
      (e) => {
        if (moved) {
          e.preventDefault();
          e.stopPropagation();
          moved = false;
          return;
        }
        const g = e.target.closest(".arrow");
        if (g) {
          $$(".arrow", world).forEach((x) => (x.dataset.lit = x === g && x.dataset.lit !== "1" ? "1" : ""));
          light(g.dataset.lit ? g.dataset.from : "");
          $$(".frame", world).forEach((fr) => fr.classList.toggle("lit", Boolean(g.dataset.lit) && (fr.dataset.id === g.dataset.from || fr.dataset.id === g.dataset.to)));
          return;
        }
        const fr = e.target.closest(".frame[data-path]");
        if (fr && matchMedia("(hover: none)").matches && tapped !== fr.dataset.id && !e.target.closest(".mark")) {
          e.preventDefault();
          tapped = fr.dataset.id;
          light(fr.dataset.id);
        }
      },
      true,
    );
    $$(".frame", world).forEach((fr) => {
      fr.onmouseenter = () => light(fr.dataset.id);
      fr.onmouseleave = () => light("");
    });
    wire(el, "z", (z) => (z === "fit" ? fit() : (zoom(z === "in" ? 1.12 : 1 / 1.12), live())));
    canvas.onkeydown = (e) => {
      if (e.key === "f" || e.key === "F") fit();
      else if (e.key === "+" || e.key === "=") zoom(1.12);
      else if (e.key === "-") zoom(1 / 1.12);
      else return;
      e.preventDefault();
      live();
    };
    // the «new sketch» sheet (4.7)
    const sheet = $("#sheet", el);
    const close = () => {
      sheet.hidden = true;
      sheet.innerHTML = "";
    };
    wire(world, "sheet", (n) => {
      const o = os.find((x) => String(x.n) === n);
      const pic = orderPic(o, null, "after");
      sheet.innerHTML = `<div class="sheet-in"><div class="sheet-head"><b>#${o.n}</b> ${auto(orderTitle(o, tasks))} <button type="button" class="btn" data-close aria-label="${esc(t("close"))}">✕</button></div>
        ${pic ? `<img class="pic ${device}" src="${esc(pic)}" alt="">` : ""}
        ${o.words ? markdown(o.words, `brain/orders/${o.n}/sketch.md`) : ""}
        ${twoButtons(o.n)}<p>${a(link(`/orders/${o.n}`), esc(t("fullSketch")))}</p></div>`;
      sheet.hidden = false;
      wireTwo(sheet);
      $("[data-close]", sheet).onclick = close;
      $("[data-close]", sheet).focus();
    });
    sheet.onclick = (e) => e.target === sheet && close();
    onEscape = () => !sheet.hidden && (close(), true);
  }
  let onEscape = () => false;
  addEventListener("keydown", (e) => e.key === "Escape" && onEscape());

  // 3.2 the screens grid
  pages.screens = async ({ parts, q }) => {
    const [map, orders, iss] = await Promise.all([load("map"), load("orders"), issues()]);
    if (!map) return noMap();
    if (parts[1]) return screenPage(map, orders?.orders ?? [], iss?.tasks ?? null, parts[1], q);
    const tasks = iss?.tasks ?? null;
    const os = (orders?.orders ?? []).filter((o) => o.screensTouched.length);
    const f = filtersOf(q);
    const shown = shownScreens(map, os, tasks, f);
    const mods = [...new Set(shown.map((s) => s.module))].sort((x, y) => (shown.find((s) => s.module === y)?.id === map.start) - (shown.find((s) => s.module === x)?.id === map.start) || x.localeCompare(y));
    const marks = waiting(os, tasks);
    return {
      title: t("screens"),
      back: link("/map"),
      body: `${filterBar(map, os, tasks, f, true)}<p class="note">${esc(count(shown.length, "screenOne", "screenMany"))}</p>
        ${mods.map((m) => `${h2(auto(moduleName(map, m)))}<p class="note" dir="auto">${esc(map.modules[m]?.line ?? "")}</p><div class="grid ${device}">${shown.filter((s) => s.module === m).sort((x, y) => (y.id === map.start) - (x.id === map.start) || x.id.localeCompare(y.id)).map((s) => thumb(map, s, f.role || s.roles[0], marks.some((o) => o.screensTouched.includes(s.id)) ? "marked" : "")).join("")}</div>`).join("") || empty("noScreenMatches")}`,
      after: wireFilters,
    };
  };

  // 5 a screen
  async function screenPage(map, os, tasks, id, q) {
    const s = map.screens.find((x) => x.id === id);
    if (!s) return notFound();
    const [vers, apis, version] = await Promise.all([load("versions"), load("api"), load("version")]);
    const role = s.roles.includes(q.get("role")) ? q.get("role") : s.roles[0];
    const tab = q.get("tab") ?? "details";
    const layer = q.get("layer") ?? "test";
    const look = q.get("look") ?? "picture";
    const v = vers?.[s.id] ?? [];
    const proposed = os.filter((o) => o.screensTouched.includes(s.id));
    const outs = map.arrows.filter((x) => x.from === s.id).map((x) => map.screens.find((y) => y.id === x.to)).filter(Boolean);
    const ins = map.arrows.filter((x) => x.to === s.id).map((x) => map.screens.find((y) => y.id === x.from)).filter(Boolean);
    const feats = Object.entries(map.features).filter(([, x]) => x.screens.includes(s.id));
    const steps = map.journeys.flatMap((j) => j.steps.filter((x) => x.screen === s.id).map((x) => ({ j, x })));
    const decs = map.decisions.filter((d) => d.touches.files.includes(s.file));
    const comps = map.components.list.filter((c) => c.files.includes(s.file));
    const touching = (tasks ?? []).filter((x) => proposed.some((o) => o.n === x.n));
    const p = shot(map, s, role);
    const statePics = map.shots.filter((x) => x.screen === s.id && x.state && x.role === role && x.width === width() && x.lang === (p?.lang ?? lang));
    const strip = (list, arrowOf) => (list.length ? `<div class="strip">${list.map((x) => thumb(map, x, role, "", arrowOf(x)?.known)).join("")}</div>` : "");
    const tabs = {
      details: `<dl class="facts"><dt>${sign("from-code")} ${esc(t("path"))}</dt><dd>${mono(s.path)}${s.query.length ? ` <span class="note">?${esc(s.query.join(" · "))}</span>` : ""}</dd>
          <dt>${sign("from-code")} ${esc(t("whoOpens"))}</dt><dd>${s.roles.map((r) => `<span class="pill">${dot(r)} ${esc(roleName(r))}</span>`).join(" ")}</dd>
          <dt>${sign("from-code")} ${esc(t("module"))}</dt><dd>${a(link(`/structure/${s.module}`), auto(moduleName(map, s.module)))}</dd>
          <dt>${sign("from-code")} ${esc(t("file"))}</dt><dd>${fileLink(s.file)}</dd>
          <dt>${sign("by-a-person")} ${esc(t("states"))}</dt><dd>${s.states.map((x) => `<span class="pill" title="${esc(x.id)}">${auto(named(x))}</span>`).join(" ") || "—"}</dd></dl>
          <div class="actions">${a(pathOf(s), esc(t("openOnTest")), "btn")}</div>
          ${h2(esc(t("leadsTo")), outs.length)}${strip(outs, (x) => map.arrows.find((y) => y.from === s.id && y.to === x.id)) || empty("leadsNowhere")}
          ${h2(esc(t("reachedFrom")), ins.length)}${strip(ins, (x) => map.arrows.find((y) => y.to === s.id && y.from === x.id)) || empty("reachedFromNone")}
          ${comps.length ? `${h2(esc(t("componentsOn")), comps.length)}<div class="chips">${comps.map((c) => a(link(`/designsystem/${c.part ?? c.name}`), mono(c.name), "chip")).join("")}</div>` : ""}`,
      actions: feats.length ? `<div class="list">${feats.map(([k, x]) => row(link("/api", { feature: k }), `<span class="pill ${x.kind === "read" ? "rd" : "wr"}">${esc(t(`kind_${x.kind}`))}</span> ${mono(k)}`)).join("")}</div>` : empty("noActions"),
      data: empty("noTables"),
      decisions: decs.length ? `<div class="list">${decs.map((d) => row(link(`/decisions/${d.id}`), `${mono(d.id)} ${auto(d.title)}`)).join("")}</div>` : empty("noDecisionCites"),
      journeys: steps.length ? `<div class="list">${steps.map(({ j, x }) => row(link(`/journeys/${j.id}`), `${journeyName(j)} · ${esc(t("stepN", { n: x.n }))} · ${auto(x.element)}`)).join("")}</div>` : empty("noJourney"),
      versions: `<ul class="layers"><li>${esc(t("layerLiveLine"))}</li><li>${esc(t("layerTestLine"))}</li><li>${esc(t("layerProposedLine"))}</li><li>${esc(t("layerArchiveLine"))}</li></ul>
          ${v.length ? `<ul class="layers">${v.map((x) => `<li><span class="d">${esc(x.date)} ${SITE.repo ? ext(gh(`commit/${x.sha}`), esc(x.sha.slice(0, 7))) : esc(x.sha.slice(0, 7))}${x.issue ? ` · #${x.issue}` : ""}</span><span dir="auto">${esc(x.subject)}</span></li>`).join("")}</ul>` : empty("noHistory")}`,
      issues: touching.length || proposed.length ? `<div class="list">${proposed.map((o) => row(link(`/orders/${o.n}`), `${mono(`#${o.n}`)} ${auto(orderTitle(o, tasks))}`, stageOf(tasks, o.n) ? label(stageOf(tasks, o.n)) : "")).join("")}</div>` : empty("noOrderTouches"),
    };
    const counts = { actions: feats.length, data: 0, decisions: decs.length, journeys: steps.length, versions: v.length + proposed.length, issues: proposed.length };
    const layers = [
      ["live", t("layerLive", { tag: version?.release ?? t("noRelease") })],
      ["test", t("layerTest", { sha: (version?.sha ?? "").slice(0, 7) })],
      ...proposed.map((o) => [`p${o.n}`, t("layerProposed", { n: o.n })]),
      ...v.map((x) => [`a${x.sha.slice(0, 7)}`, t("layerArchive", { date: x.date, n: x.issue ?? x.sha.slice(0, 7) })]),
    ];
    let stage = "";
    if (layer.startsWith("p")) {
      const o = proposed.find((x) => `p${x.n}` === layer);
      const before = o && orderPic(o, s.id, "before");
      const after = o && orderPic(o, s.id, "after");
      stage = o ? `<p class="note">${a(link(`/orders/${o.n}`), `#${o.n} ${auto(orderTitle(o, tasks))}`)}</p><div class="pair">${before ? `<figure><figcaption>${esc(t("before"))}</figcaption><img class="pic ${device}" src="${esc(before)}" alt=""></figure>` : ""}${after ? `<figure><figcaption>${esc(t("after"))}</figcaption><img class="pic ${device}" src="${esc(after)}" alt=""></figure>` : ""}</div>` : "";
    } else if (layer.startsWith("a")) {
      const x = v.find((y) => `a${y.sha.slice(0, 7)}` === layer);
      stage = x ? `<div class="panel"><p dir="auto">${esc(x.subject)}</p><p class="note">${esc(x.date)} · ${SITE.repo ? ext(gh(`commit/${x.sha}`), esc(t("theCommit"))) : mono(x.sha)}</p><p class="note">${esc(t("noArchivePicture"))}</p></div>` : "";
    } else if (layer === "live") {
      stage = version?.release ? (p ? `<img class="pic ${device}" src="${esc(p.src)}" alt=""><p class="note">${esc(takenLine(p))}</p>` : noShot(s, "big")) : empty("noReleaseYet");
    } else {
      stage = `${seg("look", [["picture", esc(t("picture"))], ["live", esc(t("live"))]], look)}${s.roles.length > 1 ? seg("role", s.roles.map((r) => [r, `${dot(r)} ${esc(roleName(r))}`]), role) : ""}
        ${look === "live" ? `${frame(pathOf(s))}<p class="note">${esc(t("liveAsYou"))}</p>` : p ? `<div class="shotwrap ${device}"><img src="${esc(p.src)}" alt="${esc(screenName(s))}"></div><p class="note">${otherLang(p)} ${sign("seen")} ${esc(takenLine(p))}${p.stale ? ` · <span class="old">${esc(t("changedSince"))}</span>` : ""}</p>${statePics.map((x) => `<figure><figcaption dir="auto">${esc(named(s.states.find((y) => y.id === x.state)) || wordsOf(x.state))}</figcaption><img class="pic ${device}" loading="lazy" src="${esc(`${BASE}/files/shots/${x.file.split("/").pop()}`)}" alt=""></figure>`).join("")}${p.own ? "" : `<p class="note">${esc(t("notOwnPicture", { role: roleName(role) }))}</p>`}` : noShot(s, "big")}`;
    }
    return {
      title: screenName(s),
      back: link("/screens"),
      wide: true,
      body: `<div class="cols">
        <div class="startcol"><div class="vers" role="group" aria-label="${esc(t("versions"))}">${layers.map(([k, text]) => `<button type="button" class="chip ${k.startsWith("p") ? "sk" : ""} ${k === layer ? "on" : ""}" data-layer="${esc(k)}" aria-pressed="${k === layer}">${esc(text)}</button>`).join("")}</div>${stage}</div>
        <div class="endcol"><span class="eyebrow" dir="auto">${esc(moduleName(map, s.module))}</span><h2 class="title">${mono(s.id)} ${s.id === map.start ? `<span class="pill start">${esc(t("start"))}</span>` : ""}</h2>
          ${seg("tab", Object.keys(tabs).map((k) => [k, `${esc(t(`tab_${k}`))}${k === "details" ? "" : ` <span class="num">${counts[k]}</span>`}`]), tab, t("tabs"))}<div class="tabbody">${tabs[tab] ?? tabs.details}</div>${signsLegend()}</div></div>`,
      after: (el) => {
        wire(el, "tab", (x) => choose({ tab: x }));
        wire(el, "layer", (x) => choose({ layer: x }));
        wire(el, "look", (x) => choose({ look: x }));
        wire(el, "role", (x) => choose({ role: x }));
      },
    };
  }

  // 3.4 and 6: the orders, and one order (its sketch's viewer is the next change; here, its words and pictures)
  pages.orders = async ({ parts, q }) => {
    const [orders, iss, map] = await Promise.all([load("orders"), issues(), load("map")]);
    const tasks = iss?.tasks ?? null;
    const os = (orders?.orders ?? []).slice().sort((x, y) => y.n - x.n);
    if (!parts[1]) {
      return {
        title: t("pageOrders"),
        wide: true,
        body: os.length
          ? `<div class="list">${os.map((o) => { const pic = orderPic(o, null, "after"); return `<a class="row" href="${esc(link(`/orders/${o.n}`))}"><span class="grow"><span class="line">${mono(`#${o.n}`)} ${auto(orderTitle(o, tasks))} ${stageOf(tasks, o.n) ? label(stageOf(tasks, o.n)) : ""}</span><span class="sub">${esc(o.kind ?? "")} · ${esc(count(o.version, "versionOne", "versionMany"))} · ${o.screensTouched.map(mono).join(" ")}</span></span>${pic ? `<img class="pic tiny" src="${esc(pic)}" alt="">` : ""}${CHEV}</a>`; }).join("")}</div>`
          : empty("noOrders"),
      };
    }
    const o = os.find((x) => String(x.n) === parts[1]);
    if (!o) return notFound();
    const stage = stageOf(tasks, o.n);
    const sk = o.sketch?.screens ?? [];
    const ids = [...new Set([...sk.map((x) => x.id ?? x.screen).filter(Boolean), ...o.pictures.map((p) => p.screen)])];
    const pick = (k, list, fallback) => (list.map(String).includes(q.get(k)) ? q.get(k) : fallback);
    const pictured = ids.filter((id) => o.pictures.some((p) => p.screen === id));
    const screen = pick("screen", ids, pictured[0] ?? ids[0] ?? "");
    const v = Number(pick("v", o.versions.map((x) => x.v), 1));
    const dev = q.get("device") === "phone" || q.get("device") === "desktop" ? q.get("device") : device;
    const w = dev === "desktop" ? 1280 : 390;
    const pics = o.pictures.filter((p) => p.screen === screen && p.v === v);
    const ownLive = (o.live ?? []).find((y) => y.v === v) ?? null;
    const states = [...new Set([...pics.map((p) => p.state), ...(ownLive?.states ?? [])])];
    const state = pick("state", states, [...states].sort((x, y) => stateRank(x) - stateRank(y))[0] ?? "");
    const langs = [...new Set([...pics.map((p) => p.lang), ...(ownLive ? SITE.languages : [])])].sort((x, y) => SITE.languages.indexOf(x) - SITE.languages.indexOf(y));
    const plang = pick("in", langs, langs.includes(lang) ? lang : (langs[0] ?? lang));
    const view = pick("view", ["before", "after", "side"], "after");
    const x = sk.find((y) => (y.id ?? y.screen) === screen) ?? null;
    // the marks are listed above the picture, so the change is seen without scrolling (a person's look at an order)
    const marks = (x?.changes?.length ? x.changes : sk.find((y) => y.replaces === screen)?.changes) ?? [];
    // the marks beside the picture on a desktop, folded into one line above it on a phone: the picture starts right under
    // the choices either way (a person's look at an order with five marks: the picture started at the bottom of the window)
    const markList = `<ol class="steps">${marks.map((c, i) => `<li><span class="n">${c.n ?? i + 1}</span><span><b dir="auto">${esc(screenTitle(c.where, ""))}</b><span class="sub" dir="auto">${esc(screenTitle(c.what, ""))}</span></span></li>`).join("")}</ol>`;
    const page = o.pages.find((f) => x?.file && f.endsWith(`/${v > 1 ? `v${v}/` : ""}${x.file}`)) ?? null;
    const drawn = liveSketch(o, { v, screen, state, l: plang });
    const look = drawn && q.get("look") === "live" ? "live" : "picture";
    const figure = (vw) => {
      const src = orderPic(o, screen, vw, w, v, state, plang);
      const word = esc(t(vw === "before" ? "before" : "after"));
      // drawn by the product's own components: when it is asked for, and wherever no picture of this state was taken
      if (vw === "after" && drawn && (look === "live" || !o.pictures.some((p) => p.view === "after" && p.v === v && p.screen === screen && p.state === state && p.width === w))) return `<figure><figcaption>${word} · ${w} · ${esc(plang)} · ${esc(t("ownComponents"))}</figcaption>${frame(drawn, dev, "saved")}</figure>`;
      if (src) return `<figure><figcaption>${word} · ${w} · ${esc(plang)}</figcaption><img class="pic ${dev}" src="${esc(src)}" alt=""></figure>`;
      if (vw === "after" && page) return `<figure><figcaption>${word} · ${esc(t("theSavedPage"))}</figcaption>${frame(`${BASE}/files/${page.replace(/^brain\//, "")}`, dev, "saved")}</figure>`;
      return `<figure><figcaption>${word}</figcaption><div class="noshot big">${esc(t("noPictureHere"))}</div></figure>`;
    };
    const group = (k, word, items, on) => (items.length > 1 ? `<div class="grp"><span class="note">${esc(t(word))}</span>${seg(k, items, on, t(word))}</div>` : "");
    const real = x?.replaces && map?.screens.find((s) => s.id === x.replaces);
    const checks = o.checks ?? [];
    const had = (state) => checks.filter((c) => c.state === state).length;
    // what its build says of each check: counted in words once there is a build to say it
    const checkLine = checks.length ? [count(checks.length, "checkOne", "checkMany"), ...(checks.some((c) => c.state) || ["on-test", "released"].includes(stage) ? [t("nTested", { n: had("tested") }), had("not-testable") ? t("nNotTestable", { n: had("not-testable") }) : "", had(null) ? t("nNoState", { n: had(null) }) : ""] : [])].filter(Boolean).join(" · ") : "";
    return {
      title: `#${o.n}`,
      back: link("/orders"),
      wide: true,
      body: `<section class="hero"><span class="eyebrow">${sign("sketch")} ${mono(`#${o.n}`)} ${stage ? label(stage) : ""} · ${esc(o.kind ?? "")} · ${esc(t("roundN", { n: o.round }))}${o.base ? ` · ${esc(t("drawnOn"))} ${mono(o.base.slice(0, 7))}` : ""} · ${esc(count(o.version, "versionOne", "versionMany"))}</span><h2 dir="auto">${esc(orderTitle(o, tasks))}</h2>
          <div class="actions">${SITE.repo ? ext(gh(`issues/${o.n}`), esc(t("onGitHub")), "btn") : ""}${a(link("/map", { order: o.n }), esc(t("onTheMap")), "btn")}</div>
          ${(o.pulls ?? []).length ? `<p class="note">${esc(t("pullRequests"))}: ${o.pulls.map((p) => { const text = `<bdi>#${p.n}</bdi>${p.kind ? ` ${esc(t(`pull_${p.kind}`))}` : ""}`; return SITE.repo ? ext(gh(`pull/${p.n}`), text) : text; }).join(" · ")}</p>` : ""}${checkLine ? `<p class="note">${a(link("/checks", { order: o.n }), esc(checkLine))}</p>` : ""}</section>
        ${movedLines(o, stage)}
        ${stage === "ready" ? twoButtons(o.n, o.version > 1 ? v : null) : `<p class="note">${esc(stage ? t("waitsFor", { stage: t(`stage_${stage}`) }) : tasks ? t("stageOnIssue") : t("sayAcceptInChat", { n: o.n }))}</p>`}
        <div class="ctrls">
          ${group("screen", "gScreen", ids.map((id) => [id, auto(screenTitle(sk.find((y) => (y.id ?? y.screen) === id)?.title, id))]), screen)}
          ${group("view", "gView", [["before", esc(t("before"))], ["after", esc(t("after"))], ["side", esc(t("side"))]], view)}
          ${group("state", "gState", states.map((s) => [s, esc(s)]), state)}
          ${drawn && pics.length && view !== "before" ? group("look", "gLook", [["picture", esc(t("picture"))], ["live", esc(t("live"))]], look) : ""}
          ${group("device", "gDevice", [["desktop", esc(t("desktop1280"))], ["phone", esc(t("phone390"))]], dev)}
          ${group("in", "gLanguage", langs.map((l) => [l, esc(t(`lang_${l}`))]), plang)}
          ${group("v", "gVersion", o.versions.map((x2) => [x2.v, `v${x2.v}${x2.line ? ` · ${auto(x2.line)}` : ""}`]), v)}
        </div>
        <div class="withmarks ${marks.length ? "" : "none"}">
          ${marks.length ? `<section class="marks wide">${h2(esc(t("changes")), marks.length)}${markList}</section><details class="marks narrow"><summary><b>${esc(t("changes"))} ${marks.length}</b> · <span class="n1">${marks[0].n ?? 1}</span> <span dir="auto">${esc(screenTitle(marks[0].where, ""))}</span></summary>${markList}</details>` : ""}
          <div class="pair ${view === "side" ? "" : "one"}">${view === "side" ? figure("before") + figure("after") : figure(view)}</div>
        </div>
        <p class="note">${real ? `${esc(t("replaces"))} ${a(link(`/screens/${real.id}`), auto(screenName(real)))}` : x ? esc(t("aNewScreen")) : ""}</p>
        ${o.words ? markdown(o.words, `brain/orders/${o.n}/sketch.md`) : ""}`,
      after: (el) => {
        wireTwo(el, () => (o.version > 1 ? v : null));
        for (const k of ["screen", "view", "state", "look", "device", "in", "v"]) wire(el, k, (val) => choose({ [k]: val }));
      },
    };
  };

  /** The list's groups. In the clerk's order (its classes, each task at its place) where the endpoint has one; by the
   *  stage alone, in no order, where it has none. */
  const issueGroups = (list, ordered) => {
    if (!ordered)
      return [
        ["needsPerson", list.filter((x) => x.stage === "needs-human" || x.stage === "ready")],
        ["beingBuilt", list.filter((x) => x.stage === "accepted")],
        ["officeTurn", list.filter((x) => x.stage === "not-ready" || x.stage === "proposed")],
        ["noPlace", list.filter((x) => !x.stage || x.stage === "on-test")],
      ];
    const of = (...classes) => list.filter((x) => classes.includes(x.class)).sort((x, y) => (x.place ?? Infinity) - (y.place ?? Infinity) || x.n - y.n);
    const known = ["waiting-person", "doable", "queued", "building", "office"];
    return [
      ["needsPerson", of("waiting-person")],
      ["doNow", of("doable")],
      ["waitingTurn", of("queued")],
      ["beingBuilt", of("building")],
      ["officeTurn", of("office")],
      ["noPlace", list.filter((x) => !known.includes(x.class))],
    ];
  };

  const STAGE_ORDER = ["proposed", ...STAGES];
  // 7 the issues: the list view, read through the read-only endpoint
  pages.issues = async ({ q }) => {
    const [iss, orders] = await Promise.all([issues(), load("orders")]);
    if (!iss)
      return {
        title: t("tabIssues"),
        body: `<p class="note">${esc(t("noEndpoint"))}</p><div class="list">${STAGES.map((st) => (SITE.repo ? `<a class="row" href="${esc(gh(`issues?q=${encodeURIComponent(`is:issue is:open label:office label:${st}`)}`))}" target="_blank" rel="noopener"><span class="grow">${label(st)}</span>${CHEV}</a>` : "")).join("")}</div>`,
      };
    const f = { view: q.get("view") ?? "", milestone: q.get("milestone") ?? "", stage: q.get("stage") ?? "", prio: q.get("prio") ?? "", who: q.get("who") ?? "", q: q.get("q") ?? "" };
    const os = orders?.orders ?? [];
    const words = f.q.trim().toLowerCase().replace(/^#/, "");
    const list = iss.tasks.filter((x) => x.open && (!f.stage || x.stage === f.stage) && (!f.prio || String(x.prio) === f.prio) && (!f.who || x.assignees.includes(f.who)) && (!f.milestone || x.milestone === f.milestone) && (!words || `${x.n} ${x.title}`.toLowerCase().includes(words)));
    const inOrder = iss.ordered === true && f.view === "order";
    const groups = inOrder ? [["inOrder", list.slice().sort((x, y) => (x.place ?? Infinity) - (y.place ?? Infinity) || x.n - y.n)]] : issueGroups(list, iss.ordered === true);
    const stones = [...new Set(iss.tasks.filter((x) => x.open).map((x) => x.milestone).filter(Boolean))].sort();
    // an order's number as a link to its row here; another repository's, as it is
    const nums = (list2) => list2.map((b) => (typeof b === "number" ? a(link("/issues", { q: b }), `<bdi>#${b}</bdi>`) : `<bdi>${esc(b)}</bdi>`)).join(", ");
    const before = (n) => iss.tasks.filter((x) => x.open && [x.blockedBy ?? []].flat().includes(n)).map((x) => x.n);
    const span = (m) => (m >= 1440 ? count(Math.floor(m / 1440), "dayOne", "dayMany") : t("hours", { n: Math.max(1, Math.round(m / 60)) }));
    const spentText = (spent) => STAGE_ORDER.filter((s) => (spent?.[s] ?? 0) >= 30).map((s) => `${t(`stage_${s}`)} ${span(spent[s])}`).join(" · ");
    const people = [...new Set(iss.tasks.flatMap((x) => x.assignees))];
    const taskRow = (x) => {
      const o = os.find((y) => y.n === x.n);
      const pic = o && orderPic(o, null, "after");
      return `<div class="row still"><span class="grow"><span class="line">${mono(`#${x.n}`)} ${auto(x.title)} ${x.stage ? label(x.stage) : `<span class="pill">–</span>`} ${x.prio ? prio(x.prio) : ""}</span><span class="sub">${x.place ? `${esc(t("place", { n: x.place }))} · ` : ""}${x.assignees.map(esc).join(", ") || esc(t("nobody"))}${x.deadline ? ` · ${esc(t("due", { date: x.deadline }))}` : ""}${x.minutes ? ` · ${esc(t("minutes", { n: x.minutes }))}` : ""}${[x.blockedBy ?? []].flat().length ? ` · ${esc(t("blockedBy", { n: "" }))}${nums([x.blockedBy].flat())}` : ""}${before(x.n).length ? ` · ${esc(t("beforeThese", { n: "" }))}${nums(before(x.n))}` : ""}${x.why ? ` · ${auto(x.why)}` : ""}${x.milestone ? ` · ${auto(x.milestone)}` : ""}${(x.areas ?? []).map((k) => ` · ${auto(k)}`).join("")}${spentText(x.spent) ? ` · ${esc(t("spent", { what: spentText(x.spent) }))}` : ""} · ${[o ? a(link(`/orders/${x.n}`), esc(t("brainLink"))) : "", ext(x.url, esc(t("onGitHub")))].filter(Boolean).join(" · ")}</span></span>${pic ? `<img class="pic tiny" src="${esc(pic)}" alt="">` : ""}</div>`;
    };
    return {
      title: t("tabIssues"),
      wide: true,
      body: `<input class="search" type="search" data-search value="${esc(f.q)}" placeholder="${esc(t("searchIssues"))}" aria-label="${esc(t("searchIssues"))}">
        <div class="chips scroll">${chip("stage", "", esc(t("allStages")), f.stage)}${["proposed", ...STAGES].map((s) => chip("stage", s, esc(t(`stage_${s}`)), f.stage)).join("")}</div>
        <div class="chips scroll">${chip("prio", "", esc(t("anyPrio")), f.prio)}${[1, 2, 3, 4].map((n) => chip("prio", n, `P${n}`, f.prio)).join("")}${people.length ? `<span class="sep"></span>${chip("who", "", esc(t("everyone")), f.who)}${people.map((p) => chip("who", p, esc(p), f.who)).join("")}` : ""}</div>
        ${stones.length ? `<div class="chips scroll">${chip("milestone", "", esc(t("anyMilestone")), f.milestone)}${stones.map((m) => chip("milestone", m, auto(m), f.milestone)).join("")}</div>` : ""}
        ${iss.ordered === true ? seg("view", [["", esc(t("inGroups"))], ["order", esc(t("inOrder"))]], f.view, t("gView")) : ""}
        <p class="note">${esc(t("readFrom", { source: iss.source ?? "" }))}${iss.ordered === true ? "" : ` · ${esc(t("notOrdered"))}`}</p>
        ${groups.map(([k, xs]) => `${h2(esc(t(k)), xs.length)}${xs.length ? `<div class="list">${xs.map(taskRow).join("")}</div>` : empty("groupEmpty")}`).join("")}`,
      after: (el) => {
        for (const k of ["stage", "prio", "who", "milestone", "view"]) wire(el, k, (v) => choose({ [k]: v }));
        const s = $("[data-search]", el);
        s.oninput = () => {
          const at = s.selectionStart;
          choose({ q: s.value });
          const again = $("[data-search]");
          again.focus();
          again.setSelectionRange(at, at);
        };
      },
    };
  };

  // 3.5 the design system: tokens read live from the product's root style, each part drawn by the product's own code
  const LIVE = `${BASE}/designsystem/live`;
  /** Whether the product serves that route: not where it answers an error, and not where the Brain's own page answers
   *  for it (a product whose catch-all route is older). */
  const liveThere = () => {
    if (!cache.has("@live"))
      cache.set(
        "@live",
        fetch(`${LIVE}?part=none`)
          .then(async (r) => r.ok && !(await r.text()).includes("/brain/ui/brain.js"))
          .catch(() => false),
      );
    return cache.get("@live");
  };
  pages.designsystem = async ({ parts, q }) => {
    const [map, design, there] = await Promise.all([load("map"), load("design"), liveThere()]);
    if (!map) return noMap();
    const k = map.components;
    const dirOf = q.get("dir") ?? (isRtl() ? "rtl" : "ltr");
    const flang = q.get("in") ?? lang;
    const src = (part, w) => `${LIVE}?${new URLSearchParams({ part, lang: flang, dir: dirOf, width: String(w) })}`;
    const switcher = `<div class="bar2">${seg("in", SITE.languages.map((l) => [l, esc(t(`lang_${l}`))]), flang, t("language"))}${seg("dir", [["rtl", "rtl"], ["ltr", "ltr"]], dirOf, t("direction"))}</div>`;
    const noLive = `<p class="note">${esc(t("noLiveRoute"))}</p>`;
    if (parts[1]) {
      const part = k.parts.find((x) => x.part === parts[1]) ?? (k.list.find((c) => c.name === parts[1]) ? { part: parts[1], covers: [parts[1]], journey: "" } : null);
      if (!part) return notFound();
      const cs = part.covers.map((n) => k.list.find((c) => c.name === n)).filter(Boolean);
      const on = (c) => map.screens.filter((s) => c.files.includes(s.file));
      return {
        title: part.part,
        back: link("/designsystem"),
        wide: true,
        body: `${there ? switcher : noLive}<p class="note" dir="auto">${esc(part.journey ?? "")}</p><div class="pair">${(there ? [390, 1280] : []).map((w) => `<figure><figcaption>${w}</figcaption>${frame(src(part.part, w), w === 390 ? "phone" : "desktop", "kitframe")}</figure>`).join("")}</div>
          ${cs.map((c) => `<section class="hero"><h3>${mono(c.name)} <span class="pill">${esc(t(c.native ? "nativeOwn" : "sameCode"))}</span></h3><dl class="facts"><dt>${esc(t("file"))}</dt><dd>${fileLink(c.file)}</dd><dt>${esc(t("usedBy"))}</dt><dd>${c.files.map((f) => fileLink(f, mono(f.split("/").pop()))).join(" · ") || "—"}</dd></dl>${on(c).length ? `${h2(esc(t("onScreens")), on(c).length)}<div class="strip">${on(c).map((s) => thumb(map, s, s.roles[0])).join("")}</div>` : ""}</section>`).join("")}`,
        after: (el) => {
          wire(el, "in", (x) => choose({ in: x }));
          wire(el, "dir", (x) => choose({ dir: x }));
        },
      };
    }
    const words = (q.get("q") ?? "").toLowerCase();
    const tiles = k.parts.filter((p) => !words || `${p.part} ${p.covers.join(" ")} ${p.journey}`.toLowerCase().includes(words));
    const alone = k.list.filter((c) => !c.part && (!words || c.name.toLowerCase().includes(words)));
    return {
      title: t("tabDesign"),
      wide: true,
      body: `${notRead(k)}<p class="note">${esc(t("kitCount", { n: k.list.length, index: k.index ?? "—", m: k.list.filter((c) => c.native).length }))}</p>
        <input class="search" type="search" data-search value="${esc(q.get("q") ?? "")}" placeholder="${esc(t("searchKit"))}" aria-label="${esc(t("searchKit"))}">
        ${h2(esc(t("tokens")))}<div id="tokens" class="tokens">${there ? `<p class="note">${esc(t("loading"))}</p>` : noLive}</div>
        ${h2(esc(t("parts")), tiles.length)}${there ? switcher : ""}<div class="kgrid">${tiles.map((p) => `<a class="ktile" href="${esc(link(`/designsystem/${p.part}`))}">${there ? `<span class="kbox"><iframe tabindex="-1" loading="lazy" src="${esc(src(p.part, 390))}" title="${esc(p.part)}"></iframe></span>` : ""}<span class="cap"><b>${esc(p.covers.join(" · "))}</b><span class="note" dir="auto">${esc(p.journey)}</span></span></a>`).join("") || empty("noComponent")}</div>
        ${alone.length ? `${h2(esc(t("usedInside")), alone.length)}<div class="list">${alone.map((c) => row(link(`/designsystem/${c.name}`), mono(c.name))).join("")}</div>` : ""}
        ${h2(esc(t("designRules")))}<ul class="md-list"><li>${esc(t("rule390"))}</li><li>${esc(t("ruleKit"))}</li><li>${esc(t("ruleStates"))}</li><li>${esc(t("ruleMemory"))}</li></ul>${design?.text ? markdown(design.text, "brain/design.md") : ""}`,
      after: (el) => {
        wire(el, "in", (x) => choose({ in: x }));
        wire(el, "dir", (x) => choose({ dir: x }));
        const s = $("[data-search]", el);
        s.oninput = () => {
          const at = s.selectionStart;
          choose({ q: s.value });
          const again = $("[data-search]");
          again.focus();
          again.setSelectionRange(at, at);
        };
        // each tile: the part at phone width, scaled to fit its 150 px box
        $$(".kbox iframe", el).forEach((f) => {
          f.style.width = "390px";
          f.style.height = "500px";
          f.onload = () => {
            const box = f.parentElement;
            const doc = f.contentDocument;
            const body = doc?.querySelector("[data-kit-part]") ?? doc?.body;
            const h = Math.max(1, body?.scrollHeight ?? 500);
            const k2 = Math.min(box.clientWidth / 390, box.clientHeight / h);
            f.style.height = `${h}px`;
            f.style.transform = `scale(${k2})`;
          };
        });
        if (there) readTokens($("#tokens", el));
      },
    };
  };
  /** The product's own tokens, read live from its root style in a frame of the same origin. */
  function readTokens(box) {
    const f = document.createElement("iframe");
    f.className = "hidden-frame";
    f.src = `${LIVE}?part=none`;
    f.title = t("tokens");
    f.onload = () => {
      try {
        const doc = f.contentDocument;
        const names = new Set();
        for (const sheet of doc.styleSheets) {
          let rules = [];
          try {
            rules = [...sheet.cssRules];
          } catch {
            continue;
          }
          for (const r of rules) if (r.selectorText === ":root") for (const n of r.style) if (n.startsWith("--")) names.add(n);
        }
        const css = getComputedStyle(doc.documentElement);
        const all = [...names].map((n) => [n, css.getPropertyValue(n).trim()]);
        const colour = (v) => /^(#|rgb|hsl|oklch|color\()/.test(v);
        box.innerHTML = all.length
          ? `<div class="swatches">${all.filter(([, v]) => colour(v)).map(([n, v]) => `<span class="swatch"><i style="background:${esc(v)}"></i>${mono(n)}<span class="note mono">${esc(v)}</span></span>`).join("")}</div>
             <dl class="facts">${all.filter(([, v]) => !colour(v)).map(([n, v]) => `<dt>${mono(n)}</dt><dd>${mono(v)}</dd>`).join("")}</dl>`
          : `<p class="note">${esc(t("noTokens"))}</p>`;
      } catch (e) {
        box.innerHTML = `<p class="warn">${esc(t("notRead", { what: e.message }))}</p>`;
      }
      f.remove();
    };
    f.onerror = () => (box.innerHTML = `<p class="warn">${esc(t("noLiveRoute"))}</p>`);
    document.body.append(f);
  }

  // 3.6 the data
  pages.db = async ({ parts, q }) => {
    const [db, map] = await Promise.all([load("db"), load("map")]);
    if (!db) return noMap();
    const modName = (m) => (m ? moduleName(map, m) : "");
    const names = Object.keys(db.tables).sort();
    if (parts[1]) {
      const tb = db.tables[parts[1]];
      if (!tb) return notFound();
      const why = db.why[parts[1]];
      return {
        title: parts[1],
        back: link("/db"),
        wide: true,
        body: `<section class="hero"><span class="eyebrow">${sign("from-code")} ${esc(modName(tb.module))} · ${fileLink(tb.file)}</span><h2>${mono(parts[1])}</h2>${why?.about ? `<p dir="auto">${sign("by-a-person")} ${esc(why.about)}</p>` : ""}</section>
          ${h2(esc(t("columns")), tb.columns.length)}<ol class="colist">${tb.columns.map((c) => `<li><span>${mono(c.name)}</span><span class="ty">${esc(c.type)}</span><span class="fl">${c.flags.map((x) => `<i>${x.startsWith("→ ") && db.tables[x.slice(2)] ? a(link(`/db/${x.slice(2)}`), esc(x)) : esc(x)}</i>`).join("")}</span>${why?.columns?.[c.name] ? `<span class="why" dir="auto">${inline(why.columns[c.name])}</span>` : db.written ? `<span class="why warn">${esc(t("noNote"))}</span>` : ""}</li>`).join("")}</ol>
          ${tb.policies?.length ? `${h2(esc(t("policies")), tb.policies.length)}<div class="chips">${tb.policies.map((x) => `<span class="chip">${mono(x)}</span>`).join("")}</div>` : ""}
          ${tb.writers?.length ? `${h2(esc(t("writtenBy")), tb.writers.length)}<div class="chips">${tb.writers.map((x) => `<span class="chip">${mono(x)}</span>`).join("")}</div>` : ""}
          ${tb.readers?.length ? `${h2(esc(t("readBy")), tb.readers.length)}<div class="chips">${tb.readers.map((x) => `<span class="chip">${mono(x)}</span>`).join("")}</div>` : ""}`,
      };
    }
    const words = (q.get("q") ?? "").toLowerCase();
    const shown = names.filter((n) => !words || n.includes(words));
    const mods = [...new Set(shown.map((n) => db.tables[n].module ?? ""))];
    return {
      title: t("pageDb"),
      body: `${notRead(db)}${db.written ? (db.about ? markdown(db.about) : "") : `<p class="note">${esc(t("noDbNotes"))}</p>`}<input class="search" type="search" data-search value="${esc(q.get("q") ?? "")}" placeholder="${esc(t("searchTables"))}" aria-label="${esc(t("searchTables"))}">
        ${mods.map((m) => `${h2(esc(modName(m)))}<div class="list">${shown.filter((n) => (db.tables[n].module ?? "") === m).map((n) => row(link(`/db/${n}`), mono(n), `<span class="note num">${esc(count(db.tables[n].columns.length, "columnOne", "columnMany"))}</span>`, esc(db.why[n]?.about ?? ""))).join("")}</div>`).join("") || empty("noTable")}`,
      after: (el) => {
        const s = $("[data-search]", el);
        s.oninput = () => {
          const at = s.selectionStart;
          choose({ q: s.value });
          const again = $("[data-search]");
          again.focus();
          again.setSelectionRange(at, at);
        };
      },
    };
  };

  // 3.7 the actions: every endpoint; one by ?feature=
  pages.api = async ({ q }) => {
    const [api, map] = await Promise.all([load("api"), load("map")]);
    if (!api || !map) return noMap();
    const key = q.get("feature");
    if (key) {
      const f = map.features[key];
      if (!f) return notFound();
      const ss = f.screens.map((id) => map.screens.find((s) => s.id === id)).filter(Boolean);
      return {
        title: key,
        back: link("/api"),
        body: `<section class="hero"><span class="eyebrow">${sign("from-code")} ${esc(f.module ? moduleName(map, f.module) : "")}</span><h2><span class="pill ${f.kind === "read" ? "rd" : "wr"}">${esc(t(`kind_${f.kind}`))}</span> ${mono(f.name ?? key)}</h2></section>
          <dl class="facts"><dt>${esc(t("whoCalls"))}</dt><dd>${f.roles.map((r) => `<span class="pill">${dot(r)} ${esc(roleName(r))}</span>`).join(" ")}</dd>
          <dt>${esc(t("aiMay"))}</dt><dd>${esc(t(f.ai ? "yes" : "no"))}</dd>
          <dt>${esc(t("file"))}</dt><dd>${fileLink(f.file)}</dd>
          <dt>${esc(t("rulesKept"))}</dt><dd>${f.rules.map(mono).join(" · ") || "—"}</dd>
          <dt>${esc(t("answers"))}</dt><dd>${f.answers.map((x) => `<span class="pill num">${x}</span>`).join(" ")}</dd>
          <dt>${esc(t("tests"))}</dt><dd>${f.tests.length ? f.tests.map((x) => fileLink(x, mono(x.split("/").pop()))).join(" · ") : `<span class="pill warnpill">${esc(t("noTest"))}</span>`}</dd>
          ${f.sql ? `<dt>${esc(t("sql"))}</dt><dd>${fileLink(f.sql)}</dd>` : ""}
          ${f.writes?.length ? `<dt>${esc(t("writes"))}</dt><dd>${f.writes.map((x) => a(link(`/db/${x}`), `<span class="pill wr">${esc(x)}</span>`)).join(" ")}</dd>` : ""}
          ${f.reads?.length ? `<dt>${esc(t("reads"))}</dt><dd>${f.reads.map((x) => a(link(`/db/${x}`), `<span class="pill rd">${esc(x)}</span>`)).join(" ")}</dd>` : ""}
          ${f.calls?.length ? `<dt>${esc(t("calls"))}</dt><dd>${f.calls.map(mono).join(" · ")}</dd>` : ""}</dl>
          ${f.about ? `<p class="note" dir="auto">${esc(f.about)}</p>` : ""}
          ${h2(esc(t("onScreens")), ss.length)}${ss.length ? `<div class="strip">${ss.map((s) => thumb(map, s, s.roles[0])).join("")}</div>` : empty("noScreenCalls")}`,
      };
    }
    const mods = [...new Set(Object.values(map.features).map((f) => f.module))];
    return {
      title: t("pageApi"),
      body: `${notRead(api)}${mods.map((m) => `${h2(esc(m ? moduleName(map, m) : ""))}<div class="list">${Object.entries(map.features).filter(([, f]) => f.module === m).map(([k, f]) => row(link("/api", { feature: k }), `<span class="pill ${f.kind === "read" ? "rd" : "wr"}">${esc(t(`kind_${f.kind}`))}</span> ${mono(k)}`, `<span class="dots">${f.roles.map(dot).join("")}</span>`, f.tests.length ? "" : `<span class="warnpill pill">${esc(t("noTest"))}</span>`)).join("")}</div>`).join("") || empty("noEndpoints")}`,
    };
  };

  // 3.8 the roles
  pages.roles = async () => {
    const [roles, map] = await Promise.all([load("roles"), load("map")]);
    if (!roles || !map) return noMap();
    const block = (id, lbl, home) => {
      const ss = map.screens.filter((s) => !s.dev && opens(s, id));
      const fs = Object.entries(map.features).filter(([, f]) => f.roles.includes(id) || f.roles.includes("public"));
      return `<section class="hero">${dot(id)} <b dir="auto">${esc(lbl)}</b> ${mono(id)}${home ? ` · ${esc(t("home"))} ${mono(home)}` : ""}
        ${h2(esc(t("mayOpen")), ss.length)}<div class="strip">${ss.map((s) => thumb(map, s, id)).join("")}</div>
        ${h2(esc(t("mayCall")), fs.length)}<div class="chips">${fs.map(([k]) => a(link("/api", { feature: k }), mono(k), "chip")).join("") || "—"}</div></section>`;
    };
    const g = roles.gate;
    return {
      title: t("pageRoles"),
      wide: true,
      body: `${notRead(roles)}${roles.roles.map((r) => block(r.id, named(r.label, r.id), r.home)).join("")}${block("public", t("role_public"), "")}${block("no-role", t("role_no-role"), "")}
        ${g ? `${h2(esc(t("gate")))}<dl class="facts"><dt>${esc(t("gateSignedOut"))}</dt><dd dir="auto">${esc(named(g.signedOut))}</dd><dt>${esc(t("gateNoRole"))}</dt><dd dir="auto">${esc(named(g.noRole))}</dd><dt>${esc(t("gateWrongRole"))}</dt><dd dir="auto">${esc(named(g.wrongRole))}</dd></dl>` : ""}`,
    };
  };

  // 3.9 the rules
  pages.rules = async () => {
    const rules = await load("rules");
    if (!rules) return noMap();
    return {
      title: t("pageRules"),
      body: `<div class="list">${rules.rules.map((r) => still(`${sign("by-a-person")} ${mono(r.n)} ${auto(r.says)}`, r.tested ? fileLink(r.test, `<span class="pill">${esc(t("itsCheck"))}</span>`) : `<span class="pill warnpill">${esc(t("noCheck"))}</span>`, r.code ? mono(r.code) : "")).join("") || empty("noRules")}</div>${markdown(rules.text, "brain/rules.md")}`,
    };
  };

  // 3.10 the structure
  pages.structure = async ({ parts, q }) => {
    const [map, md] = await Promise.all([load("map"), load("md")]);
    if (!map) return noMap();
    if (parts[1]) {
      const m = map.modules[parts[1]];
      if (!m) return notFound();
      return {
        title: moduleName(map, parts[1]),
        back: link("/structure", { view: "modules" }),
        body: `<p class="note" dir="auto">${esc(m.line)}</p>${h2(esc(t("screens")), m.screens.length)}<div class="grid ${device}">${m.screens.map((id) => map.screens.find((s) => s.id === id)).filter(Boolean).map((s) => thumb(map, s, s.roles[0])).join("")}</div>
          ${h2(esc(t("features")), m.features.length)}<div class="list">${m.features.map((k) => row(link("/api", { feature: k }), mono(k))).join("") || empty("noActions")}</div>`,
      };
    }
    const v = q.get("view") ?? "repo";
    const tree = (nodes) => `<ul>${nodes.map((x) => (x.kids.length ? `<li><details><summary>${mono(`${x.name}/`)} <span class="note num">${x.files}</span></summary>${tree(x.kids)}</details></li>` : `<li>${mono(`${x.name}/`)} <span class="note num">${x.files}</span></li>`)).join("")}</ul>`;
    const views = {
      repo: `<div class="tree">${tree(map.structure)}</div>`,
      db: `<dl class="facts"><dt>${esc(t("schemas"))}</dt><dd>${map.db.schemas.map(mono).join(" · ") || "—"}</dd><dt>${esc(t("tables"))}</dt><dd>${Object.keys(map.tables).map((n) => a(link(`/db/${n}`), mono(n))).join(" · ") || "—"}</dd><dt>${esc(t("migrations"))}</dt><dd>${map.db.migrations.length || "—"}</dd></dl>`,
      modules: `<div class="list">${Object.entries(map.modules).map(([k, m]) => row(link(`/structure/${k}`), `${auto(moduleName(map, k))} <small class="id">${esc(k)}</small>`, "", `${esc(count(m.screens.length, "screenOne", "screenMany"))} · ${esc(count(m.features.length, "featureOne", "featureMany"))}`)).join("")}</div>`,
    };
    const notes = (md ?? []).find((x) => x.path === "brain/structure.md");
    return {
      title: t("tabStructure"),
      body: `${seg("view", [["repo", esc(t("viewRepo"))], ["db", esc(t("viewDb"))], ["modules", esc(t("viewModules"))]], v)}<div class="panel">${views[v] ?? views.repo}</div>${notes ? markdown(notes.text, notes.path) : ""}`,
      after: (el) => wire(el, "view", (x) => choose({ view: x })),
    };
  };

  // 3.11 the decisions
  pages.decisions = async ({ parts }) => {
    const ds = await load("decisions");
    if (!ds) return noMap();
    if (parts[1]) {
      const d = ds.find((x) => x.id === parts[1]);
      if (!d) return notFound();
      return { title: d.id, back: link("/decisions"), body: `${markdown(d.text, d.file)}${h2(esc(t("citedBy")), d.touches.files.length)}${d.touches.files.length ? `<div class="chips">${d.touches.files.map((f) => fileLink(f, `<span class="chip">${mono(f)}</span>`)).join("")}</div>` : empty("noCites")}` };
    }
    return { title: t("pageDecisions"), body: `<div class="list">${ds.map((d) => row(link(`/decisions/${d.id}`), `${sign("by-a-person")} ${mono(d.id)} ${auto(d.title)}`, `<span class="note">${esc(d.status === "taken" ? t("taken") : d.status)}</span>`, esc(d.date))).join("") || empty("noDecisions")}</div>` };
  };

  // 3.12 the journeys
  pages.journeys = async ({ parts, q }) => {
    const [map, short, orders, iss] = await Promise.all([load("map"), load("journeys"), load("orders"), issues()]);
    if (!map) return noMap();
    const todo = new Set((short ?? []).filter((j) => noOrderYet(j, orders?.orders ?? [], iss?.tasks ?? null)).map((j) => j.id));
    if (parts[1]) {
      const j = map.journeys.find((x) => x.id === parts[1]);
      if (!j) return notFound();
      const sc = (id) => map.screens.find((s) => s.id === id);
      return {
        title: j.id,
        back: link("/journeys"),
        wide: true,
        body: `<section class="hero"><span class="eyebrow">${dot(j.role)} ${esc(roleName(j.role))} · ${esc(count(j.steps.length, "stepOne", "stepMany"))}</span><h2 dir="auto">${sign("by-a-person")} ${esc(titleOf(j.title))}</h2>
          <p>${decisionChip(j)} ${j.decision ? `<span class="note" dir="auto">${esc([j.decision.by, j.decision.why].filter(Boolean).join(" · "))}</span>` : j.proposed ? `<span class="note" dir="auto">${esc(j.proposed.why)}</span>` : ""}</p>
          ${todo.has(j.id) ? sayings([[t("newOrder"), t("sayJourneyOrder", { id: j.id, title: titleOf(j.title) }), "primary"]]) : j.decision ? "" : decideButtons(j)}<div class="actions">${a(link("/map", { flow: j.id }), esc(t("seeOnMap")), "btn primary")}</div></section>
          <ol class="steps">${j.steps.map((x) => `<li><span class="n">${x.n}</span><span>${dot(x.who)} ${esc(roleName(x.who))} · ${sc(x.screen) ? a(link(`/screens/${x.screen}`), auto(screenName(sc(x.screen)))) : auto(x.where ?? x.screen ?? "")}<span class="sub">${auto(x.element)}${x.feature ? ` · ${a(link("/api", { feature: x.feature }), mono(x.feature))}` : ""}${x.next && sc(x.next) ? ` · ${isRtl() ? "←" : "→"} ${a(link(`/screens/${x.next}`), auto(screenName(sc(x.next))))}` : ""}</span></span></li>`).join("")}</ol>`,
      };
    }
    const views = { "": () => true, open: (j) => !j.decision, keep: (j) => j.decision?.what === "keep", change: (j) => j.decision?.what === "change", retire: (j) => j.decision?.what === "retire", todo: (j) => todo.has(j.id) };
    const view = views[q.get("view")] ? q.get("view") : "";
    const shown = map.journeys.filter(views[view]);
    const groups = [...new Set(shown.map((j) => j.group))];
    return {
      title: t("pageJourneys"),
      body: `${map.journeys.length ? `<div class="chips scroll">${Object.entries(views).map(([k, of]) => [k, map.journeys.filter(of).length]).filter(([k, n]) => n || k === view).map(([k, n]) => chip("view", k, `${esc(t(k === "" ? "all" : k === "open" ? "undecided" : k === "todo" ? "decidedNoOrder" : `decided_${k}`))} <b class="num">${n}</b>`, view)).join("")}</div>` : ""}${groups.map((g) => `<div class="list">${shown.filter((j) => j.group === g).map((j) => row(link(`/journeys/${j.id}`), `${journeyName(j)} ${decisionChip(j)}`, `${dot(j.role)} <span class="note num">${esc(count(j.steps.length, "stepOne", "stepMany"))}</span>`, esc((j.decision ?? j.proposed)?.why ?? ""))).join("")}</div>`).join("") || empty("noJourney")}`,
      after: (el) => wire(el, "view", (x) => choose({ view: x })),
    };
  };

  // 3.13 the checks
  pages.checks = async ({ q }) => {
    const [map, orders, iss] = await Promise.all([load("map"), load("orders"), issues()]);
    if (!map) return noMap();
    const os = (orders?.orders ?? []).filter((o) => o.checks?.length).sort((x, y) => y.n - x.n);
    const one = os.find((o) => String(o.n) === q.get("order"));
    if (one) {
      const mark = (c) => `<span class="pill ${c.state === "tested" ? "wr" : c.state ? "warnpill" : ""}">${esc(t(c.state === "tested" ? "tested" : c.state ? "notTestable" : "noState"))}</span>`;
      return {
        title: t("checksOf", { n: one.n }),
        back: link(`/orders/${one.n}`),
        body: `<p class="note" dir="auto">${esc(orderTitle(one, iss?.tasks ?? null))}</p>${["who", "refused", "stay"].map((k) => [k, one.checks.filter((c) => c.list === k)]).filter(([, l]) => l.length).map(([k, l]) => `${h2(esc(t(`list_${k}`)), l.length)}<div class="list">${l.map((c) => still(auto(c.says), mark(c), c.by ? auto(c.by) : "")).join("")}</div>`).join("")}`,
      };
    }
    const blind = os.flatMap((o) => o.checks.filter((c) => c.state === "not-testable").map((c) => ({ o, c })));
    const c = map.checks;
    return {
      title: t("pageChecks"),
      body: `<dl class="facts"><dt>${esc(t("features"))}</dt><dd class="num">${esc(t("checksLine", { n: c.tested, m: c.features }))}</dd><dt>${esc(t("e2e"))}</dt><dd>${c.e2e.map((f) => fileLink(f, mono(f.split("/").pop()))).join(" · ")}</dd><dt>${esc(t("commands"))}</dt><dd>${c.commands.map(mono).join(" · ")}</dd></dl>
        ${blind.length ? `${h2(esc(t("notTestableList")), blind.length)}<div class="list">${blind.map(({ o, c: x }) => row(link("/checks", { order: o.n }), `${mono(`#${o.n}`)} ${auto(x.says)}`, "", auto(x.by))).join("")}</div>` : ""}
        ${os.length ? `${h2(esc(t("checksByOrder")), os.length)}<div class="list">${os.map((o) => row(link("/checks", { order: o.n }), `${mono(`#${o.n}`)} ${auto(orderTitle(o, iss?.tasks ?? null))}`, `<span class="note num">${esc(count(o.checks.length, "checkOne", "checkMany"))} · ${esc(t("nTested", { n: o.checks.filter((x) => x.state === "tested").length }))}</span>`)).join("")}</div>` : ""}
        ${h2(esc(t("untested")), c.untested.length)}${c.untested.length ? `<div class="list">${c.untested.map((k) => row(link("/api", { feature: k }), mono(k))).join("")}</div>` : empty("allTested")}`,
    };
  };

  // 3.14–3.17, 3.19: the notes, each drawn as a page
  const notesPage = (file, titleKey, emptyKey) => async ({ q }) => {
    const list = await load(file);
    if (!list) return noMap();
    const path = q.get("path");
    const one = path && list.find((x) => x.path === path);
    if (one) return { title: one.title, back: link(`/${file}`), body: `<p class="note">${mono(one.path)}</p>${markdown(one.text, one.path)}` };
    return { title: t(titleKey), body: `<div class="list">${list.map((x) => row(link(`/${file}`, { path: x.path }), auto(x.title), "", mono(x.path))).join("") || empty(emptyKey)}</div>` };
  };
  pages.skills = notesPage("skills", "pageSkills", "noSkills");
  pages.memory = notesPage("memory", "pageMemory", "noMemory");
  pages.md = async ({ q }) => {
    const list = await load("md");
    if (!list) return noMap();
    const path = q.get("path");
    const one = path && list.find((x) => x.path === path);
    if (one) return { title: one.title, back: link("/md"), body: `<p class="note">${fileLink(one.path)}</p>${markdown(one.text, one.path)}` };
    const words = (q.get("q") ?? "").toLowerCase();
    const shown = list.filter((x) => !words || `${x.path} ${x.title} ${x.text}`.toLowerCase().includes(words));
    const dirs = [...new Set(shown.map((x) => x.path.split("/").slice(0, -1).join("/")))].sort();
    return {
      title: t("pageMd"),
      body: `<input class="search" type="search" data-search value="${esc(q.get("q") ?? "")}" placeholder="${esc(t("searchMd"))}" aria-label="${esc(t("searchMd"))}">${dirs.map((d) => `${h2(mono(`${d || "."}/`))}<div class="list">${shown.filter((x) => x.path.split("/").slice(0, -1).join("/") === d).map((x) => row(link("/md", { path: x.path }), auto(x.title), "", mono(x.path.split("/").pop()))).join("")}</div>`).join("") || empty("noMd")}`,
      after: (el) => {
        const s = $("[data-search]", el);
        s.oninput = () => {
          const at = s.selectionStart;
          choose({ q: s.value });
          const again = $("[data-search]");
          again.focus();
          again.setSelectionRange(at, at);
        };
      },
    };
  };
  const onePage = (file, titleKey, emptyKey, path) => async () => {
    const x = await load(file);
    return { title: t(titleKey), body: x?.text ? markdown(x.text, path) : empty(emptyKey, { path }) };
  };
  pages.goals = async () => {
    const [x, iss] = await Promise.all([load("goals"), issues()]);
    const goals = x?.goals ?? [];
    const stones = milestonesOf(goals, iss);
    const loose = stones.filter((m) => !m.goal);
    return {
      title: t("pageGoals"),
      body: x?.text
        ? `${goals.map((g) => `<section class="hero"><h2 dir="auto">${sign("by-a-person")} ${esc(g.title)}</h2><dl class="facts">${[["goalPurpose", g.purpose], ["goalMet", g.metWhen]].filter(([, v]) => v).map(([k, v]) => `<dt>${esc(t(k))}</dt><dd dir="auto">${esc(v)}</dd>`).join("")}</dl>${g.milestones.length ? `<div class="tiles in">${stones.filter((m) => m.goal === g.title).map((m) => milestoneTile({ ...m, goal: m.missing ? m.goal : " " })).join("")}</div>` : ""}</section>`).join("")}
          ${loose.length ? `${h2(esc(t("milestonesLoose")), loose.length)}<div class="tiles">${loose.map(milestoneTile).join("")}</div>` : ""}
          ${goals.length ? `<details class="panel"><summary>${mono("brain/goals.md")}</summary>${markdown(x.text, "brain/goals.md")}</details>` : markdown(x.text, "brain/goals.md")}`
        : empty("noFile", { path: "brain/goals.md" }),
    };
  };
  pages.missions = notesPage("missions", "pageMissions", "noMissions");
  // the notes of days and weeks are comments on GitHub, where the clerk writes them; the releases' are in brain/releases/
  pages.meetings = async ({ q }) => {
    const list = (await load("releases")) ?? [];
    const one = list.find((x) => x.path === q.get("path"));
    if (one) return { title: one.title, back: link("/meetings"), body: `<p class="note">${mono(one.path)}</p>${markdown(one.text, one.path)}` };
    return {
      title: t("pageMeetings"),
      body: `<p class="note">${esc(t("meetingsLine"))}</p>${SITE.repo ? `<div class="list">${`<a class="row" href="${esc(gh(`issues?q=${encodeURIComponent('is:issue in:title "Meetings"')}`))}" target="_blank" rel="noopener"><span class="grow">${esc(t("meetingsOnGitHub"))}</span>${CHEV}</a>`}</div>` : ""}
        ${sayings([[t("whatToday"), t("sayToday")], [t("whatWeek"), t("sayWeek")]])}
        ${h2(esc(t("releaseNotes")), list.length)}${list.length ? `<div class="list">${list.map((x) => row(link("/meetings", { path: x.path }), auto(x.title), "", mono(x.path))).join("")}</div>` : empty("noReleaseNotes")}`,
    };
  };
  pages["test-site"] = onePage("test-site", "pageTestSite", "noFile", "brain/test-site.md");

  // 3.20 the version: a page for people; /brain/version.json for programs
  pages.version = async () => {
    const v = await load("version");
    if (!v) return noMap();
    return {
      title: t("pageVersion"),
      body: `<dl class="facts"><dt>${esc(t("commit"))}</dt><dd>${SITE.repo && v.sha ? ext(gh(`commit/${v.sha}`), mono(v.sha.slice(0, 7))) : mono(v.sha ?? "—")} ${mono(v.sha ?? "")}</dd><dt>${esc(t("branch"))}</dt><dd>${mono(v.branch ?? "—")}</dd><dt>${esc(t("release"))}</dt><dd>${mono(v.release ?? t("noRelease"))}</dd><dt>${esc(t("built"))}</dt><dd>${mono(v.built ?? "")}</dd><dt>${esc(t("bundle"))}</dt><dd>${mono(`brain-ui ${v.brainUi ?? ""}`)}</dd></dl><p class="note">${a(`${BASE}/version.json`, mono("/brain/version.json"))}</p>${h2(esc(t("wholeBrain")))}<p class="note">${esc(t("wholeBrainLine"))}</p><div class="actions">${ext(`${BASE}/data/brain.md`, mono("brain.md"), "btn")}${ext(`${BASE}/data/brain.json`, mono("brain.json"), "btn")}</div>`,
    };
  };

  // the list of every page not on a tab
  const MORE = [
    ["screens", "screens", "lineScreens"],
    ["orders", "pageOrders", "lineOrders"],
    ["db", "pageDb", "lineDb"],
    ["api", "pageApi", "lineApi"],
    ["roles", "pageRoles", "lineRoles"],
    ["rules", "pageRules", "lineRules"],
    ["decisions", "pageDecisions", "lineDecisions"],
    ["journeys", "pageJourneys", "lineJourneys"],
    ["checks", "pageChecks", "lineChecks"],
    ["missions", "pageMissions", "lineMissions"],
    ["meetings", "pageMeetings", "lineMeetings"],
    ["skills", "pageSkills", "lineSkills"],
    ["md", "pageMd", "lineMd"],
    ["memory", "pageMemory", "lineMemory"],
    ["goals", "pageGoals", "lineGoals"],
    ["test-site", "pageTestSite", "lineTestSite"],
    ["version", "pageVersion", "lineVersion"],
  ];
  pages.more = async () => ({ title: t("tabMore"), body: `<div class="list">${MORE.map(([p, k, l]) => row(link(`/${p}`), esc(t(k)), "", esc(t(l)))).join("")}</div>${signsLegend()}` });

  // ── the frame ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const ICONS = {
    "": "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    map: "M9 3 3 5.5v15.5l6-2.5 6 2.5 6-2.5V3l-6 2.5zm0 2.2 6 2.5v11.1l-6-2.5zM5 6.8l2-.8v11.1l-2 .8zm12 10.4V6.1l2-.8v11.1z",
    issues: "M4 5h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zm-4 6h2v2H4zm4 0h12v2H8z",
    designsystem: "M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 22 9.8C22 6 17.5 3 12 3zM6.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z",
    structure: "M10 3h4v4h-1v3h6v4h1v4h-4v-4h1v-2h-4v2h1v4h-4v-4h1v-2H7v2h1v4H4v-4h1v-4h6V7h-1z",
    more: "M5 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
  };
  const TABS = [
    ["", "tabHome"],
    ["map", "tabMap"],
    ["issues", "tabIssues"],
    ["designsystem", "tabDesign"],
    ["structure", "tabStructure"],
    ["more", "tabMore"],
  ];
  const TAB_OF = { screens: "map", orders: "issues", journeys: "map" };
  const PHONE = "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5z";
  const DESK = "M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v9h16V6z";

  function shell(version) {
    $("#brandname").textContent = t("brandOf", { product: named(SITE.product, SITE.repo.split("/")[1] ?? "") });
    $("#brand").href = link("/");
    const ver = $("#ver");
    ver.href = link("/version");
    ver.textContent = version ? t("releaseLine", { release: version.release ?? t("noRelease"), sha: (version.sha ?? "").slice(0, 7) }) : "";
    $("#dev").setAttribute("aria-label", t("device"));
    $("#dev").innerHTML = [
      ["phone", PHONE, "phone390"],
      ["desktop", DESK, "desktop1280"],
    ]
      .map(([d, p, k]) => `<button type="button" data-dev="${d}" aria-pressed="${device === d}" title="${esc(t(k))}" aria-label="${esc(t(k))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg></button>`)
      .join("");
    $("#langs").setAttribute("aria-label", t("language"));
    $("#langs").innerHTML = pageLangs().length > 1 ? pageLangs().map((l) => `<button type="button" data-lang="${l}" lang="${l}" aria-pressed="${l === lang}">${esc(WORDS[l]?.[`lang_${l}`] ?? l)}</button>`).join("") : "";
    $("#tabs").setAttribute("aria-label", t("tabs"));
    $("#tabs").innerHTML = TABS.map(([p, k]) => `<a data-tab="${p}" href="${esc(link(`/${p}`))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[p]}"/></svg><span>${esc(t(k))}</span></a>`).join("");
    wire(document.body, "dev", (d) => {
      device = d;
      store.set("brain.device", d);
      render();
    });
    wire(document.body, "lang", (l) => {
      store.set("brain.lang", l);
      choose({ lang: l });
    });
    setTheme(store.get("brain.theme", "auto"));
  }

  let lastPage = "";
  let version = null;
  async function render(pushed = false) {
    pickLang();
    shell(version);
    const { parts, q } = here();
    const name = parts[0] ?? "";
    const fn = pages[name];
    const main = $("#main");
    onEscape = () => false;
    const tab = TAB_OF[name] ?? (TABS.some(([p]) => p === name) ? name : "more");
    $$("[data-tab]").forEach((x) => x.setAttribute("aria-current", x.dataset.tab === tab ? "page" : "false"));
    let v;
    try {
      main.setAttribute("aria-busy", "true");
      v = fn ? await fn({ parts, q }) : notFound();
    } catch (e) {
      v = { title: t("errorTitle"), body: `<p class="empty">${esc(t("couldNotRead", { reason: String(e.message).replace(/https?:\/\/\S+/g, "").replace(/\/[\w./-]+/g, "") }))}</p>` };
    }
    main.removeAttribute("aria-busy");
    $("#top").innerHTML = `${v.back ? `<a class="back" href="${esc(v.back)}" aria-label="${esc(t("back"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>` : ""}<h1 dir="auto">${esc(v.title)}</h1>`;
    document.title = `${v.title} · ${t("brandOf", { product: named(SITE.product, "") })}`;
    main.className = `main ${v.wide ? "wide" : ""} ${v.full ? "full" : ""}`;
    main.innerHTML = v.body;
    v.after?.(main);
    wireSayings(main);
    fitDevices(main);
    const key = parts.join("/");
    if (pushed || key !== lastPage) scrollTo(0, 0);
    lastPage = key;
  }

  // a link to another page of /brain is followed here, without loading the bundle again
  document.addEventListener("click", (e) => {
    const el = e.target.closest("a[href]");
    if (!el || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || el.target) return;
    const u = new URL(el.href, location.href);
    if (u.origin !== location.origin || !(u.pathname === BASE || u.pathname.startsWith(`${BASE}/`)) || /^\/brain\/(files|data|ui|api|designsystem\/live|orders\/\d+\/sketch)\b/.test(u.pathname) || u.pathname.endsWith(".json")) return;
    e.preventDefault();
    go(u.pathname + u.search + u.hash);
  });
  addEventListener("popstate", () => render());
  addEventListener("hashchange", () => render());

  async function boot() {
    const [words, site, ver, roles] = await Promise.all([fetch(`${BASE}/ui/words.json`).then((r) => r.json()), load("site"), load("version"), load("roles")]);
    [WORDS, ROLES] = [words, roles?.roles ?? []];
    if (site) SITE = { ...SITE, ...site };
    version = ver;
    $("#theme").onclick = () => setTheme(THEMES[(THEMES.indexOf(store.get("brain.theme", "auto")) + 1) % THEMES.length]);
    await render();
  }
  boot().catch((e) => {
    $("#main").innerHTML = `<p class="empty">${esc(t("couldNotRead", { reason: String(e.message).replace(/https?:\/\/\S+/g, "") }))}</p>`;
  });
})();
