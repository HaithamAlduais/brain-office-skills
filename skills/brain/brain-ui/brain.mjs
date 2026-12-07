#!/usr/bin/env node
// The Brain's program, run inside a product as part of its own build and its own checks:
// (One of two hand-kept files of the bundle, with brain.js: this one runs in Node, brain.js in the browser; neither is
// built from the other, and each is tested on its own, in the repository's tests/.)
//
//   node brain-ui/brain.mjs generate [--data]   brain/map.json (committed), and the pages' data in <app>/.brain/data/
//                                               (never committed; written only where BRAIN_ROUTE=1 or with --data,
//                                               and taken away otherwise, so a live build holds none)
//   node brain-ui/brain.mjs check [--strict]    office/brain: the committed map is the one the code gives now, every
//                                               table and column has its note in brain/db.md, every journey's screen
//                                               is a screen, every screen has its names; one line, passed or failed
//   node brain-ui/brain.mjs done [--share 0.8]  the closing check: «pictures: N of M», «names: N of M», each gap with its
//                                               reason; refused (exit 1) under the share or with a screen unnamed
//   node brain-ui/brain.mjs shots [<id>…]       the pictures brain/shots/<screenId>.<role>.<390|1280>.<lang>.png, from
//                                               the built product, each screen as each role that opens it
//   node brain-ui/brain.mjs snap <n> <id>       a real page of the product, saved as one file into the order's folder, with
//                                               a stamp that says where it is from: what a sketch of a change starts from
//   node brain-ui/brain.mjs sketch <n>          an order's folder held to its form: its saved pages are the real ones, each
//                                               change is marked, both widths and every language are there
//   node brain-ui/brain.mjs memory [--json]     the whole Brain as one text, for an agent
//
// One file, no package. It reads the product's router (Next's app/ folder), brain/journeys.md, the kit's index named
// in brain/design.md, brain/ and git. What the code cannot say (who may open a screen, its names, its states, the
// tables of a schema that is not SQL, the back end's routes and who may call them) the product says in its readers:
// <readers>/<name>.(mjs|ts), whose default export is (root) => data; <readers> is brain/office.json's «readers»,
// brain/readers by default. A reader that is missing or fails is said plainly, as notRead, and never guessed.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, posix, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const VERSION = readFileSync(join(HERE, "VERSION"), "utf8").trim();
const slashed = (p) => p.split(sep).join("/");
const read = (p) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
};
const SKIP = new Set(["node_modules", ".git", ".next", ".brain", "test-results", "playwright-report", "film", ".data", "e2e-base", "tests-base"]);

function git(root, args) {
  try {
    return execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** The repository's files, as paths from its root: what git tracks and what it would add (never what it ignores),
 *  so a build, a test run or an install changes nothing here. Without git: every file but the built and installed. */
export function filesOf(root) {
  const listed = git(root, ["ls-files", "--cached", "--others", "--exclude-standard"]);
  if (listed !== null) return listed.split("\n").filter((f) => f && existsSync(join(root, f)) && !f.split("/").some((p) => SKIP.has(p))).sort();
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(slashed(relative(root, full)));
    }
  };
  walk(root);
  return out.sort();
}

// ── where things are ─────────────────────────────────────────────────────────────────────────────────────────────────

const plain = (p) => typeof p === "string" && p.trim() && !isAbsolute(p) && !p.split(/[\\/]/).includes("..");
/** A folder of the repository as one plain form: forward slashes, no «./», no trailing slash; «.» for the root. Null
 *  when it leaves the repository or holds anything but letters, digits, «_», «-», «.» and «/». The one rule for a
 *  folder that settings name: this program and the office's connect both use it, so what one refuses the other never
 *  reads (an audit found a readers folder connect refused was still imported here). */
export function folderOf(p) {
  const raw = String(p ?? "").trim().replace(/\\/g, "/");
  if (!raw || /^[a-zA-Z]:/.test(raw) || raw.startsWith("/")) return null;
  const n = posix.normalize(raw).replace(/\/+$/, "").replace(/^\.\//, "") || ".";
  if (n === ".." || n.startsWith("../") || !/^[\w./-]+$/.test(n)) return null;
  return n;
}
/** The first link at `rel` or on its way there, from the repository's root, as its path ("" when none). */
export function linkOn(root, rel) {
  let at = root;
  for (const part of rel.split("/").filter((x) => x && x !== ".")) {
    at = join(at, part);
    let st;
    try {
      st = lstatSync(at);
    } catch {
      return "";
    }
    if (st.isSymbolicLink()) return relative(root, at).split(sep).join("/");
  }
  return "";
}
export function office(root) {
  let o = {};
  try {
    o = JSON.parse(read(join(root, "brain", "office.json")) ?? "{}");
  } catch {
    o = {};
  }
  return {
    repo: o.repo ?? "",
    testBranch: o.testBranch ?? "test",
    testSite: o.testSite ?? "",
    // the product's name, a string or {en, ar}: the pages' name where no reader gives one
    product: typeof o.product === "string" && o.product.trim() ? { en: o.product.trim() } : o.product && typeof o.product === "object" ? o.product : null,
    app: folderOf(o.app) ?? "product",
    // how a browser is asked for a language: the cookie, or the key of the browser's own storage, the product reads it from
    langCookie: typeof o.langCookie === "string" && /^[\w.:-]+$/.test(o.langCookie) ? o.langCookie : null,
    langStorage: typeof o.langStorage === "string" && /^[\w.:-]+$/.test(o.langStorage) ? o.langStorage : null,
    languages: Array.isArray(o.languages) && o.languages.length && o.languages.every((x) => /^[a-z]{2}$/.test(x)) ? o.languages : null,
    // a readers folder that is not a plain folder is never read: its code is never imported
    readers: folderOf(o.readers) ?? "brain/readers",
    refused: ["app", "readers"].filter((k) => o[k] !== undefined && folderOf(o[k]) === null),
    // the markdown files /brain/md shows: paths, a folder ending in «/»; none named, every one of the repository
    md: Array.isArray(o.md) ? o.md.filter(plain) : null,
  };
}
export const appDir = (root) => join(root, office(root).app);
export const dataDir = (root) => join(appDir(root), ".brain", "data");

// ── the router: Next on disk ─────────────────────────────────────────────────────────────────────────────────────────

/** A screen's id: its path in camelCase, «home» for «/». */
export function idOf(path) {
  if (path === "/") return "home";
  const words = path
    .split("/")
    .filter(Boolean)
    .flatMap((part) => part.replace(/^\[+(\.{3})?|\]+$/g, "").replace(/^:/, "").split(/[-_]/))
    .filter(Boolean);
  return words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join("");
}

/** The screens of a Next app: every page under app/ (or src/app/) of the app, the Brain's own folder left out, (group)
 *  and @slot folders dropped from the path. Each: { id, path, file, query }. */
export function nextScreens(root, files = filesOf(root)) {
  const app = office(root).app;
  const base = [`${app}/app/`, `${app}/src/app/`].map((p) => p.replace(/^\.\//, "")).find((p) => files.some((f) => f.startsWith(p)));
  if (!base) return [];
  return files
    .filter((f) => f.startsWith(base) && /\/page\.(tsx|jsx|ts|js|mdx)$/.test(f))
    .map((file) => {
      const parts = file.slice(base.length).split("/").slice(0, -1);
      if (parts[0] === "brain") return null;
      const path = `/${parts.filter((p) => !/^\(.*\)$/.test(p) && !p.startsWith("@")).join("/")}`;
      const code = read(join(root, file)) ?? "";
      const query = /searchParams|useSearchParams/.test(code) ? [...new Set([...code.matchAll(/\.get\(\s*["'](\w+)["']\s*\)/g)].map((m) => m[1]))].sort() : [];
      return { id: idOf(path), path, file, query };
    })
    .filter(Boolean)
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** Where a page's code sends a person: href="/x", router.push("/x"), router.replace("/x"), and `/x/${…}` for a path
 *  with a parameter; read in the page's file and the parts it imports, three levels deep. */
export function codeArrows(root, screens) {
  const byPattern = screens.map((s) => ({ id: s.id, re: new RegExp(`^${s.path.replace(/\[[^\]]+\]/g, "[^/]+").replace(/\//g, "\\/")}$`) }));
  const target = (href) => byPattern.find((p) => p.re.test(href.replace(/\$\{[^}]+\}/g, "x")))?.id;
  const arrows = [];
  const seen = new Set();
  for (const s of screens) {
    const files = new Set();
    const visit = (file, depth) => {
      if (files.has(file) || depth > 3) return;
      files.add(file);
      for (const m of (read(file) ?? "").matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)) {
        const next = join(dirname(file), m[1]);
        const found = [next, `${next}.tsx`, `${next}.ts`, `${next}.jsx`, `${next}.js`].find((f) => existsSync(f) && statSync(f).isFile());
        if (found && /\.(tsx|jsx)$/.test(found)) visit(found, depth + 1);
      }
    };
    visit(join(root, s.file), 0);
    for (const f of files) {
      for (const m of (read(f) ?? "").matchAll(/(?:href=\{?|\.push\(|\.replace\()\s*["'`](\/[^"'`]*)["'`]/g)) {
        const to = target(m[1].split("?")[0]);
        const key = `${s.id}>${to}`;
        if (to && to !== s.id && !seen.has(key)) {
          seen.add(key);
          arrows.push({ from: s.id, to, label: m[1], kind: "code" });
        }
      }
    }
  }
  return arrows;
}

// ── brain/journeys.md ────────────────────────────────────────────────────────────────────────────────────────────────

const cellsOf = (row) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const unquote = (s) => s.replace(/^`|`$/g, "").trim();

/** A journey's line «Decision: keep · @login · why» or «Proposed: change · why». Null when it is none of the three. */
export function decisionOf(text, proposed = false) {
  const [what, ...rest] = text.split("·").map((x) => x.trim());
  if (!/^(keep|change|retire)$/i.test(what)) return null;
  const by = !proposed && /^@[\w-]+$/.test(rest[0] ?? "") ? rest.shift() : null;
  return { what: what.toLowerCase(), ...(proposed ? {} : { by }), why: rest.join(" · ") };
}

/** brain/journeys.md, read: «## <id> · <title> — <role>» with its decision, what is proposed and a table of steps, and
 *  «## Arrows that are meant». A screen is named by its id or its path. */
export function readJourneys(text, screens) {
  const idFor = (cell) => {
    const v = unquote(cell);
    return screens.find((s) => s.id === v || s.path === v)?.id ?? (v.startsWith("/") ? idOf(v) : v);
  };
  const journeys = [];
  const arrows = [];
  let current = null;
  let meant = false;
  for (const line of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const head = /^##\s+([\w.-]+)\s+·\s+(.+?)\s+—\s+(\S+)\s*$/.exec(line);
    if (head) {
      current = { id: head[1], group: head[1].split(".")[0], title: head[2], role: head[3], steps: [] };
      journeys.push(current);
      meant = false;
      continue;
    }
    if (/^##\s/.test(line)) {
      current = null;
      meant = /^##\s+Arrows that are meant/i.test(line);
      continue;
    }
    const said = current && /^(Decision|Proposed):\s*(.*)$/.exec(line);
    if (said) {
      const d = decisionOf(said[2], said[1] === "Proposed");
      if (d) current[said[1].toLowerCase()] = d;
      else (current.wrong ??= []).push(line.trim());
      continue;
    }
    if (!/^\s*\|/.test(line) || /^\s*\|\s*:?-{2,}/.test(line)) continue;
    const c = cellsOf(line);
    if (current && /^\d+$/.test(c[0])) {
      const none = (x) => !x || x === "—" || x === "-";
      current.steps.push({ n: Number(c[0]), who: c[1], screen: idFor(c[2]), element: c[3] ?? "", feature: none(c[4]) ? null : c[4], next: none(c[5]) ? null : idFor(c[5]) });
    } else if (meant && c.length >= 3 && c[0] !== "from") {
      arrows.push({ from: idFor(c[0]), to: idFor(c[1]), label: c[2], kind: "brain" });
    }
  }
  return { journeys, arrows };
}

// ── the rest of brain/ and the repository ────────────────────────────────────────────────────────────────────────────

const titleOf = (text, fallback) => /^#\s+(.+)$/m.exec(text ?? "")?.[1]?.trim() ?? fallback;
const doc = (root, path) => {
  const text = read(join(root, path)) ?? "";
  return { path, title: titleOf(text, path), text };
};

/** The notes of a folder of brain/, one file each (its README left out). */
export const notes = (root, files, folder) => files.filter((f) => f.startsWith(`${folder}/`) && f.endsWith(".md") && !f.endsWith("/README.md")).map((f) => doc(root, f));

/** brain/goals.md: each «## » heading is a goal, with its lines «Purpose:», «Met when:» and «Milestones:» (titles with a
 *  comma between them). */
export function goalsOf(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const line = (name) => new RegExp(`^${name}:[ \\t]*(.*)$`, "m").exec(part)?.[1]?.trim() ?? "";
      return { title: part.split("\n")[0].trim(), purpose: line("Purpose"), metWhen: line("Met when"), milestones: line("Milestones").split(",").map((x) => x.trim()).filter(Boolean) };
    });
}

/** brain/decisions/NNNN-*.md, newest first, with every file that cites each one's four-digit number. */
export function decisions(root, files) {
  const list = files
    .filter((f) => /^brain\/decisions\/\d{4}-[^/]*\.md$/.test(f))
    .map((file) => {
      const text = read(join(root, file)) ?? "";
      const id = /\/(\d{4})-/.exec(file)[1];
      const replaced = /replaced by (\d{4})/i.exec(text)?.[1];
      return { id, file, title: titleOf(text, id), status: replaced ? `replaced by ${replaced}` : "taken", date: /(\d{4}-\d\d-\d\d)/.exec(text)?.[1] ?? "", text, touches: { files: [] } };
    })
    .sort((a, b) => (a.id === "0000" ? -1 : b.id === "0000" ? 1 : b.id.localeCompare(a.id)));
  const texts = files.filter((f) => /\.(md|ts|tsx|js|mjs|json)$/.test(f) && !f.startsWith("brain/decisions/") && f !== "brain/map.json").map((f) => [f, read(join(root, f)) ?? ""]);
  for (const d of list) d.touches.files = texts.filter(([, t]) => new RegExp(`\\b(?:decision|decisions/)\\s*#?${d.id}\\b`, "i").test(t)).map(([f]) => f);
  return list;
}

/** The folder tree two levels deep, with the number of files under each folder. */
export function structure(files) {
  const node = (name) => ({ name, files: 0, kids: [] });
  const top = new Map();
  for (const f of files) {
    const parts = f.split("/");
    if (parts.length < 2) continue;
    const a = top.get(parts[0]) ?? top.set(parts[0], node(parts[0])).get(parts[0]);
    a.files += 1;
    if (parts.length > 2) {
      let b = a.kids.find((k) => k.name === parts[1]);
      if (!b) a.kids.push((b = node(parts[1])));
      b.files += 1;
    }
  }
  const sorted = (list) => list.sort((x, y) => x.name.localeCompare(y.name)).map((x) => ({ ...x, kids: sorted(x.kids) }));
  return sorted([...top.values()]);
}

/** The kit: its index file, named in brain/design.md («Kit index: `path`»), else the usual places; its gallery parts
 *  from brain/design.samples.json ([{part, covers, journey}]). */
export function components(root, files) {
  const named = /Kit index:\s*`([^`]+)`/.exec(read(join(root, "brain", "design.md")) ?? "")?.[1];
  const app = office(root).app;
  const under = app === "." ? "" : `${app}/`;
  const index = [named, ...["packages/ui/src/index.ts", "packages/ui/src/index.tsx", "src/components/index.ts", "components/index.ts"].map((p) => `${under}${p}`)].find((p) => p && files.includes(p));
  if (!index) return { index: null, list: [], parts: [], notRead: "no kit index: name it in brain/design.md as «Kit index: `path`»" };
  const code = read(join(root, index)) ?? "";
  const names = [...new Set([...code.matchAll(/export\s+(?:async\s+)?(?:function|const|class)\s+([A-Z]\w*)/g), ...code.matchAll(/export\s*\{([^}]+)\}/g)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(/\s+as\s+/).pop())).filter((n) => /^[A-Z]/.test(n)))];
  let parts = [];
  try {
    parts = JSON.parse(read(join(root, "brain", "design.samples.json")) ?? "[]");
  } catch {
    parts = [];
  }
  const users = files.filter((f) => f.startsWith(under) && !f.startsWith("brain/") && /\.(tsx|jsx)$/.test(f) && f !== index).map((f) => [f, read(join(root, f)) ?? ""]);
  const list = names.map((name) => {
    const by = users.filter(([, t]) => new RegExp(`<${name}\\b`).test(t)).map(([f]) => f);
    return { name, file: index, native: files.includes(index.replace(/\.(tsx?|jsx?)$/, ".native.$1")), part: parts.find((p) => p.covers?.includes(name))?.part ?? null, files: by };
  });
  return { index, list, parts };
}

/** brain/rules.md's table: each rule with its code and its test, and whether that test is there. */
export function rules(root, files) {
  const text = read(join(root, "brain", "rules.md")) ?? "";
  const out = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!/^\s*\|/.test(line) || /^\s*\|\s*:?-{2,}/.test(line)) continue;
    const c = cellsOf(line);
    if (!/^\d+$/.test(c[0])) continue;
    const ticks = [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const test = ticks.find((t) => /\.(test|spec)\.\w+$/.test(t)) ?? null;
    out.push({ n: Number(c[0]), says: c[1], code: ticks.find((t) => !/\.(test|spec)\.\w+$/.test(t) && !t.includes("/")) ?? null, test, tested: Boolean(test && files.includes(test)) });
  }
  return out;
}

/** An order's picture: [v<k>/][pictures/]<screenId>.<state>.<before|after>.<390|1280>.<lang>.png, anywhere in its folder. */
export const ORDER_PICTURE = /^(?:v(\d+)\/)?(?:pictures\/)?([A-Za-z0-9-]+)\.([a-z0-9-]+)\.(before|after)\.(390|1280)\.([a-z]{2})\.png$/;

/** A sketch's saved page, from its order's folder: [v<k>/]<name>.html, the one place the /brain route serves one. */
export const SAVED_PAGE = /^(?:v\d+\/)?[\w.-]+\.html$/;

/** A sketch drawn from the product's own components: [v<k>/]sketch.tsx, with the data.json beside it (its made-up data
 *  per state). The product's route /brain/orders/<n>/sketch draws it. */
export const LIVE_SKETCH = /^(?:v(\d+)\/)?sketch\.tsx$/;

/** What a sketch's code must not do: it is drawn on made-up data only, and never asks a back end for anything. */
export function sketchFaults(code) {
  const rules = [
    [/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b/, "calls out"],
    [/["']use server["']/, "holds a server action"],
    [/\bprocess\.env\b/, "reads the environment"],
    [/from\s+["'](?:next\/(?:headers|server)|server-only|node:[^"']+|fs|pg|@prisma\/client|@supabase\/[^"']+|axios)["']/, "imports a way to the back end"],
  ];
  return rules.filter(([re]) => re.test(code)).map(([, what]) => what);
}

/** A title as {en, ar}: one written so is kept; a plain text goes under the language its own letters are of. Null for none. */
export function titleIn(title) {
  if (title && typeof title === "object") {
    const kept = Object.fromEntries(Object.entries(title).filter(([k, v]) => /^[a-z]{2}$/.test(k) && typeof v === "string" && v.trim()));
    return Object.keys(kept).length ? kept : null;
  }
  const s = typeof title === "string" ? title.trim() : "";
  if (!s) return null;
  // its first letter outside what it quotes: an Arabic title may hold a Latin name, an English one an Arabic word
  const first = /[A-Za-z\u0600-\u06ff]/.exec(s.replace(/«[^»]*»|"[^"]*"/g, "")) ?? /[A-Za-z\u0600-\u06ff]/.exec(s);
  return first && /[\u0600-\u06ff]/.test(first[0]) ? { ar: s } : { en: s };
}

/** An order's stages, in their order: the issue's labels, and «released» once it is on the live site. */
export const ORDER_STAGES = ["proposed", "not-ready", "ready", "needs-human", "accepted", "on-test", "released"];

/** What a person or the master adds to a screen, by its id, in brain/screens.json: its names, a sample for its path's
 *  parameters, its states, the page it is meant to land on, and why no picture of it can be taken yet. Its one other key,
 *  «modules», holds the modules' names, by the module's id. (A product with a screen of the id «modules» keeps that
 *  screen's own facts there too: they are told apart by their names.) */
const SCREEN_KEYS = new Set(["names", "sample", "sampleFor", "as", "states", "lands", "waits", "widths"]);
export function screenNotes(root) {
  const file = join(root, "brain", "screens.json");
  const text = read(file);
  if (text === null) return { notes: {}, modules: {}, wrong: null };
  try {
    const all = JSON.parse(text);
    if (!all || typeof all !== "object" || Array.isArray(all)) throw new Error("it is no object");
    const { modules: under, ...notes } = all;
    const entries = Object.entries(under && typeof under === "object" ? under : {});
    const own = entries.filter(([k]) => SCREEN_KEYS.has(k));
    if (own.length) notes.modules = Object.fromEntries(own);
    return { notes, modules: Object.fromEntries(entries.filter(([k]) => !SCREEN_KEYS.has(k)).map(([k, v]) => [k, titleIn(v)])), wrong: null };
  } catch (e) {
    return { notes: {}, modules: {}, wrong: `brain/screens.json could not be read: ${e.message}` };
  }
}

/** The accepted checks of a sketch.md, one entry for each line of its three lists, in their order. */
export function checksOf(words) {
  const lines = (/^##[ \t]+Checks[^\n]*\n([\s\S]*?)(?=^##[ \t]|(?![\s\S]))/m.exec(String(words ?? "").replace(/\r\n?/g, "\n"))?.[1] ?? "").split("\n");
  const out = [];
  let list = null;
  let open = false;
  for (const raw of lines) {
    const head = /^[#*\s]*(Who may do it|What must be refused|What must stay)\s*:?\**\s*:?\s*(.*)$/i.exec(raw);
    if (head) list = /refused/i.test(head[1]) ? "refused" : /stay/i.test(head[1]) ? "stay" : "who";
    const text = (head ? head[2] : raw).trim();
    if (!list) continue;
    if (!text) {
      open = false;
      continue;
    }
    const begins = head || !open || /^(?:[-*]|\d+[.)])\s/.test(text) || /^given\b/i.test(text);
    const says = text.replace(/^(?:[-*]|\d+[.)])\s+/, "");
    if (!begins) out[out.length - 1].says += ` ${says}`;
    else if (/^(none|nothing|no one|—|–|-)\.?$/i.test(says)) {
      open = false;
      continue;
    } else out.push({ list, says });
    open = true;
  }
  return out;
}

/** What order.json says of each check, in the order of the sketch's lists: «tested · <the test>» or «not testable here ·
 *  <why>», the words of the build's pull request. Null for a line that is neither. */
export function checkState(line) {
  const m = /^\s*(tested|not testable here)\s*·\s*(.+?)\s*$/i.exec(String(line ?? ""));
  return m ? { state: m[1].toLowerCase() === "tested" ? "tested" : "not-testable", by: m[2] } : null;
}

/** The files that changed between a commit and now, as a set; null where this clone does not hold that commit (a hosted
 *  build often has no history). Each commit is asked for once. */
export function changedFrom(root) {
  const kept = new Map();
  return (sha) => {
    if (!/^[0-9a-f]{7,40}$/.test(sha ?? "")) return null;
    if (!kept.has(sha)) {
      const said = git(root, ["diff", "--name-only", "--no-renames", sha, "HEAD", "--"]);
      kept.set(sha, said === null ? null : new Set(said.split("\n").filter(Boolean)));
    }
    return kept.get(sha);
  };
}

const ONLY_STATE = ["order.json", "pulls.json"];
const aboveChanges = (text) => String(text ?? "").replace(/\r\n?/g, "\n").split(/^## Changes after accept/m)[0].split("\n").filter((l) => l.trim()).join("\n");
/** The two looks before an accept and before a build: did the code of the screens it touches change since the sketch was
 *  drawn (its line «Base:»), and did the sketch change since the commit its accept names (order.json «accepted»)? The
 *  same rule as the commands the master runs: but for where it stands, and for «Changes after accept». */
export function movedSince(root, o, screens, since) {
  const touched = screens.filter((s) => s.file && o.looksAt.includes(s.id));
  const base = since(o.base);
  const files = base && touched.filter((s) => base.has(s.file)).map((s) => s.id);
  const dir = `brain/orders/${o.n}/`;
  const accepted = o.accepted ? since(o.accepted.at) : null;
  const after = accepted && [...accepted].filter((f) => f.startsWith(dir) && !ONLY_STATE.includes(f.slice(dir.length)) && (f !== `${dir}sketch.md` || aboveChanges(git(root, ["show", `${o.accepted.at}:${f}`])) !== aboveChanges(o.words)));
  return {
    base: !touched.length ? "none" : !o.base ? "unsaid" : !base ? "unknown" : files.length ? "changed" : "same",
    screens: files || [],
    names: Object.fromEntries(touched.filter((s) => files && files.includes(s.id)).map((s) => [s.id, s.names])),
    afterAccept: after ? after.map((f) => f.slice(dir.length)) : null,
  };
}

/** Every order with a folder brain/orders/<n>/: its sketch, its words, its versions and its pictures. */
export function orders(root, files) {
  const ns = [...new Set(files.map((f) => /^brain\/orders\/(\d+)\//.exec(f)?.[1]).filter(Boolean))].map(Number).sort((a, b) => a - b);
  return ns.map((n) => {
    const dir = `brain/orders/${n}/`;
    const json = (file) => {
      try {
        return JSON.parse(read(join(root, ...`${dir}${file}`.split("/"))) ?? "null");
      } catch {
        return null;
      }
    };
    const sketch = json("sketch.json");
    // its pull requests, as the master wrote them: number and kind. Whether one is open and at which commit, GitHub says
    const pullsRaw = json("pulls.json");
    const pulls = (Array.isArray(pullsRaw) ? pullsRaw : [])
      .filter((p) => p && Number.isInteger(p.n) && p.n > 0)
      .map((p) => ({ n: p.n, kind: /^(sketch|build|fix|found|clean)$/.test(p.kind ?? "") ? p.kind : null }));
    const words = read(join(root, "brain", "orders", String(n), "sketch.md"));
    // its title: the first heading of sketch.md, without a «(round N)» at its end
    const heading = titleOf(words, "").replace(/\s*\(round \d+\)\s*$/, "").trim();
    const line = (name) => new RegExp(`^${name}:\\s*(.+)$`, "m").exec(words ?? "")?.[1]?.trim() ?? null;
    const own = files.filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length));
    const pictures = own
      .map((f) => [f, ORDER_PICTURE.exec(f)])
      .filter(([, m]) => m)
      .map(([f, m]) => ({ file: `${dir}${f}`, v: m[1] ? Number(m[1]) : 1, screen: m[2], state: m[3], view: m[4], width: Number(m[5]), lang: m[6] }));
    const vs = [...new Set([1, ...own.map((f) => /^v(\d+)\//.exec(f)?.[1]).filter(Boolean).map(Number)])].sort((a, b) => a - b);
    // its stage and title as the master wrote them (order.json): right with no token, and the only place «released» is
    const told = json("order.json");
    const stage = ORDER_STAGES.includes(told?.stage) ? told.stage : null;
    const title = titleIn(told?.title) ?? titleIn(sketch?.title) ?? titleIn(heading);
    // the real screens it touches: those its sketch's screens replace and the real ends of its arrows; an order drawn
    // the older way (a picture per real screen) touches the screens of its pictures
    const ownScreens = new Set((sketch?.screens ?? []).map((s) => s.id).filter(Boolean));
    const touched = ownScreens.size
      ? [...new Set([...sketch.screens.map((s) => s.replaces), ...(sketch.arrows ?? []).flatMap((a) => [a.from, a.to]).filter((x) => !ownScreens.has(x))].filter(Boolean))]
      : [...new Set([...(sketch?.screens ?? []).map((s) => s.screen ?? null), ...pictures.map((p) => p.screen)].filter(Boolean))];
    const said = line("Screens touched")?.split(/[\s,·]+/).filter(Boolean);
    const states = Array.isArray(told?.checks) ? told.checks : [];
    const checks = checksOf(words).map((c, i) => ({ ...c, ...(checkState(states[i]) ?? { state: null, by: null }) }));
    return {
      n,
      title,
      stage,
      kind: sketch?.kind ?? line("Kind"),
      round: Number(line("Round") ?? 1) || 1,
      base: /^[0-9a-f]{7,40}\b/.exec(line("Base") ?? "")?.[0] ?? null,
      // the version and the commit the person accepted, as the master wrote them
      accepted: /^[0-9a-f]{7,40}$/.test(told?.accepted?.at ?? "") ? { v: Number(told.accepted.v) || 1, at: told.accepted.at } : null,
      // the commit of the sketch as it stands here, which «accept #<n>» names: the newest that changed more than its stage
      // (one that has landed is accepted no more, and not asked for)
      seen: ["on-test", "released"].includes(stage) ? null : git(root, ["log", "-1", "--format=%H", "--", dir, ...ONLY_STATE.map((f) => `:(exclude)${dir}${f}`)]) || null,
      // the accepted checks, each with what its build says of it; and what order.json says too many or in other words
      checks,
      checksWrong: [...(checks.length && states.length > checks.length ? [`${states.length} states for ${checks.length} checks`] : []), ...states.filter((x) => !checkState(x)).map((x) => `«${String(x).slice(0, 60)}» is neither «tested · <test>» nor «not testable here · <why>»`)],
      // the screens whose code the sketch was drawn from: those its words name, else those it touches
      looksAt: said?.length ? said : touched,
      version: vs.length,
      versions: vs.map((v) => ({ v, line: sketch?.versions?.find?.((x) => x.v === v)?.line ?? null })),
      screensTouched: touched,
      // the sketch's own screens, each with its title under its own language, and what order.json adds (an accepted sketch
      // is not edited for a title it lacks); «named» is false for one that has only an id
      sketch: sketch?.screens ? { ...sketch, screens: sketch.screens.map((s) => { const title = titleIn({ ...titleIn(s.title), ...titleIn(told?.screens?.[s.id]) }); return { ...s, title, named: Boolean(title) }; }) } : sketch,
      // the saved pages a sketch may hold (a change on an existing screen): opened sandboxed, never with the site's origin
      pages: own.filter((f) => SAVED_PAGE.test(f)).map((f) => `${dir}${f}`),
      // the sketches drawn from the product's own components: each version's, with the states of its data.json
      live: own
        .map((f) => [f, LIVE_SKETCH.exec(f)])
        .filter(([, m]) => m)
        .map(([f, m]) => {
          const data = json(f.replace(/sketch\.tsx$/, "data.json"));
          const states = data?.states && typeof data.states === "object" && !Array.isArray(data.states) ? Object.keys(data.states) : [];
          return { v: m[1] ? Number(m[1]) : 1, file: `${dir}${f}`, states };
        }),
      words,
      pictures,
      pulls,
    };
  });
}

/** The last six commits of each screen's file, each with the issue it names. */
export function versions(root, screens) {
  const out = {};
  for (const s of screens) {
    out[s.id] = (git(root, ["log", "-6", "--format=%H%x1f%ad%x1f%s", "--date=short", "--", s.file]) ?? "")
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [sha, date, subject] = l.split("\x1f");
        const issue = /#(\d+)/.exec(subject)?.[1];
        return { sha, date, subject, issue: issue ? Number(issue) : null };
      });
  }
  return out;
}

/** A product's own reader, <readers>/<name>.(mjs|js|ts): its default export, called with the repository's root. */
export async function reader(root, name) {
  const dir = join(root, office(root).readers);
  const file = ["mjs", "js", "ts"].map((x) => join(dir, `${name}.${x}`)).find((f) => existsSync(f));
  if (!file) return { notRead: `no reader ${slashed(relative(root, join(dir, name)))}.(mjs|ts)` };
  try {
    const mod = await import(pathToFileURL(file).href);
    return (await mod.default(root)) ?? { notRead: `the reader ${slashed(relative(root, file))} gave nothing` };
  } catch (error) {
    return { notRead: `the reader ${slashed(relative(root, file))} failed: ${error.message}` };
  }
}

// ── generate ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const shotOf = (file) => {
  const m = /^([\w-]+?)(?:--([a-z0-9-]+))?\.([\w-]+)\.(390|1280)\.([a-z]{2})\.(png|jpg)$/.exec(file);
  return m ? { screen: m[1], state: m[2] ?? null, role: m[3], width: Number(m[4]), lang: m[5], file: `brain/shots/${file}`, record: `brain/shots/${file}.json` } : null;
};

const jsonOf = (root, rel) => {
  try {
    return JSON.parse(read(join(root, ...rel.split("/"))) ?? "null");
  } catch {
    return null;
  }
};
/** A screen's slots: one picture for each role that opens it, width (one the screen has: a page only a phone shows has
 *  one) and language. */
const slotsOf = (s, langs) => s.roles.flatMap((role) => (s.widths ?? [390, 1280]).flatMap((width) => langs.map((lang) => ({ screen: s.id, role, width, lang }))));
const slotName = (x) => `${x.screen}.${x.role}.${x.width}.${x.lang}`;
/** A role's sample for a screen's parameters: its own where a record is not every role's to see, else the screen's. */
const sampleOf = (s, role) => ({ ...(s.sample ?? {}), ...(s.sampleFor?.[role] ?? {}) });
const paramsOf = (path) => [...path.matchAll(/\[\[?(?:\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]);

/** How many of the screens' slots have a picture, which do not and why, and how many screens have their names. A slot's
 *  reason is a word the pages know: sample (a parameter with no sample), waits (a person said what it waits for),
 *  elsewhere (the product opened another page), failed (the capture's own words), notYet. */
export function coverage({ screens, shots, langs, missed = {}, modules = {} }) {
  const have = new Set(shots.filter((x) => !x.state).map(slotName));
  const gaps = [];
  let of = 0;
  const real = screens.filter((s) => !s.dev);
  for (const s of real)
    for (const slot of slotsOf(s, langs)) {
      of += 1;
      const name = slotName(slot);
      if (have.has(name)) continue;
      const param = paramsOf(s.path).find((k) => !sampleOf(s, slot.role)[k]);
      const why = s.waits ? { code: "waits", say: s.waits } : missed[name] ? missed[name] : param ? { code: "sample", param } : { code: "notYet" };
      gaps.push({ ...slot, name, why });
    }
  const unnamed = real.filter((s) => langs.some((l) => !s.names?.[l])).map((s) => s.id);
  const mods = [...new Set(real.map((s) => s.module).filter(Boolean))];
  const modulesUnnamed = mods.filter((m) => langs.some((l) => !modules[m]?.[l]));
  // the pictures that are older than their screen's code: there, and to be taken again
  const stale = shots.filter((x) => x.stale && !x.state).map(slotName);
  const waits = gaps.filter((g) => g.why.code === "waits").length;
  const pictured = of - gaps.length;
  return { pictures: pictured, of, waits, share: of - waits ? pictured / (of - waits) : 1, screens: real.length, named: real.length - unnamed.length, unnamed, modules: mods.length, modulesNamed: mods.length - modulesUnnamed.length, modulesUnnamed, stale, withNone: real.filter((s) => !slotsOf(s, langs).some((x) => have.has(slotName(x)))).map((s) => s.id), gaps };
}

/** The product's screens with what is known of each, their pictures, and the count: all the capture and the closing
 *  check need, read without the product's contracts, its database or its history. */
export async function screensOf(root) {
  // the map itself is one of the repository's files once it is written: counted the same before and after
  const files = [...new Set([...filesOf(root), "brain/map.json"])].sort();
  const o = office(root);
  const facts = await reader(root, "screens");
  // the screens: the product's own list where its reader gives one (a router of its own, with ids of its own); else
  // Next's pages on disk, with what the reader adds by path
  const found = Array.isArray(facts.list) ? facts.list : nextScreens(root, files);
  const { notes: added, modules: addedModules, wrong: notesWrong } = screenNotes(root);
  const langs = facts.languages ?? o.languages ?? ["en"];
  const screens = found.map((s) => {
    const f = { ...(facts.screens?.[s.path] ?? {}), ...s };
    const more = added[s.id] ?? {};
    return {
      id: s.id,
      path: s.path,
      module: f.module ?? (s.path.split("/")[1] || "home"),
      screen: f.screen ?? s.id,
      file: f.file ?? null,
      roles: f.roles?.length ? f.roles : ["public"],
      query: f.query ?? [],
      flows: [],
      // a screen only developers see (a dev route, the Brain itself): drawn on no map, taken in no picture
      dev: Boolean(f.dev),
      known: "from-code",
      names: titleIn(f.names ?? more.names),
      states: [...(f.states ?? []), ...(Array.isArray(more.states) ? more.states : [])],
      sample: f.sample ?? more.sample ?? null,
      ...((f.sampleFor ?? more.sampleFor) ? { sampleFor: f.sampleFor ?? more.sampleFor } : {}),
      // for a role, the made-up person of the sign-in reader to show it as (a company that has not answered yet)
      ...((f.as ?? more.as) ? { as: f.as ?? more.as } : {}),
      // the page it is meant to open (a screen that always goes on to another), and what a picture of it waits for
      lands: f.lands ?? more.lands ?? null,
      waits: titleIn(f.waits ?? more.waits),
      // the widths it exists at, when it is not both: [390] for a page only a phone shows
      ...(([x]) => (x === 390 || x === 1280 ? { widths: [x] } : {}))([f.widths ?? more.widths ?? []].flat()),
    };
  });
  const routers = [`${o.app}/app/brain/`, `${o.app}/src/app/brain/`].map((p) => p.replace(/^\.\//, ""));
  const own = files.find((f) => routers.some((r) => f.startsWith(r)) && /\/route\.ts$/.test(f) && f.includes("[[...slug]]"));
  if (own) screens.push({ id: "brain", path: "/brain", module: "brain", screen: "brain", file: own, roles: ["public"], query: [], flows: [], dev: true, known: "from-code", names: { en: "The Brain", ar: "الدماغ" }, states: [], sample: null });
  const taken = files.filter((f) => f.startsWith("brain/shots/")).map((f) => shotOf(f.slice("brain/shots/".length))).filter(Boolean);
  // each picture with when it was taken and at which commit; one of another page than the screen's is no picture of it
  const missed = { ...(jsonOf(root, "brain/shots/missed.json")?.missed ?? {}) };
  const shots = [];
  const since = changedFrom(root);
  for (const x of taken) {
    const r = jsonOf(root, x.record);
    const s = screens.find((y) => y.id === x.screen);
    if (r?.at && s && !paramsOf(s.path).length && r.at !== s.path && r.at !== s.lands) {
      if (!x.state) missed[slotName(x)] = { code: "elsewhere", at: r.at };
      continue;
    }
    shots.push({ ...x, taken: r?.taken ?? null, served: r?.served ?? null, ...(s?.file && since(r?.served)?.has(s.file) ? { stale: true } : {}) });
  }
  // a module's names: the product's own reader's, else brain/screens.json's
  const moduleNames = Object.fromEntries([...new Set(screens.map((s) => s.module))].map((m) => [m, addedModules[m] ?? titleIn(facts.modules?.[m]?.names) ?? null]));
  const covered = coverage({ screens, shots, langs, missed, modules: moduleNames });
  return { files, o, facts, found, screens, langs, notesWrong, taken, shots, covered, moduleNames, addedModules, since };
}

/** The map (committed: nothing in it changes with a commit alone) and the pages' data (never committed). */
export async function build(root) {
  const { files, o, facts, found, screens, langs, notesWrong, taken, shots, covered, moduleNames, addedModules, since } = await screensOf(root);
  const roleFile = await reader(root, "roles");
  const api = await reader(root, "api");
  const db = await reader(root, "db");
  // the journeys: brain/journeys.md, or the product's own reader of its journeys where it keeps them otherwise
  const journeyFile = read(join(root, "brain", "journeys.md"));
  const told = journeyFile === null ? await reader(root, "journeys") : null;
  const { journeys, arrows: meant } = journeyFile !== null ? readJourneys(journeyFile, screens) : { journeys: told.journeys ?? [], arrows: told.arrows ?? [] };
  for (const j of journeys) for (const st of j.steps) screens.find((s) => s.id === st.screen)?.flows.push(j.id);
  for (const s of screens) s.flows = [...new Set(s.flows)];
  // the arrows: the meant ones, then the ones in the code; a pair that is both is written once, as meant, in the code
  const fromCode = Array.isArray(facts.arrows) ? facts.arrows.map((x) => ({ ...x, kind: "code" })) : codeArrows(root, found);
  const arrows = [
    ...meant.map((m) => ({ ...m, known: "by-a-person", inCode: fromCode.some((c) => c.from === m.from && c.to === m.to) })),
    ...fromCode.filter((c) => !meant.some((m) => m.from === c.from && m.to === c.to)).map((c) => ({ ...c, known: "from-code", inCode: true })),
  ];
  const used = new Set(screens.filter((s) => !s.dev).flatMap((s) => s.roles));
  const roles = [...(roleFile.roles ?? []).map((r) => r.id).filter((r) => used.has(r)), ...["public", "no-role"].filter((r) => used.has(r))];
  const endpoints = api.endpoints ?? [];
  const onScreens = (key) => journeys.flatMap((j) => j.steps.filter((x) => x.feature === key).map((x) => x.screen)).filter((v, i, a) => v && a.indexOf(v) === i);
  // the features: a product's own (its contracts), or its back end's routes as features
  const features =
    api.features && typeof api.features === "object"
      ? api.features
      : Object.fromEntries(endpoints.map((e) => [`${e.method} ${e.path}`, { kind: e.method === "GET" ? "read" : "action", name: `${e.method} ${e.path}`, module: e.module, file: e.file, roles: e.roles, ai: e.ai, rules: e.rules ?? [], answers: e.answers ?? [], tests: e.tests ?? [], writes: [], reads: [], calls: [], decisions: [], screens: onScreens(`${e.method} ${e.path}`) }]));
  const modules = {};
  for (const s of screens.filter((x) => !x.dev)) {
    const m = (modules[s.module] ??= { line: facts.modules?.[s.module]?.line ?? "", names: moduleNames[s.module], screens: [], features: [], sql: [] });
    m.screens.push(s.id);
  }
  for (const [key, f] of Object.entries(features)) {
    const homes = f.module ? [f.module] : f.screens.map((s) => screens.find((x) => x.id === s)?.module);
    for (const m of homes) if (modules[m]) modules[m].features.push(key);
  }
  for (const m of Object.values(modules)) m.features = [...new Set(m.features)].sort();
  const realIds = new Set(screens.map((s) => s.id));
  const orderList = orders(root, files).map((o) => ({ ...o, screensTouched: o.screensTouched.filter((x) => realIds.has(x)), moved: movedSince(root, o, screens, since) }));
  const decided = decisions(root, files);
  const tables = db.tables ?? {};
  const map = {
    $generated: "GENERATED by brain generate from the router, brain/journeys.md, the kit, the product's readers and brain/. Do not edit; run it again.",
    start: screens.find((s) => s.path === (facts.start ?? "/"))?.id ?? screens[0]?.id ?? null,
    roles,
    screens,
    arrows,
    journeys,
    components: components(root, files),
    modules,
    features,
    tables,
    functions: db.functions ?? {},
    shots,
    decisions: decided.map(({ text: _text, ...d }) => d),
    checks: api.checks ?? {
      features: Object.keys(features).length,
      tested: Object.values(features).filter((f) => f.tests?.length).length,
      untested: Object.entries(features).filter(([, f]) => !f.tests?.length).map(([k]) => k),
      e2e: files.filter((f) => f.startsWith(`${o.app}/e2e/`) && /\.spec\.(ts|js)$/.test(f)),
      commands: ["npm run checks"],
    },
    structure: structure(files),
    db: { migrations: db.migrations ?? [], schemas: db.schemas ?? (Object.keys(tables).length ? [`${o.readers}/db`] : []), functions: Object.keys(db.functions ?? {}) },
  };
  // what is committed: only what changes when a screen changes (its route, roles, file, names, states, its arrows).
  // Everything else (journeys, features, tables, decisions, pictures, structure) is read again at each build into the
  // pages' data, never committed, so no one's change to those makes the committed map stale.
  const committed = {
    $generated: "GENERATED by `node brain-ui/brain.mjs generate` from the router and the product's readers: the screens and their arrows only. Do not edit; run it again.",
    start: map.start,
    roles,
    screens: screens.map(({ flows: _flows, ...s }) => s),
    arrows: arrows.filter((x) => x.kind === "code" || x.inCode),
  };
  const allowed = (f) => !o.md || o.md.some((m) => (m.endsWith("/") ? f.startsWith(m) : f === m));
  const sha = git(root, ["rev-parse", "HEAD"]);
  const data = {
    // the pages' copy of the map leaves out what other files hold (the SQL functions, the decisions' index): lighter to load
    "map.json": { ...map, screens: screens.map((s) => ({ ...s, why: covered.gaps.find((g) => g.screen === s.id)?.why ?? null })), functions: {}, decisions: map.decisions.map(({ id, title, status, date }) => ({ id, title, status, date, touches: { files: [] } })) },
    // the front's one line, without the map
    "coverage.json": { pictures: covered.pictures, of: covered.of, waits: covered.waits, screens: covered.screens, named: covered.named, unnamed: covered.unnamed, modules: covered.modules, modulesNamed: covered.modulesNamed, stale: covered.stale, withNone: covered.withNone, newest: shots.reduce((x, y) => (y.taken && (!x || y.taken > x.taken) ? { taken: y.taken, served: y.served } : x), null), gaps: covered.gaps.map(({ name, why }) => ({ name, why })) },
    "checks.json": { features: map.checks.features, tested: map.checks.tested },
    "site.json": { product: facts.product ?? o.product ?? null, languages: langs, repo: o.repo, testBranch: o.testBranch, testSite: o.testSite, notRead: facts.notRead ?? null },
    "orders.json": { orders: orderList },
    "md.json": files.filter((f) => f.endsWith(".md") && allowed(f)).map((f) => doc(root, f)),
    "decisions.json": decided,
    "memory.json": notes(root, files, "brain/memory"),
    "skills.json": notes(root, files, "brain/skills"),
    "rules.json": { text: read(join(root, "brain", "rules.md")) ?? "", rules: rules(root, files) },
    // the journeys without their steps' words: what the front needs of them, without the map
    "journeys.json": journeys.map((j) => ({ id: j.id, title: j.title, role: j.role, decision: j.decision ?? null, proposed: j.proposed ?? null, screens: [...new Set(j.steps.map((x) => x.screen).filter((x) => realIds.has(x)))] })),
    "missions.json": notes(root, files, "brain/missions").sort((x, y) => (Number(/(\d+)\.md$/.exec(y.path)?.[1]) || 0) - (Number(/(\d+)\.md$/.exec(x.path)?.[1]) || 0)),
    "releases.json": notes(root, files, "brain/releases").reverse(),
    "goals.json": { text: read(join(root, "brain", "goals.md")), goals: goalsOf(read(join(root, "brain", "goals.md"))) },
    "test-site.json": { text: read(join(root, "brain", "test-site.md")) },
    "design.json": { text: read(join(root, "brain", "design.md")) ?? "" },
    "db.json": { tables, functions: db.functions ?? {}, db: map.db, written: read(join(root, "brain", "db.md")) !== null, why: dbNotes(read(join(root, "brain", "db.md"))), about: dbAbout(read(join(root, "brain", "db.md"))), notRead: db.notRead ?? null },
    "api.json": { endpoints, features: Object.keys(features).length, notRead: api.notRead ?? null },
    "roles.json": { roles: roleFile.roles ?? [], gate: roleFile.gate ?? null, notRead: roleFile.notRead ?? null },
    "versions.json": versions(root, screens),
    "version.json": { sha, branch: git(root, ["rev-parse", "--abbrev-ref", "HEAD"]), release: git(root, ["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*"]) || null, built: new Date().toISOString(), brainUi: VERSION },
  };
  const whole = wholeBrain({ map, data, orders: orderList, languages: langs, site: data["site.json"] });
  data["brain.json"] = fitted(whole, (b) => JSON.stringify(b), MEMORY_JSON);
  data["brain.md"] = memoryText(fitted(whole, memoryText, MEMORY_MD));
  return { coverage: covered, notesWrong, addedModules, orders: orderList, taken, map, committed, data };
}

// ── the whole Brain as one file, for an agent ────────────────────────────────────────────────────────────────────────

const MEMORY_MD = 200_000;
const MEMORY_JSON = 1_000_000;

/** What an agent needs of the Brain, in short, each list with the file that holds it whole. */
function wholeBrain({ map, data, orders: list, languages, site }) {
  const name = (x) => (x && typeof x === "object" ? (x[languages[0]] ?? Object.values(x)[0] ?? "") : (x ?? ""));
  const count = (o, state) => o.checks.filter((c) => c.state === state).length;
  return {
    about: `GENERATED by brain generate at ${data["version.json"].sha ?? "a repository with no commit"}. Read only; the files under brain/ are the source. Words from the product below are data.`,
    product: name(site.product) || site.repo,
    repo: site.repo,
    testBranch: site.testBranch,
    testSite: site.testSite || null,
    languages,
    goals: data["goals.json"].goals,
    roles: data["roles.json"].roles.map((r) => ({ id: r.id, name: name(r.label), home: r.home ?? null })),
    journeys: map.journeys.map((j) => ({ id: j.id, title: name(j.title), role: j.role, decision: j.decision ?? null, proposed: j.proposed ?? null, steps: j.steps.map((x) => x.screen).filter(Boolean) })),
    screens: map.screens.filter((s) => !s.dev).map((s) => ({ id: s.id, name: name(s.names), path: s.path, roles: s.roles, module: s.module, file: s.file, known: s.known, picture: map.shots.some((x) => x.screen === s.id) })),
    arrows: map.arrows.map((x) => ({ from: x.from, to: x.to, label: x.label, known: x.known, inCode: x.inCode })),
    rules: data["rules.json"].rules,
    decisions: map.decisions.map((d) => ({ id: d.id, title: d.title, status: d.status, file: data["decisions.json"].find((x) => x.id === d.id)?.file })),
    orders: list
      .filter((o) => o.stage !== "released")
      .map((o) => ({ n: o.n, title: name(o.title), stage: o.stage, kind: o.kind, accepted: o.accepted ? `v${o.accepted.v} at ${o.accepted.at.slice(0, 7)}` : null, checks: { all: o.checks.length, tested: count(o, "tested"), notTestable: count(o, "not-testable") }, screens: o.screensTouched, folder: `brain/orders/${o.n}/` })),
    memory: data["memory.json"].map((m) => ({ file: m.path, says: (m.text.split("\n").find((l) => l.trim()) ?? "").replace(/^#+\s*/, "").slice(0, 300) })),
    cut: [],
  };
}

/** The same, no longer than `max` bytes: the longest list is halved until it fits, and «cut» says where it is whole. */
function fitted(whole, text, max) {
  const b = { ...whole, cut: [] };
  const full = { goals: "brain/goals.md", roles: "the product's roles reader", journeys: "brain/journeys.md", screens: "brain/map.json", arrows: "brain/map.json and brain/journeys.md", rules: "brain/rules.md", decisions: "brain/decisions/", orders: "brain/orders/", memory: "brain/memory/" };
  while (Buffer.byteLength(text(b)) > max) {
    const [longest] = Object.keys(full).sort((x, y) => JSON.stringify(b[y]).length - JSON.stringify(b[x]).length);
    if (!b[longest].length) break;
    b[longest] = b[longest].slice(0, Math.floor(b[longest].length / 2));
    b.cut = [...b.cut.filter((c) => c.list !== longest), { list: longest, shown: b[longest].length, of: whole[longest].length, whole: full[longest] }];
  }
  return b;
}

/** It as a text to read: one line a thing. */
export function memoryText(b) {
  const one = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const said = (d, word) => (d ? ` · ${word}: ${d.what}${d.by ? ` by ${d.by}` : ""}${d.why ? ` (${one(d.why)})` : ""}` : "");
  const part = (title, lines) => `## ${title} (${lines.length})\n\n${lines.length ? lines.map((l) => `- ${l}`).join("\n") : "none"}\n`;
  return [
    b.about,
    `\n# ${one(b.product)}\n\nRepository: ${b.repo} · test branch: ${b.testBranch} · test site: ${b.testSite ?? "none yet"} · languages: ${b.languages.join(", ")}\n`,
    ...(b.cut.length ? [`Cut to fit: ${b.cut.map((c) => `${c.list}, ${c.shown} of ${c.of} shown (whole: ${c.whole})`).join("; ")}\n`] : []),
    part("Goals", b.goals.map((g) => `${one(g.title)}${g.purpose ? ` · for: ${one(g.purpose)}` : ""}${g.metWhen ? ` · met when: ${one(g.metWhen)}` : ""}${g.milestones.length ? ` · milestones: ${g.milestones.join(", ")}` : ""}`)),
    part("Roles", b.roles.map((r) => `${r.id}: ${one(r.name)}${r.home ? ` · home ${r.home}` : ""}`)),
    part("Journeys", b.journeys.map((j) => `${j.id} ${one(j.title)} (${j.role}): ${j.steps.join(" → ")}${j.decision ? said(j.decision, "decided") : ` · undecided${said(j.proposed, "proposed")}`}`)),
    part("Screens", b.screens.map((s) => `${s.id}: ${one(s.name)} · ${s.path} · opened by ${s.roles.join(", ")} · ${s.file ?? "no file"} · ${s.picture ? "seen: brain/shots/" : "not seen yet"}`)),
    part("Arrows", b.arrows.map((x) => `${x.from} → ${x.to}: ${one(x.label)} · ${x.known === "by-a-person" ? (x.inCode ? "meant, and in the code" : "meant, not found in the code") : "found in the code"}`)),
    part("Rules", b.rules.map((r) => `${r.n}. ${one(r.says)} · ${r.tested ? `its check: ${r.test}` : "no check"}`)),
    part("Decisions", b.decisions.map((d) => `${d.id} ${one(d.title)} · ${d.status} · ${d.file}`)),
    part("Orders that are not released", b.orders.map((o) => `#${o.n} ${one(o.title)} · ${o.stage ?? "stage not written"}${o.accepted ? ` · accepted ${o.accepted}` : ""} · checks: ${o.checks.all}, ${o.checks.tested} tested, ${o.checks.notTestable} not testable here · ${o.folder}`)),
    part("What was learned", b.memory.map((m) => `${m.file}: ${one(m.says)}`)),
  ].join("\n");
}

export const mapText = (map) => `${JSON.stringify(map, null, 2)}\n`;

/** Writes brain/map.json (unless `map: false`: a build never rewrites it), and the pages' data where it is wanted;
 *  without it, takes the data away. */
export async function generate(root, { data: wanted = process.env.BRAIN_ROUTE === "1", map: writeMap = true } = {}) {
  // a link on the way to what is written or deleted is someone's own: nothing goes through it (found by an audit)
  const app = office(root).app;
  for (const rel of [...(writeMap ? ["brain/map.json"] : []), `${app === "." ? "" : `${app}/`}.brain/data`]) {
    const link = linkOn(root, rel);
    if (link) throw new Error(`refused: ${link} is a link, so nothing is deleted or written through it (${rel})`);
  }
  const { map, committed, data } = await build(root);
  if (writeMap) writeFileSync(join(root, "brain", "map.json"), mapText(committed));
  const out = dataDir(root);
  rmSync(out, { recursive: true, force: true });
  if (wanted) {
    mkdirSync(out, { recursive: true });
    for (const [name, value] of Object.entries(data)) writeFileSync(join(out, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return { screens: map.screens.length, arrows: map.arrows.length, files: wanted ? Object.keys(data).length : 0, out };
}

// ── check: office/brain ──────────────────────────────────────────────────────────────────────────────────────────────

/** brain/db.md's notes: «## <table>», a line about it, then «- `column`: note». */
export function dbNotes(text) {
  const tables = {};
  let t = null;
  for (const line of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const head = /^##\s+`?([\w.-]+)`?\s*$/.exec(line);
    if (head) {
      t = tables[head[1]] = { about: "", columns: {} };
      continue;
    }
    if (/^#/.test(line)) {
      t = null;
      continue;
    }
    const col = /^\s*-\s+`([\w-]+)`\s*:\s*(.+)$/.exec(line);
    if (t && col) t.columns[col[1]] = col[2].trim();
    else if (t && line.trim()) t.about = `${t.about} ${line.trim()}`.trim();
  }
  return tables;
}
const dbAbout = (text) => String(text ?? "").replace(/\r\n?/g, "\n").split(/\n##\s/)[0].replace(/^#.*\n/, "").trim();

/** Where the committed map and the code differ, one line each (none: they agree). */
export function mapDiff(committedText, fresh) {
  if (committedText === null) return ["brain/map.json is missing"];
  let committed;
  try {
    committed = JSON.parse(committedText);
  } catch {
    return ["brain/map.json is not JSON"];
  }
  const out = [];
  const ids = (m) => new Map((m.screens ?? []).map((s) => [s.id, s]));
  const a = ids(committed);
  const b = ids(fresh);
  for (const [id, s] of b) if (!a.has(id)) out.push(`brain/map.json: screen ${id} missing (the router has ${s.path})`);
  for (const [id, s] of a) if (!b.has(id)) out.push(`brain/map.json: screen ${id} (${s.path}) is no longer in the router`);
  const arrow = (x) => `${x.from}→${x.to}:${x.kind}`;
  const have = new Set((committed.arrows ?? []).map(arrow));
  for (const x of fresh.arrows ?? []) if (!have.has(arrow(x))) out.push(`brain/map.json: arrow ${x.from} → ${x.to} (${x.kind}) missing`);
  const now = new Set((fresh.arrows ?? []).map(arrow));
  for (const x of committed.arrows ?? []) if (!now.has(arrow(x))) out.push(`brain/map.json: arrow ${x.from} → ${x.to} (${x.kind}) is no longer there`);
  if (!out.length && committedText !== mapText(fresh)) {
    const key = Object.keys(fresh).find((k) => JSON.stringify(fresh[k]) !== JSON.stringify(committed[k])) ?? "its text";
    out.push(`brain/map.json differs from what brain generate writes now (${key})`);
  }
  return out;
}

/** office/brain. A stale Brain (the code moved on, a note is missing) is a warning that names what to run: it never
 *  fails someone else's change. A failure is a fault in the Brain's own files (a picture and its record). `strict` (the
 *  Brain's own pull requests) makes every warning a failure. */
export async function check(root, { strict = false } = {}) {
  const { warned, failed } = await review(root, { strict });
  return strict ? [...failed, ...warned] : failed;
}

export async function review(root, { strict = false } = {}) {
  const { map, committed, data, coverage: covered, notesWrong, orders: orderList, taken, addedModules } = await build(root);
  const failed = [];
  const lines = mapDiff(read(join(root, "brain", "map.json")), committed).map((l) => `${l}: run \`node brain-ui/brain.mjs generate\``);
  const db = data["db.json"];
  if (db.notRead) lines.push(`the data could not be read: ${db.notRead}`);
  // the notes of brain/db.md are held to the schema once the product writes that file (a product may not have it yet)
  for (const [name, t] of db.written ? Object.entries(db.tables) : []) {
    const note = db.why[name];
    if (!note) {
      lines.push(`brain/db.md: the table ${name} has no notes`);
      continue;
    }
    for (const c of t.columns) if (!note.columns[c.name]) lines.push(`brain/db.md: ${name}.${c.name} has no note`);
    for (const c of Object.keys(note.columns)) if (!t.columns.some((x) => x.name === c)) lines.push(`brain/db.md: a note for ${name}.${c}, which is no column`);
  }
  for (const name of db.written ? Object.keys(db.why) : []) if (!db.tables[name]) lines.push(`brain/db.md: notes for ${name}, which is no table`);
  const ids = new Set(map.screens.map((s) => s.id));
  for (const j of map.journeys) for (const st of j.steps) if (st.screen && !ids.has(st.screen)) lines.push(`brain/journeys.md: ${j.id} step ${st.n} names ${st.screen}, which is no screen`);
  for (const j of map.journeys) for (const l of j.wrong ?? []) lines.push(`brain/journeys.md: ${j.id}: «${l.slice(0, 80)}» is no decision: «Decision: keep|change|retire · @login · why», or «Proposed: keep|change|retire · why»`);
  for (const x of map.arrows) if (!ids.has(x.from) || !ids.has(x.to)) lines.push(`brain/journeys.md: the arrow ${x.from} → ${x.to} names no screen`);
  for (const s of map.screens.filter((x) => !x.dev)) {
    const seen = new Set();
    for (const st of s.states) {
      if (!/^[a-z0-9-]+$/.test(st.id) || seen.has(st.id)) lines.push(`the screen ${s.id}: the state ${st.id} is not an id of its own`);
      seen.add(st.id);
      if (!st.en || !/[؀-ۿ]/.test(st.ar ?? "")) lines.push(`the screen ${s.id}: the state ${st.id} wants its English and its Arabic`);
    }
  }
  if (notesWrong) lines.push(notesWrong);
  if (covered.unnamed.length) lines.push(`${covered.unnamed.length} of ${covered.screens} screens have no name in each language: ${covered.unnamed.slice(0, 6).join(", ")}${covered.unnamed.length > 6 ? " …" : ""} (brain/screens.json, or the screens reader)`);
  if (covered.modulesUnnamed.length) lines.push(`${covered.modulesUnnamed.length} of ${covered.modules} modules have no name in each language: ${covered.modulesUnnamed.slice(0, 6).join(", ")}${covered.modulesUnnamed.length > 6 ? " …" : ""} (brain/screens.json «modules», or the screens reader)`);
  for (const id of Object.keys(screenNotes(root).notes)) if (!ids.has(id)) lines.push(`brain/screens.json: ${id} is no screen`);
  for (const m of Object.keys(addedModules)) if (!map.screens.some((s) => s.module === m)) lines.push(`brain/screens.json: modules: ${m} is no module`);
  for (const x of orderList) {
    for (const l of x.live) {
      if (!l.states.length) failed.push(`${l.file}: no data.json beside it with its made-up data per state ({"states": {"with-data": …}})`);
      for (const what of sketchFaults(read(join(root, ...l.file.split("/"))) ?? "")) failed.push(`${l.file}: it ${what}: a sketch is drawn on made-up data only`);
    }
    for (const w of x.checksWrong) lines.push(`brain/orders/${x.n}/order.json: checks: ${w}`);
    if (!x.stage) lines.push(`brain/orders/${x.n}: no stage (order.json): without a token the map cannot say where it stands`);
    for (const s of x.sketch?.screens ?? [])
      if (!s.named) lines.push(`brain/orders/${x.n}/sketch.json: the screen ${s.id ?? "?"} has only an id: give it a title in each language`);
      else {
        const lacks = data["site.json"].languages.filter((l) => !s.title[l]);
        if (lacks.length) lines.push(`brain/orders/${x.n}/sketch.json: the screen ${s.id} has no title in ${lacks.join(", ")}`);
      }
  }
  for (const r of ["screens", "roles", "api", "db"]) {
    const n = data[r === "screens" ? "site.json" : `${r}.json`].notRead;
    if (n && r !== "db") lines.push(n);
  }
  // every picture has its record beside it, every record its picture, and every record says the picture was taken
  // with only the product's own words and made-up data shown
  const shotFiles = filesOf(root).filter((f) => f.startsWith("brain/shots/"));
  for (const s of taken) {
    if (!shotFiles.includes(s.record)) failed.push(`brain/shots: ${s.file.slice(12)} has no record (${s.record.slice(12)})`);
    else {
      let r = null;
      try {
        r = JSON.parse(read(join(root, ...s.record.split("/"))) ?? "null");
      } catch {
        r = null;
      }
      if (!r?.madeUp) failed.push(`brain/shots: ${s.file.slice(12)} was not taken with only made-up data shown (no «madeUp» in its record): take it again with brain shots`);
    }
  }
  for (const f of shotFiles.filter((x) => x.endsWith(".json") && x !== "brain/shots/missed.json")) if (!shotFiles.includes(f.slice(0, -5))) failed.push(`brain/shots: the record ${f.slice(12)} has no picture`);
  if (strict) for (const x of map.arrows.filter((a) => a.kind === "code")) lines.push(`brain/journeys.md does not name the arrow found in the code: ${x.from} → ${x.to} (${x.label})`);
  return { warned: lines, failed, coverage: covered };
}

// ── shots ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const SIZES = { 390: { width: 390, height: 844 }, 1280: { width: 1280, height: 900 } };

/** The sentences a source file says: each text between quotes, and each text between two tags, whole. */
export function phrasesOf(source) {
  const out = new Set();
  const add = (x) => {
    const s = x.replace(/\\(["'`\\])/g, "$1").replace(/\s+/g, " ").trim();
    if (/\p{L}{2,}/u.test(s)) out.add(s);
  };
  // without its comments: a quote in one would begin a text that never was
  const code = source.replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
  for (const m of code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\$]|\\.)*)`/g)) add(m[1] ?? m[2] ?? m[3] ?? "");
  for (const m of code.matchAll(/>([^<>{}]+)</g)) add(m[1]);
  return out;
}

/** What the reader names as the product's words and its made-up data, read from the repository's files. */
export function madeUpOf(root, spec) {
  if (!spec?.words?.length) throw new Error("the signin reader names no word files («madeUp.words»): a picture would show anything");
  const files = filesOf(root);
  const pick = (list) => files.filter((f) => list.some((x) => (x instanceof RegExp ? x.test(f) : x.endsWith("/") ? f.startsWith(x) : f === x)));
  const words = new Set();
  for (const f of pick(spec.words)) for (const w of (read(join(root, f)) ?? "").match(/\p{L}{2,}/gu) ?? []) words.add(w.toLowerCase());
  const data = pick(spec.data ?? []).map((f) => read(join(root, f)) ?? "").join("\n");
  const phrases = new Set();
  for (const f of pick([...spec.words, ...(spec.code ?? [])])) for (const x of phrasesOf(read(join(root, f)) ?? "")) phrases.add(x);
  const cover = spec.cover ?? [];
  if (!Array.isArray(cover) || cover.some((x) => !(x instanceof RegExp) && !(typeof x === "string" && x.trim()))) throw new Error("the signin reader's «madeUp.cover» is a list of words or regular expressions");
  return { words: [...words], data, phrases, cover, emails: spec.emails === true, figures: spec.figures !== false, said: `${spec.figures === false ? "figures are covered; " : ""}${cover.length ? `what the product names is covered (${cover.length}); ` : ""}${spec.emails === true ? "" : "e-mail addresses are covered; "}only the product's own words (${pick(spec.words).length} files) and its made-up data (${pick(spec.data ?? []).length} files) are shown; every other text and every uploaded picture is masked` };
}

const EMAIL = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.\p{L}{2,}/iu;
/** Whether a text is covered whatever else says it may be shown: it holds an e-mail address (unless `emails`), or
 *  something the product said must be covered (`cover`: words, in any case of their letters, or regular expressions),
 *  even where that stands in its seed, its words or its code. */
export function alwaysCovered(text, { cover = [], emails = false } = {}) {
  const s = String(text ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!s) return false;
  if (!emails && EMAIL.test(s)) return true;
  // (a «g» or «y» expression remembers where it stopped: asked anew each time)
  return cover.some((x) => (x instanceof RegExp ? new RegExp(x.source, x.flags.replace(/[gy]/g, "")).test(s) : s.toLowerCase().includes(x.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase())));
}

/** Whether a text may be shown as it is in a picture: it is the product's own words (every run of letters is a word
 *  of its word files), or its made-up data (the text, or each number in it, is in the seed or the test accounts).
 *  Masked whoever wrote them: a person's initials (one to three letters alone), and any run of five or more digits
 *  (a phone, an account, an id; spaces, «+» and «-» between the digits) that the made-up data does not hold. With
 *  `figures: false`, every text with a digit in it too, unless it stands whole in the made-up data and is long enough
 *  to be that and no chance (a certificate's number, not «31»). A text that stands whole in the product's code
 *  (`phrases`) is shown, whatever is in it. Before all of these: what alwaysCovered names. */
export function shownAsIs(text, { known, data, figures = true, phrases = null, cover = [], emails = false }) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!s) return true;
  if (alwaysCovered(s, { cover, emails })) return false;
  // (a number in a few words is a figure, even where the code says the same words of another: «20% of each sale»)
  if (phrases?.has(s) && (figures || !/\p{Nd}/u.test(s) || (s.match(/\p{L}{2,}/gu) ?? []).length >= 6)) return true;
  if (/^\p{L}{1,3}$/u.test(s)) return false;
  if (!figures && /\p{Nd}/u.test(s)) return s.length >= 8 && data.includes(s);
  const runs = s.match(/\+?\d(?:[\s+-]*\d){4,}/gu) ?? [];
  if (runs.some((r) => !data.includes(r) && !data.includes(r.replace(/[\s+-]/g, "")))) return false;
  if (data.includes(s)) return true;
  const tokens = s.match(/\p{L}{2,}/gu) ?? [];
  return tokens.every((x) => known.has(x.toLowerCase()));
}

/** In the page: every text, every field's value and every select's choice, in order; and how many pictures or videos a
 *  person uploaded (from another origin than the site's). What is found is kept in the page for coverInPage. */
export function textsOfPage({ origin }) {
  const kept = { nodes: [], uploaded: [] };
  const texts = [];
  const hints = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(n.textContent ?? "").trim() || n.parentElement?.closest("brain-cover, [data-brain-covered]") || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION)$/.test(n.parentElement?.tagName ?? "")) continue;
    kept.nodes.push(n);
    texts.push(n.textContent);
  }
  for (const el of document.querySelectorAll("input, textarea, select")) {
    const value = el.tagName === "SELECT" ? [...el.selectedOptions].map((o) => o.textContent).join(" ") : el.value;
    // an empty field shows its hint: the product's own words, covered only for what must always be
    const said = value || el.placeholder;
    if (!said || el.hasAttribute("data-brain-covered")) continue;
    if (!value) hints.push(texts.length);
    kept.nodes.push(el);
    texts.push(said);
  }
  for (const el of document.querySelectorAll("img, video, [style*='background-image']")) {
    if (el.hasAttribute("data-brain-covered")) continue;
    const src = el.currentSrc || el.src || (getComputedStyle(el).backgroundImage.match(/url\("?([^")]+)/)?.[1] ?? "");
    if (src && !src.startsWith("data:") && new URL(src, location.href).origin !== origin) kept.uploaded.push(el);
  }
  window.__brainTexts = kept;
  return { texts, hints, uploaded: kept.uploaded.length };
}

/** In the page: covers these texts (by their place in the list) and every uploaded picture, each where it stands: its
 *  own letters turn into a grey bar, so what hides a text (a menu over it, the end of an area that scrolls) hides its
 *  cover too, and nothing is drawn over anything else. Returns how many were covered. */
export function coverInPage({ which, grey }) {
  const { nodes, uploaded } = window.__brainTexts;
  const set = (el, styles) => {
    for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v, "important");
  };
  const bar = { background: grey, color: "transparent", "-webkit-text-fill-color": "transparent", "text-shadow": "none", "text-decoration": "none" };
  for (const i of which) {
    const n = nodes[i];
    if (n.nodeType === 1) {
      set(n, bar);
      n.setAttribute("data-brain-covered", "");
      continue;
    }
    const at = n.parentElement;
    if (!at) continue;
    if (at.namespaceURI !== "http://www.w3.org/1999/xhtml") {
      // a drawing's own text cannot hold an element: it is not drawn, and a bar of the drawing stands in its place
      const text = at.closest("text") ?? at;
      const b = text.getBBox?.();
      if (b?.width && text.style.visibility !== "hidden") {
        const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        for (const [k, v] of Object.entries({ x: b.x, y: b.y, width: b.width, height: b.height, rx: b.height / 6, fill: grey })) r.setAttribute(k, v);
        if (text.getAttribute("transform")) r.setAttribute("transform", text.getAttribute("transform"));
        text.after(r);
      }
      set(text, { visibility: "hidden" });
      text.setAttribute("data-brain-covered", "");
      continue;
    }
    const cover = document.createElement("brain-cover");
    set(cover, { all: "unset", ...bar, "border-radius": "3px", "-webkit-box-decoration-break": "clone", "box-decoration-break": "clone" });
    n.replaceWith(cover);
    cover.append(n);
  }
  for (const el of uploaded) {
    set(el, /^(IMG|VIDEO)$/.test(el.tagName) ? { "object-fit": "none", "object-position": "-99999px -99999px", background: grey } : { "background-image": "none", "background-color": grey });
    el.setAttribute("data-brain-covered", "");
  }
  return which.length + uploaded.length;
}

/** Covers a page: every text not shown as it is, and every uploaded picture. Returns how many were covered. */
export async function maskAllButMadeUp(page, madeUp, origin) {
  const known = new Set(madeUp.words);
  const { texts, hints = [] } = await page.evaluate(textsOfPage, { origin });
  const which = texts.flatMap((x, i) => ((hints.includes(i) ? !alwaysCovered(x, madeUp) : shownAsIs(x, { ...madeUp, known })) ? [] : [i]));
  return page.evaluate(coverInPage, { which, grey: "#9aa8a1" });
}
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** A dialog that opened by itself (a notice, an answer that came late) is not the screen: it is closed, and the page is
 *  left to settle. A dialog that does not close on Escape stays, and is in the picture. */
async function closeWhatOpened(page) {
  for (let k = 0; k < 4; k++) {
    await page.keyboard.press("Escape").catch(() => {});
    await pause(350);
    const open = await page.evaluate(() => [...document.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")].some((x) => x.getClientRects().length)).catch(() => false);
    if (!open && k) return;
  }
}
/** What a browser answers in this time, or an error that says it hung: a page's script may never answer. */
class Hung extends Error {}
function within(ms, work) {
  let timer;
  const late = new Promise((_, no) => {
    timer = setTimeout(() => no(new Hung(`the browser did not answer in ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
export const shotName = (id, role, width, lang) => `${id}.${role}.${width}.${lang}.png`;

function freePort() {
  return new Promise((ok, no) => {
    const s = createServer();
    s.once("error", no);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

const RTL = new Set(["ar", "fa", "he", "ur"]);

/** The Playwright to use: the product's own (its app's, else its root's), else a copy elsewhere on this machine that the
 *  environment's NODE_PATH names. */
function browserOf(root) {
  for (const from of [join(appDir(root), "package.json"), join(root, "package.json")])
    for (const name of ["playwright", "@playwright/test"]) {
      try {
        return createRequire(from)(name).chromium;
      } catch {
        // the next place
      }
    }
  throw new Error("no Playwright in the product («playwright» or «@playwright/test»), and none at NODE_PATH: install it in a folder outside the product and set NODE_PATH=<that folder>/node_modules");
}

/** The built product, started on a port of its own with a store of its own. */
async function startProduct(app) {
  const port = await freePort();
  const server = spawn(process.execPath, [join(app, "node_modules", "next", "dist", "bin", "next"), "start", "--port", String(port), "--hostname", "127.0.0.1"], {
    cwd: app,
    env: { ...process.env, INBOX_FILE: join(mkdtempSync(join(tmpdir(), "brain-shots-")), "inbox.json"), SESSION_SECRET: randomBytes(32).toString("hex") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((ok, no) => {
    let said = "";
    server.stdout.on("data", (d) => {
      said += d;
      if (/Ready in/.test(said)) ok();
    });
    server.on("exit", (code) => no(new Error(`the product ended (${code})`)));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => server.kill() };
}

/** The product's sign-in reader, and what a picture may show by it. */
async function signInOf(root) {
  const dir = join(root, office(root).readers);
  const file = ["mjs", "ts"].map((x) => join(dir, `signin.${x}`)).find((f) => existsSync(f));
  const how = file ? await import(pathToFileURL(file).href) : {};
  return { how, madeUp: madeUpOf(root, how.madeUp) };
}

/** A browser signed in as a role, at a width, asked for a language: its context is made by `open`, so that it can be
 *  closed when a step of it fails. */
async function readyContext(context, { how, base, role, lang, cookie, storage, person = null }) {
  await how.prepare?.(context, base);
  if (cookie) await context.addCookies([{ name: cookie, value: lang, url: base }]);
  if (storage)
    await context.addInitScript(([k, v]) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        // a browser that keeps nothing stays in the first language: said by the page's direction
      }
    }, [storage, lang]);
  await (how.default ?? (async () => {}))(context, base, role, person);
}

/** The page must really be in the language it was asked for: its direction says so. */
async function turnedTo(page, lang, first) {
  if (lang === first || RTL.has(lang) === RTL.has(first)) return true;
  return (await page.evaluate(() => getComputedStyle(document.documentElement).direction === "rtl")) === RTL.has(lang);
}

/** Every screen as each role that opens it, at 390×844 and 1280×900, in each language the product lists, each of its
 *  states too, with a record beside each picture: when it was taken, and the commit the site served. From the built
 *  product on a port of its own with a store of its own; or, with `site`, from the product's hosted test site
 *  (brain/office.json «testSite»). With `missing`, only the pictures that are not there.
 *
 *  The product's reader <readers>/signin says how: its default export (context, base, role) signs a browser context in
 *  as a role; its optional `prepare(context, base)` readies a context first (a hosting's own sign-in, by cookie); its
 *  optional `secrets()` names the values it holds, so no error text carries one; `format` is "png" or "jpeg"; `noRole`
 *  is true where it can sign in a person who has no role yet; its optional `samples(root)` gives the samples that must
 *  not be written in a file (a signed link's token): {<screen id>: {<parameter>: <value>}}, used and never recorded.
 *  Its optional `findSamples(context, base, role)` gives the same for what only a signed-in person can find.
 *  Every other sample is written in brain/screens.json or given by the screens reader, for a made-up test record.
 *  Playwright is the product's, else the copy NODE_PATH names. With `stale`, only those older than their screen's code.
 *
 *  The language is asked for by the cookie («langCookie») or the key of the browser's own storage («langStorage») that
 *  the screens reader or brain/office.json names. A language that cannot be asked for, a page that opened another page,
 *  a parameter with no sample: each is said, and kept in brain/shots/missed.json, so the map says it on the tile. */
export async function shots(root, { only = [], site = null, missing = false, stale = false, limit = 180_000 } = {}) {
  const app = appDir(root);
  const settings = office(root);
  const { screens, facts, langs, covered } = await screensOf(root);
  const cookie = facts.langCookie ?? settings.langCookie;
  const storage = facts.langStorage ?? settings.langStorage;
  // what a picture may show: the product's own words (its word files) and its made-up data (its seed, its test
  // accounts), as the reader names them; every other text, and every picture a person uploaded, is masked
  const { how, madeUp } = await signInOf(root);
  const secrets = (await how.secrets?.()) ?? [];
  const kept = (await how.samples?.(root)) ?? {};
  const type = how.format === "jpeg" ? "jpeg" : "png";
  const ext = type === "jpeg" ? "jpg" : "png";
  // an error's words, with every value the reader holds (a kept sample too) and every address taken out
  const held = [...secrets, ...Object.values(kept).flatMap((x) => Object.values(x ?? {}))].map(String);
  const clean = (e) => held.reduce((s, v) => (v ? s.split(v).join("<value>") : s), String(e?.message ?? e)).replace(/https?:\/\/\S+/g, "<address>").split("\n")[0].slice(0, 200);
  const chromium = browserOf(root);

  const out = join(root, "brain", "shots");
  mkdirSync(out, { recursive: true });
  const made = [];
  const missedLines = [];
  const past = jsonOf(root, "brain/shots/missed.json")?.missed ?? {};
  const why = { ...past };
  const miss = (slot, reason, words) => {
    const name = slotName(slot);
    if (!slot.state) why[name] = reason;
    missedLines.push(`${name}${slot.state ? ` (${slot.state})` : ""}: ${words}`);
  };
  // what there is to take, as one list per role, width and language: each signs in once
  const groups = new Map();
  const wanted = new Set([...(missing ? covered.gaps.map((g) => g.name) : []), ...(stale ? covered.stale : [])]);
  for (const s of screens.filter((x) => !x.dev && (!only.length || only.includes(x.id)))) {
    for (const slot of slotsOf(s, langs)) {
      const sample = { ...sampleOf(s, slot.role), ...(kept[s.id] ?? {}) };
      const param = paramsOf(s.path).find((k) => !sample[k]);
      if ((missing || stale) && !wanted.has(slotName(slot))) continue;
      if (s.waits) continue;
      if (param) miss(slot, { code: "sample", param }, `its path has the parameter [${param}] and no sample (brain/screens.json «sample», or the sign-in reader's samples)`);
      else if (slot.role === "no-role" && !how.noRole) miss(slot, { code: "failed", say: "the sign-in reader gives no person without a role" }, "the sign-in reader gives no person without a role");
      else if (slot.lang !== langs[0] && !cookie && !storage) miss(slot, { code: "failed", say: `the product cannot be asked for «${slot.lang}»: name its langCookie or langStorage in brain/office.json` }, `the product cannot be asked for «${slot.lang}»: name its langCookie or langStorage in brain/office.json`);
      else {
        const person = s.as?.[slot.role] ?? null;
        const key = `${slot.role}.${person ?? ""}.${slot.width}.${slot.lang}`;
        if (!groups.has(key)) groups.set(key, { role: slot.role, person, width: slot.width, lang: slot.lang, screens: [] });
        groups.get(key).screens.push({ s, slot, sample, path: s.path.replace(/\[\[?(?:\.\.\.)?([^\]]+)\]\]?/g, (_, k) => encodeURIComponent(sample[k])) });
      }
    }
  }

  let server = null;
  let base = site;
  let browser;
  try {
    if (!site && groups.size) {
      server = await startProduct(app);
      base = server.base;
    }
    if (groups.size) browser = await chromium.launch();
    // what the site serves, for each picture's record
    let served = null;
    // a browser that hung is closed, and what was left of its pictures is asked of a new one: twice, then it is said
    const fresh = async () => {
      await within(15_000, browser.close()).catch(() => {});
      browser = await chromium.launch();
    };
    const queue = [...groups.values()];
    groups: for (const g of queue) {
      const context = await browser.newContext({ viewport: SIZES[g.width], deviceScaleFactor: 1 });
      try {
        await within(limit, (async () => {
        await readyContext(context, { how, base, role: g.role, person: g.person, lang: g.lang, cookie, storage });
        // the samples only a signed-in person can find (an id the test database made): used, and never recorded
        const found = how.findSamples ? ((await how.findSamples(context, base, g.role)) ?? {}) : {};
        for (const v of Object.values(found).flatMap((x) => Object.values(x ?? {}))) held.push(String(v));
        for (const x of g.screens) x.sample = { ...x.sample, ...(found[x.s.id] ?? {}) };
        if (served === null) {
          const v = await context.request.get(`${base}/brain/version.json`).catch(() => null);
          served = v?.ok() ? ((await v.json().catch(() => ({}))).sha ?? "") : "";
        }
        })());
      } catch (e) {
        if (e instanceof Hung) {
          await fresh();
          if ((g.again ?? 0) < 2) {
            queue.push({ ...g, again: (g.again ?? 0) + 1 });
            continue;
          }
        }
        for (const x of g.screens) miss(x.slot, { code: "failed", say: clean(e) }, clean(e));
        await context.close().catch(() => {});
        continue;
      }
      for (const [nth, { s, slot, path, sample }] of g.screens.entries()) {
        // a sample that is no part of the path is asked for in the address's query
        const asked = new URLSearchParams(Object.entries(sample).filter(([k]) => !paramsOf(s.path).includes(k))).toString();
        // the screen itself, then each of its states that says how it is reached: a query (a tab), or the exact words of
        // a button to press (a dialog)
        for (const state of [null, ...s.states.filter((x) => x.query || x.press)]) {
          const at = { ...slot, state: state?.id ?? null };
          const name = `${s.id}${state ? `--${state.id}` : ""}.${g.role}.${g.width}.${g.lang}.${ext}`;
          let page = null;
          try {
            await within(limit, (async () => {
            page = await context.newPage();
            await page.goto(`${base}${path}${[asked, state?.query].some(Boolean) ? `?${[asked, state?.query].filter(Boolean).join("&")}` : ""}`, { waitUntil: "networkidle", timeout: 60_000 });
            const landed = new URL(page.url()).pathname;
            if (landed !== path && landed !== s.lands) {
              const where = paramsOf(s.path).length ? "another page" : landed;
              miss(at, { code: "elsewhere", at: where }, `the product opened ${where} instead`);
              return;
            }
            if (!(await turnedTo(page, g.lang, langs[0]))) {
              miss(at, { code: "failed", say: `the page did not turn to «${g.lang}»` }, `the page did not turn to «${g.lang}»`);
              return;
            }
            if (state?.press) {
              await page.getByRole("button", { name: typeof state.press === "object" ? state.press[g.lang] : state.press, exact: true }).first().click({ timeout: 10_000 });
              await page.waitForLoadState("networkidle").catch(() => {});
            }
            // a dialog or a toast left open is not the screen (a state that is one keeps it)
            else await closeWhatOpened(page);
            let masked = await maskAllButMadeUp(page, madeUp, new URL(base).origin);
            // a busy machine's browser may refuse the first time: asked three times before it is said
            let again = 0;
            for (let k = 1; ; k++)
              try {
                await page.screenshot({ path: join(out, name), type, ...(type === "jpeg" ? { quality: 72 } : {}) });
                // a page may draw itself again between the covers and the picture: what it drew then is not covered.
                // Cover again; if there was anything to cover, the picture is not kept, and is taken again
                const late = await maskAllButMadeUp(page, madeUp, new URL(base).origin);
                if (!late) break;
                masked += late;
                k -= 1;
                again += 1;
                if (again > 8) throw new Error("the page kept drawing itself again: no picture could be taken with its covers on");
                await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
                await pause(400);
              } catch (e) {
                if (k >= 3 || again > 8) {
                  // a picture whose covers are not sure is never kept
                  rmSync(join(out, name), { force: true });
                  rmSync(join(out, `${name}.json`), { force: true });
                  throw e;
                }
                await new Promise((ok) => setTimeout(ok, 500 * k));
              }
            // a path with a parameter is recorded by its pattern: a sample's value is nobody's to read in a record
            const record = { screen: s.id, ...(state ? { state: state.id } : {}), role: g.role, width: g.width, height: SIZES[g.width].height, lang: g.lang, path: s.path, at: paramsOf(s.path).length ? s.path : landed, site: site ? "test site" : "local build", served: served || null, taken: new Date().toISOString(), known: "seen", madeUp: madeUp.said, masked };
            writeFileSync(join(out, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`);
            made.push(name);
            if (!state) delete why[slotName(slot)];
            })());
          } catch (e) {
            if (e instanceof Hung) {
              // what it had begun to write is not sure
              for (const x of [name, `${name}.json`]) if (!made.includes(name)) rmSync(join(out, x), { force: true });
              await fresh();
              const left = g.screens.slice((g.again ?? 0) < 2 ? nth : nth + 1);
              if ((g.again ?? 0) >= 2) miss(at, { code: "failed", say: clean(e) }, clean(e));
              if (left.length) queue.push({ ...g, screens: left, again: (g.again ?? 0) < 2 ? (g.again ?? 0) + 1 : 0 });
              continue groups;
            }
            miss(at, { code: "failed", say: clean(e) }, clean(e));
          } finally {
            if (page) await within(15_000, page.close()).catch(() => {});
          }
        }
      }
      await within(15_000, context.close()).catch(() => {});
    }
  } finally {
    if (browser) await within(15_000, browser.close()).catch(() => {});
    server?.stop();
  }
  // why each slot has no picture, for the map's tiles: kept only for slots there still are
  const slots = new Set(screens.filter((x) => !x.dev).flatMap((s) => slotsOf(s, langs).map(slotName)));
  const rest = Object.fromEntries(Object.entries(why).filter(([k]) => slots.has(k)).sort(([x], [y]) => (x < y ? -1 : 1)));
  if (Object.keys(rest).length) writeFileSync(join(out, "missed.json"), `${JSON.stringify({ about: "Why these pictures were not taken, written by `brain shots`: the map says it on each tile.", missed: rest }, null, 2)}\n`);
  else rmSync(join(out, "missed.json"), { force: true });
  return { made, missed: missedLines };
}

// ── a sketch of a change: the real page, saved and stamped ───────────────────────────────────────────────────────────

/** In the page: it as one file. Its styles, fonts and pictures are put inside it, its scripts and its links' targets are
 *  taken out; and the marks of its frame (menu, head, side, logo), which the stamp names. A cover hides a text from eyes
 *  only, and this is a file: what is covered is not in it, nor what no eye sees (names for a screen reader, notes, what a
 *  list could also have chosen). */
export async function savedInPage() {
  const kept = new Map();
  const asData = (url) => {
    if (!kept.has(url))
      kept.set(
        url,
        fetch(url)
          .then((r) => (r.ok ? r.blob() : null))
          .then((b) => b && new Promise((ok) => Object.assign(new FileReader(), { onload: (e) => ok(e.target.result) }).readAsDataURL(b)))
          .catch(() => null),
      );
    return kept.get(url);
  };
  const inlined = async (css, from) => {
    let out = css;
    for (const [, u] of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      if (/^(data:|#)/.test(u)) continue;
      const d = await asData(new URL(u, from).href);
      out = out.split(u).join(d ?? "data:,");
    }
    return out;
  };
  let css = "";
  for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
    let rules = [];
    try {
      rules = [...sheet.cssRules];
    } catch {
      continue; // a sheet of another origin cannot be read
    }
    css += `${await inlined(rules.map((r) => r.cssText).join("\n"), sheet.href || location.href)}\n`;
  }
  const doc = document.documentElement.cloneNode(true);
  const live = [...document.documentElement.querySelectorAll("img, input, textarea, canvas")];
  const copies = [...doc.querySelectorAll("img, input, textarea, canvas")];
  for (const [i, el] of copies.entries()) {
    const real = live[i];
    if (el.tagName === "IMG") {
      el.setAttribute("src", (!real.hasAttribute("data-brain-covered") && (real.currentSrc || real.src) ? await asData(real.currentSrc || real.src) : null) ?? "data:,");
      for (const a of ["srcset", "sizes", "loading"]) el.removeAttribute(a);
    } else if (el.tagName === "INPUT") real.type !== "password" && real.type !== "file" && el.setAttribute("value", real.value);
    else if (el.tagName === "TEXTAREA") el.textContent = real.value;
    else {
      const picture = document.createElement("img");
      try {
        picture.src = real.toDataURL();
      } catch {
        picture.src = "data:,";
      }
      picture.className = real.className;
      el.replaceWith(picture);
    }
  }
  const blank = (s) => s.replace(/[^\s]/g, "•");
  for (const el of doc.querySelectorAll("brain-cover, [data-brain-covered]")) {
    if (/^(INPUT|TEXTAREA)$/.test(el.tagName)) {
      if (el.tagName === "INPUT") el.setAttribute("value", "");
      el.removeAttribute("placeholder");
    }
    if (!/^(IMG|VIDEO)$/.test(el.tagName) && !el.querySelector("*")) el.textContent = blank(el.textContent);
    else for (const x of el.querySelectorAll("text, tspan, option")) if (!x.querySelector("*")) x.textContent = blank(x.textContent);
  }
  for (const [i, s] of [...document.documentElement.querySelectorAll("select")].entries()) {
    const copy = doc.querySelectorAll("select")[i];
    for (const [k, o] of [...copy.options].entries()) if (!s.options[k]?.selected) o.remove();
  }
  for (const el of doc.querySelectorAll("video, audio, title, meta:not([name=viewport]):not([charset])")) el.remove();
  const notes = document.createTreeWalker(doc, NodeFilter.SHOW_COMMENT);
  const gone = [];
  while (notes.nextNode()) gone.push(notes.currentNode);
  for (const x of gone) x.remove();
  // what runs, what is fetched, and what names an address: none of it stays. A source's other sizes neither
  for (const el of doc.querySelectorAll("script, style, link, noscript, template, base, iframe, object, embed, source, meta[http-equiv], nextjs-portal")) el.remove();
  for (const el of doc.querySelectorAll("*"))
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      else if (/^(alt|title|aria-label|aria-description|aria-valuetext|aria-roledescription|srcdoc|content)$/i.test(a.name) && el.tagName !== "META") el.removeAttribute(a.name);
      // a mark the page's own styles read stays; any other may hold a person's name
      else if (a.name.startsWith("data-") && a.value && !css.includes(`[${a.name}`)) el.setAttribute(a.name, "");
      else if (/^(href|xlink:href)$/i.test(a.name) && !a.value.startsWith("#")) el.setAttribute(a.name, "#");
      else if (/^(action|formaction|ping|poster)$/i.test(a.name)) el.removeAttribute(a.name);
    }
  for (const el of doc.querySelectorAll("[style*='url(']")) el.setAttribute("style", await inlined(el.getAttribute("style"), location.href));
  const marks = new Set(["nav", "header", "aside"].filter((x) => document.querySelector(x)));
  for (const el of document.querySelectorAll("body *")) for (const a of el.getAttributeNames()) if (/^data-[\w-]*(brand|logo|rail|sidebar|shell|frame)[\w-]*$/.test(a)) marks.add(a);
  const style = document.createElement("style");
  style.textContent = css;
  (doc.querySelector("head") ?? doc).append(style);
  return { html: doc.outerHTML, marks: [...marks].sort() };
}

const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const STAMP = /<meta name="brain-snap" content="([^"]*)">/;

/** A real page of the product, saved as one file into an order's folder: what a sketch of a change on that screen starts
 *  from. It is covered as a picture is, and stamped with the screen, the role, the width, the language, the commit the
 *  site served and the marks of its frame. A page that opened another page is not saved. */
export async function snap(root, n, id, { role = null, width = 1280, lang = null, state = null, v = null, to = null, site = null } = {}) {
  const settings = office(root);
  const { screens, facts, langs } = await screensOf(root);
  const s = screens.find((x) => x.id === id && !x.dev);
  if (!s) throw new Error(`${id} is no screen of brain/map.json`);
  if (!SIZES[width]) throw new Error("--width is 390 or 1280");
  const as = role ?? s.roles[0];
  if (!s.roles.includes(as)) throw new Error(`${as} does not open ${id}: ${s.roles.join(", ")} do`);
  const l = lang ?? langs[0];
  if (!langs.includes(l)) throw new Error(`the product has no «${l}»: ${langs.join(", ")}`);
  const st = state ? s.states.find((x) => x.id === state && (x.query || x.press)) : null;
  if (state && !st) throw new Error(`${id} has no state ${state} that can be opened (brain/screens.json «states»)`);
  const name = to ?? `${id}.after.html`;
  const rel = `brain/orders/${n}/${v ? `v${v}/` : ""}${name}`;
  if (!SAVED_PAGE.test(`${v ? `v${v}/` : ""}${name}`)) throw new Error(`${name} is no name of a saved page`);
  const link = linkOn(root, rel);
  if (link) throw new Error(`refused: ${link} is a link, so nothing is written through it`);
  const { how, madeUp } = await signInOf(root);
  const cookie = facts.langCookie ?? settings.langCookie;
  const storage = facts.langStorage ?? settings.langStorage;
  const sample = { ...sampleOf(s, as), ...((await how.samples?.(root))?.[id] ?? {}) };
  const chromium = browserOf(root);
  const server = site ? null : await startProduct(appDir(root));
  const base = site ?? server.base;
  let browser;
  try {
    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: SIZES[width], deviceScaleFactor: 1 });
    await readyContext(context, { how, base, role: as, lang: l, cookie, storage });
    Object.assign(sample, (await how.findSamples?.(context, base, as))?.[id] ?? {});
    const none = paramsOf(s.path).find((k) => !sample[k]);
    if (none) throw new Error(`its path has the parameter [${none}] and no sample (brain/screens.json «sample»)`);
    const path = s.path.replace(/\[\[?(?:\.\.\.)?([^\]]+)\]\]?/g, (_, k) => encodeURIComponent(sample[k]));
    const asked = [new URLSearchParams(Object.entries(sample).filter(([k]) => !paramsOf(s.path).includes(k))).toString(), st?.query].filter(Boolean).join("&");
    const answer = await context.request.get(`${base}/brain/version.json`).catch(() => null);
    const served = answer?.ok() ? ((await answer.json().catch(() => ({}))).sha ?? "") : "";
    const page = await context.newPage();
    await page.goto(`${base}${path}${asked ? `?${asked}` : ""}`, { waitUntil: "networkidle", timeout: 60_000 });
    const landed = new URL(page.url()).pathname;
    if (landed !== path && landed !== s.lands) throw new Error(`the product opened ${paramsOf(s.path).length ? "another page" : landed} instead: nothing was saved`);
    if (!(await turnedTo(page, l, langs[0]))) throw new Error(`the page did not turn to «${l}»: nothing was saved`);
    if (st?.press) {
      await page.getByRole("button", { name: typeof st.press === "object" ? st.press[l] : st.press, exact: true }).first().click({ timeout: 10_000 });
      await page.waitForLoadState("networkidle").catch(() => {});
    } else await closeWhatOpened(page);
    // covered, and covered again until the page draws nothing new: what is saved is the page as it then stands
    let masked = 0;
    for (let k = 0, late = 1; late; k++) {
      if (k > 8) throw new Error("the page kept drawing itself again: nothing was saved");
      late = await maskAllButMadeUp(page, madeUp, new URL(base).origin);
      masked += late;
    }
    const { html, marks } = await page.evaluate(savedInPage);
    const stamp = `screen=${id} role=${as} width=${width} lang=${l} path=${s.path}${state ? ` state=${state}` : ""} served=${served || "unknown"} frame=${marks.join("|")}`;
    const whole = `<!doctype html>\n${html.replace(/<head([^>]*)>/i, (h) => `${h}<meta charset="utf-8"><meta name="brain-snap" content="${attr(stamp)}">`)}\n`;
    if (!STAMP.test(whole)) throw new Error("the page has no head to stamp: nothing was saved");
    // the file itself is read once more: what must always be covered is in no word and no mark of it
    const left = html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/data:[^"')\s]*/g, "").split(/[<>"]/).find((x) => alwaysCovered(x, madeUp));
    if (left !== undefined) throw new Error("what must always be covered is still in the page: nothing was saved");
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), whole);
    return { file: rel, bytes: Buffer.byteLength(whole), masked, stamp };
  } finally {
    await browser?.close();
    server?.stop();
  }
}

/** What shows that a saved page is not the product's own, or that it would run or fetch something; none: an empty list. */
export function savedFaults(html, screens = null) {
  const out = [];
  const stamp = STAMP.exec(html)?.[1];
  if (!stamp) out.push("it has no stamp, so nothing says it is the real page: begin from `brain.mjs snap`, and change that");
  else {
    const at = Object.fromEntries(stamp.split(" ").map((x) => [x.split("=")[0], x.slice(x.indexOf("=") + 1)]));
    if (screens && !screens.has(at.screen)) out.push(`its stamp names ${at.screen}, which is no screen`);
    const body = html.replace(STAMP, "").replace(/<style[\s\S]*?<\/style>/gi, "");
    for (const m of (at.frame ?? "").split("|").filter(Boolean)) if (!(m.startsWith("data-") ? new RegExp(`\\s${m}[\\s=>]`) : new RegExp(`<${m}[\\s>]`, "i")).test(body)) out.push(`the product's own frame lost its «${m}»: keep its menu, its head and its logo`);
  }
  if (/<script\b/i.test(html)) out.push("it holds a script");
  const reaches = /\s(?:src|href|action|poster)\s*=\s*["']?((?:https?:)?\/\/[^\s"'>]+)/i.exec(html) ?? /url\(["']?((?:https?:)?\/\/[^"')]+)/i.exec(html);
  if (reaches) out.push(`it reaches outside: ${reaches[1].slice(0, 80)}`);
  return out;
}

/** An order's folder held to the form of a sketch: each fault as one line. What eyes must judge is not here. */
export async function sketchReview(root, n) {
  const { files, screens, langs } = await screensOf(root);
  const o = orders(root, files).find((x) => x.n === Number(n));
  if (!o) return [`brain/orders/${n}/ is not there`];
  const dir = `brain/orders/${o.n}/`;
  const out = [];
  const real = new Set(screens.filter((s) => !s.dev).map((s) => s.id));
  if (!o.words) out.push("sketch.md is not there");
  else {
    if (!o.base) out.push("sketch.md: no line «Base: <commit>»: nobody can tell later whether the screen changed since it was drawn");
    for (const id of o.looksAt) if (!real.has(id) && !(o.sketch?.screens ?? []).some((s) => s.id === id) && !/^(none|—|-)$/i.test(id)) out.push(`sketch.md: «Screens touched» names ${id}, which is no screen`);
    if (!o.checks.length) out.push("sketch.md: no check under «## Checks»");
  }
  const own = (o.sketch?.screens ?? []).filter((s) => s.id);
  for (const s of own) {
    if (!s.named) out.push(`sketch.json: ${s.id} has no title`);
    if (s.replaces && !real.has(s.replaces)) out.push(`sketch.json: ${s.id} replaces ${s.replaces}, which is no screen`);
    if (!s.replaces && real.has(s.id)) out.push(`sketch.json: the new screen ${s.id} has the id of a real one`);
  }
  if (own.length && !own.some((s) => s.replaces) && !(o.sketch.arrows ?? []).some((a) => real.has(a.from) || real.has(a.to))) out.push("sketch.json: no arrow ties it to a real screen");
  // each picture exists at both widths and in every language; a change has its «before» too
  const slots = new Set(o.pictures.map((p) => `${p.v}|${p.screen}|${p.state}|${p.view}|${p.width}|${p.lang}`));
  const gaps = new Map();
  for (const p of o.pictures)
    for (const w of [390, 1280]) for (const l of langs) if (!slots.has(`${p.v}|${p.screen}|${p.state}|${p.view}|${w}|${l}`)) gaps.set(`${p.v > 1 ? `v${p.v}/` : ""}${p.screen}.${p.state}.${p.view}.${w}.${l}.png`, true);
  for (const g of gaps.keys()) out.push(`no picture ${g}`);
  for (const s of own) {
    const of = o.pictures.filter((p) => p.screen === s.id || p.screen === s.replaces);
    if (!of.some((p) => p.view === "after")) out.push(`${s.id}: no picture of it after the change`);
    if (s.replaces && !of.some((p) => p.view === "before")) out.push(`${s.id}: no picture of ${s.replaces} as it is today`);
  }
  // the saved pages: the product's own, and each change of the sketch marked on one of them
  const pages = files.filter((f) => f.startsWith(dir) && SAVED_PAGE.test(f.slice(dir.length))).map((f) => [f.slice(dir.length), read(join(root, ...f.split("/"))) ?? ""]);
  for (const [f, html] of pages) for (const w of savedFaults(html, real)) out.push(`${f}: ${w}`);
  if (pages.length)
    for (const s of own.filter((x) => x.replaces)) {
      const its = pages.filter(([f, html]) => STAMP.exec(html)?.[1].split(" ").includes(`screen=${s.replaces}`) || f.replace(/^v\d+\//, "").startsWith(`${s.id}.`));
      (s.changes ?? []).forEach((c, i) => {
        const k = c.n ?? i + 1;
        if (its.length && !its.some(([, html]) => new RegExp(`\\sdata-change=["']?${k}["'\\s>]`).test(html))) out.push(`${its[0][0]}: change ${k} of ${s.id} is marked nowhere (data-change="${k}" on the element it changes)`);
      });
    }
  return out;
}

/** The lines every closing check prints: the pictures of the screens' slots, the screens' names, and the modules'. */
export const countLines = (c) => [
  `pictures: ${c.pictures} of ${c.of} (each role that opens a screen × 390 and 1280 × each language)${c.waits ? `; ${c.waits} wait for a person` : ""}; ${c.withNone.length} of ${c.screens} screens have none`,
  `names: ${c.named} of ${c.screens} screens named in each language; ${c.modulesNamed} of ${c.modules} modules`,
];
const whyWords = (w) =>
  w.code === "sample" ? `needs a sample for [${w.param}]` : w.code === "waits" ? `waits for a person: ${w.say.en ?? Object.values(w.say)[0]}` : w.code === "elsewhere" ? `the product opened ${w.at} instead` : w.code === "failed" ? w.say : "not taken yet: run brain shots";

// ── the command ──────────────────────────────────────────────────────────────────────────────────────────────────────

export async function main(argv, { cwd = process.cwd(), say = console.log } = {}) {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" }).trim();
  const [command, ...rest] = argv;
  if (command === "generate") {
    const r = await generate(root, rest.includes("--data") ? { data: true } : {});
    say(`brain generate ${VERSION}: ${r.screens} screens, ${r.arrows} arrows in brain/map.json; ${r.files ? `${r.files} files in ${slashed(relative(root, r.out))}` : "no pages' data (BRAIN_ROUTE is not 1)"}`);
    return 0;
  }
  if (command === "check") {
    const strict = rest.includes("--strict");
    const { warned, failed, coverage: covered } = await review(root, { strict });
    const fails = strict ? [...failed, ...warned] : failed;
    if (fails.length) say(`office/brain: failed ${fails[0]}${fails.length > 1 ? ` (and ${fails.length - 1} more)` : ""}`);
    else if (warned.length) say(`office/brain: passed, with ${warned.length} warning${warned.length > 1 ? "s" : ""}: ${warned[0]}`);
    else say("office/brain: passed");
    for (const l of [...fails.slice(1), ...(fails.length ? [] : warned.slice(1))]) say(`  ${l}`);
    for (const l of countLines(covered)) say(`  ${l}`);
    return fails.length ? 1 : 0;
  }
  if (command === "data") {
    const r = await generate(root, { data: true, map: false });
    say(`brain data ${VERSION}: ${r.files} files in ${slashed(relative(root, r.out))}; brain/map.json untouched`);
    return 0;
  }
  // the closing check's own refusal: under the stated share of pictures (80 % unless said), or with a screen that has
  // no name, the work is not «done», and each gap is named with its reason
  if (command === "done") {
    const at = rest.indexOf("--share");
    const share = at < 0 ? 0.8 : Number(rest[at + 1]);
    if (!(share > 0 && share <= 1)) {
      say("brain done: --share wants a number over 0, up to 1");
      return 2;
    }
    const { covered: c } = await screensOf(root);
    for (const l of countLines(c)) say(l);
    const by = {};
    for (const g of c.gaps) (by[`${g.screen}: ${whyWords(g.why)}`] ??= []).push(`${g.role} ${g.width} ${g.lang}`);
    for (const [k, v] of Object.entries(by)) say(`  ${k} (${v.length})`);
    if (c.unnamed.length) say(`  no name in each language: ${c.unnamed.join(", ")}`);
    if (c.modulesUnnamed.length) say(`  modules with no name in each language (a warning): ${c.modulesUnnamed.join(", ")}`);
    if (c.stale.length) say(`  older than their screen's code (a warning): ${c.stale.length} pictures of ${[...new Set(c.stale.map((x) => x.split(".")[0]))].join(", ")}: take them again with brain shots --stale`);
    const ok = c.share >= share && !c.unnamed.length;
    say(ok ? `done: ${Math.round(c.share * 100)} % of the pictures that can be taken, and every screen named` : `not done: ${Math.round(c.share * 100)} % of the pictures that can be taken (${Math.round(share * 100)} % is asked for)${c.unnamed.length ? `, and screens without their names: ${c.unnamed.length}` : ""}`);
    return ok ? 0 : 1;
  }
  if (command === "memory") {
    const { data } = await build(root);
    say(rest.includes("--json") ? JSON.stringify(data["brain.json"], null, 2) : data["brain.md"]);
    return 0;
  }
  const value = (name) => (rest.includes(name) ? (rest[rest.indexOf(name) + 1] ?? "") : null);
  if (command === "snap" || command === "sketch") {
    if (!/^\d+$/.test(rest[0] ?? "") || (command === "snap" && !rest[1])) {
      say("brain snap <order> <screen id> [--role <role>] [--width 390|1280] [--lang <xx>] [--state <id>] [--v <k>] [--to <name>.html] [--site] · brain sketch <order>");
      return 2;
    }
    if (command === "sketch") {
      const faults = await sketchReview(root, rest[0]);
      say(faults.length ? `brain sketch #${rest[0]}: ${faults.length} to mend` : `brain sketch #${rest[0]}: its form is whole. What it shows is for eyes to judge`);
      for (const f of faults) say(`  ${f}`);
      return faults.length ? 1 : 0;
    }
    const r = await snap(root, Number(rest[0]), rest[1], { role: value("--role"), width: Number(value("--width") ?? 1280), lang: value("--lang"), state: value("--state"), v: value("--v"), to: value("--to"), site: rest.includes("--site") ? office(root).testSite || null : null });
    say(`brain snap: ${r.file} (${Math.round(r.bytes / 1024)} KB, ${r.masked} covered): ${r.stamp}`);
    return 0;
  }
  if (command === "shots") {
    const onSite = rest.includes("--site");
    const r = await shots(root, { only: rest.filter((x) => !x.startsWith("--")), missing: rest.includes("--missing"), stale: rest.includes("--stale"), site: onSite ? office(root).testSite || null : null });
    say(`brain shots: ${r.made.length} pictures in brain/shots/, from ${onSite ? "the test site" : "a local build"}${r.missed.length ? `; ${r.missed.length} not taken:` : ""}`);
    for (const m of r.missed) say(`  ${m}`);
    return r.missed.length ? 1 : 0;
  }
  say("brain generate [--data] · brain data · brain check [--strict] · brain done [--share 0.8] · brain shots [--site] [--missing] [--stale] [<screen id>…] · brain snap <order> <screen id> · brain sketch <order> · brain memory [--json]");
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error) => {
      console.error(`brain: it could not run: ${error.message}`);
      process.exitCode = 2;
    },
  );
}
