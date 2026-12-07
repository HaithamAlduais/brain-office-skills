// The screen map, complete by rule (bundle 0.3.0): every screen is a tile that has a picture or says why not, every
// screen and sketch has a name in words, every sketch is on the map with its stage, and the closing check counts.
// Each test makes a repository of its own in the system's temporary folder; nothing reaches the network, and the capture
// runs against a stand-in browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, coverage, main, orders, phrasesOf, review, shots, shownAsIs, titleIn } from "../skills/brain/brain-ui/brain.mjs";

const put = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), typeof text === "string" ? text : JSON.stringify(text));
};
const done = (root) => rmSync(root, { recursive: true, force: true });

/** A library: a home for everyone, a list and one book for members, and a setup for a person with no role. */
function library(more = {}) {
  const root = mkdtempSync(join(tmpdir(), "brain-map-"));
  execFileSync("git", ["-c", "init.defaultBranch=test", "init", "-q"], { cwd: root });
  put(root, "package.json", { name: "library" });
  put(root, "brain/office.json", { repo: "someone/library", app: ".", testSite: "http://library.test", languages: ["en", "ar"], langStorage: "library-lang", ...more });
  for (const p of ["", "books/", "books/[id]/", "setup/"]) put(root, `app/${p}page.tsx`, "export default function P() { return null; }\n");
  put(root, "brain/readers/screens.mjs", `export default () => ({ screens: { "/books": { roles: ["member"] }, "/books/[id]": { roles: ["member"] }, "/setup": { roles: ["no-role"] } } });\n`);
  put(root, "words.ts", "Books Home One book Open\n");
  put(root, "brain/readers/signin.mjs", `export const madeUp = { words: ["words.ts"], data: [] };\nexport default async (context, base, role) => { context.role = role; };\n`);
  return root;
}
const NAMES = { home: { names: { en: "Home", ar: "الرئيسية" } }, books: { names: { en: "Books", ar: "الكتب" } }, booksId: { names: { en: "One book", ar: "كتاب" } }, setup: { names: { en: "Set up", ar: "الإعداد" } } };

/** A browser that only remembers: what was opened, as whom and in which language. `lands` sends a path elsewhere. */
function standIn(root, { lands = {}, deaf = false } = {}) {
  put(root, "node_modules/playwright/package.json", { name: "playwright", main: "index.js" });
  put(
    root,
    "node_modules/playwright/index.js",
    `const fs = require("fs"); const log = []; globalThis.__opened = log; const lands = ${JSON.stringify(lands)};
exports.chromium = { launch: async () => ({ close: async () => { globalThis.__closed = (globalThis.__closed ?? 0) + 1; }, newContext: async () => {
  const ctx = { lang: "en", role: null, close: async () => {}, addCookies: async ([c]) => { ctx.lang = c.value; }, addInitScript: async (_f, [k, v]) => { if (!${deaf}) ctx.lang = v; ctx.key = k; },
    request: { get: async () => ({ ok: () => true, json: async () => ({ sha: "abc1234def" }) }) },
    newPage: async () => { let url = ""; return {
      goto: async (u) => { if (globalThis.__hang > 0) { globalThis.__hang -= 1; await new Promise(() => {}); } const x = new URL(u); url = x.origin + (lands[x.pathname] ?? x.pathname) + x.search; log.push({ path: x.pathname + x.search, role: ctx.role, lang: ctx.lang, key: ctx.key }); },
      url: () => url, close: async () => {}, waitForLoadState: async () => {}, keyboard: { press: async () => {} },
      getByRole: (_r, o) => ({ first: () => ({ click: async () => { log.push({ pressed: o.name, lang: ctx.lang }); } }) }),
      evaluate: async (f, a) => (String(f).includes("direction") ? ctx.lang === "ar" : String(f).includes("createTreeWalker") ? { texts: globalThis.__late > 0 && globalThis.__late-- ? ["Nora Person"] : [], uploaded: 0 } : (a?.which?.length ?? 0)),
      screenshot: async ({ path }) => { globalThis.__taken = (globalThis.__taken ?? 0) + 1; fs.writeFileSync(path, "a picture"); } }; } };
  return ctx; } }) };\n`,
  );
}
const files = (root) => (existsSync(join(root, "brain/shots")) ? execFileSync(process.execPath, ["-e", "console.log(require('fs').readdirSync('brain/shots').join('\\n'))"], { cwd: root, encoding: "utf8" }).trim().split("\n") : []);

// ── names ────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("a title goes under the language its own letters are of, and a name quoted in it does not change that", () => {
  assert.deepEqual(titleIn("قائمة الكتب"), { ar: "قائمة الكتب" });
  assert.deepEqual(titleIn("The list of books"), { en: "The list of books" });
  assert.deepEqual(titleIn("«اطلب» on one book"), { en: "«اطلب» on one book" });
  assert.deepEqual(titleIn("نص يذكر Google"), { ar: "نص يذكر Google" });
  assert.deepEqual(titleIn({ en: "Books", ar: "الكتب", x: 1 }), { en: "Books", ar: "الكتب" });
  for (const none of ["", "  ", null, undefined, {}, { en: " " }, 7]) assert.equal(titleIn(none), null);
});

test("brain/screens.json names a screen in each language; a screen with only an id, and a name for no screen, are said", async () => {
  const root = library();
  try {
    assert.match((await review(root)).warned.join("\n"), /4 of 4 screens have no name in each language: home, books, booksId, setup/);
    put(root, "brain/screens.json", { ...NAMES, books: { names: { en: "Books" } }, gone: { names: { en: "x", ar: "س" } } });
    const r = await review(root);
    assert.match(r.warned.join("\n"), /1 of 4 screens have no name in each language: books /);
    assert.match(r.warned.join("\n"), /brain\/screens\.json: gone is no screen/);
    assert.equal((await build(root)).map.screens.find((s) => s.id === "booksId").names.ar, "كتاب");
    put(root, "brain/screens.json", "{ broken");
    assert.match((await review(root)).warned.join("\n"), /brain\/screens\.json could not be read/);
  } finally {
    done(root);
  }
});

// ── the orders on the map ────────────────────────────────────────────────────────────────────────────────────────────

test("an order's stage is read from the file the master writes, with no token; a word that is no stage is none, and is said", async () => {
  const root = library();
  try {
    put(root, "brain/orders/7/sketch.json", { issue: 7, title: "قائمة جديدة", screens: [{ id: "bookShelf", title: "الرف" }, { id: "bare" }] });
    put(root, "brain/orders/7/order.json", { stage: "on-test" });
    const one = async () => (await build(root)).data["orders.json"].orders[0];
    assert.equal((await one()).stage, "on-test");
    assert.deepEqual((await one()).title, { ar: "قائمة جديدة" }, "an Arabic title is never filed as English");
    assert.deepEqual((await one()).sketch.screens.map((s) => [s.title, s.named]), [[{ ar: "الرف" }, true], [null, false]]);
    let said = (await review(root)).warned.join("\n");
    assert.match(said, /orders\/7\/sketch\.json: the screen bare has only an id/);
    assert.match(said, /orders\/7\/sketch\.json: the screen bookShelf has no title in en/);
    assert.ok(!/orders\/7: no stage/.test(said));
    for (const bad of [{ stage: "finished" }, {}, "{ broken"]) {
      put(root, "brain/orders/7/order.json", bad);
      assert.equal((await one()).stage, null);
      assert.match((await review(root)).warned.join("\n"), /brain\/orders\/7: no stage/);
    }
    put(root, "brain/orders/7/order.json", { stage: "released", title: { en: "A new list", ar: "قائمة" } });
    assert.deepEqual((await one()).title, { en: "A new list", ar: "قائمة" }, "the order's own title wins");
  } finally {
    done(root);
  }
});

const PAGE = readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/brain.js", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
const part = (name) => {
  const at = PAGE.indexOf(`  const ${name} = `);
  assert.ok(at >= 0, name);
  const one = PAGE.slice(at).split("\n")[0];
  if (one.trimEnd().endsWith(";") && !one.trimEnd().endsWith("{")) return one;
  const rest = PAGE.slice(at);
  // a body in braces ends at its own closing line; an arrow with one expression at that expression's last line
  if (one.trimEnd().endsWith("{")) return rest.slice(0, rest.indexOf("\n  };\n") + 6);
  const lines = rest.split("\n");
  return lines.slice(0, lines.findIndex((l, i) => i && l.endsWith(";")) + 1).join("\n");
};
const pageParts = (names, lang = "en") => new Function("named", "t", "lang", "ORDERS", `${names.map(part).join("\n")}\nreturn { ${names.join(", ")} };`);
const named = (lang) => (n, f = "") => (n ? (n[lang] ?? n.en ?? f) : f);

test("a screen with no name reads as the words of its id, never the bare id and never its module's name on every tile", () => {
  const { wordsOf, screenName, screenTitle } = pageParts(["wordsOf", "screenTitle", "screenName"])(named("en"), (k) => k, "en", []);
  assert.equal(wordsOf("bookShelfOfMember"), "Book shelf of member");
  assert.equal(wordsOf("book-shelf"), "Book shelf");
  assert.equal(screenName({ id: "bookShelf", module: "books", names: null }), "Book shelf");
  assert.equal(screenName({ id: "bookShelf", names: { en: "The shelf" } }), "The shelf");
  assert.equal(screenTitle({ ar: "الرف" }, "bookShelf"), "الرف", "a title in another language before the words of an id");
  assert.equal(screenTitle(null, "bookShelf"), "Book shelf");
});

test("every sketch has its lane: a change, a brand-new screen tied to nothing, one drawn as pictures only", () => {
  const { lanesOfSketches } = pageParts(["lanesOfSketches"])(named("en"), (k) => k, "en", []);
  const os = [
    { n: 1, screensTouched: ["books"], sketch: { screens: [{ id: "booksNew", replaces: "books" }] }, pictures: [] },
    { n: 2, screensTouched: [], sketch: { screens: [{ id: "shelf" }] }, pictures: [] },
    { n: 3, screensTouched: ["home"], sketch: null, pictures: [{ screen: "home" }] },
    { n: 4, screensTouched: [], sketch: null, pictures: [] },
  ];
  const at = { ids: new Set(["home", "books"]), order: "", stage: "", filtered: false, stageOf: (n) => (n === 2 ? "on-test" : "accepted") };
  assert.deepEqual(lanesOfSketches(os, at).map((o) => o.n), [1, 2, 3]);
  assert.deepEqual(lanesOfSketches(os, { ...at, stage: "on-test" }).map((o) => o.n), [2]);
  assert.deepEqual(lanesOfSketches(os, { ...at, order: "none" }), []);
  assert.deepEqual(lanesOfSketches(os, { ...at, ids: new Set(["books"]), filtered: true }).map((o) => o.n), [1], "a role's or a module's filter leaves what touches its screens");
});

test("a sketch's screen is tied to the screen it changes even when nobody wrote the arrow, and its title is words", () => {
  const { sketchArrows, sketchScreens } = pageParts(["wordsOf", "screenTitle", "sketchScreens", "sketchArrows"])(named("en"), (k) => k, "en", []);
  const o = { n: 5, screensTouched: ["books"], pictures: [], sketch: { screens: [{ id: "booksNew", replaces: "books", title: { en: "Books, sorted" } }, { id: "shelf", title: { en: "Shelf" } }], arrows: [{ from: "books", to: "shelf", label: "«Open»" }] } };
  const pos = { books: {}, "#5:booksNew": {}, "#5:shelf": {} };
  assert.deepEqual(sketchArrows(o, pos, "changes").map((x) => [x.from, x.to, x.label]), [["books", "#5:shelf", "«Open»"], ["books", "#5:booksNew", "changes"]]);
  assert.deepEqual(sketchScreens(o, (id) => id).map((x) => x.title), ["Books, sorted", "Shelf"]);
  assert.ok(!PAGE.includes("esc(p.title ?? p.sid)"), "no title printed raw: an {en, ar} one read «[object Object]»");
});

test("an order's stage on the page: the issue's where issues are read, else its own file's, and «released» only its file says", () => {
  const { stageOf } = pageParts(["stageOf"])(named("en"), (k) => k, "en", [{ n: 1, stage: "on-test" }, { n: 2, stage: "released" }, { n: 3, stage: null }]);
  assert.equal(stageOf(null, 1), "on-test");
  assert.equal(stageOf([{ n: 1, stage: "ready" }], 1), "ready");
  assert.equal(stageOf([{ n: 2, stage: "on-test" }], 2), "released");
  assert.equal(stageOf(null, 3), null);
});

// ── the pictures ─────────────────────────────────────────────────────────────────────────────────────────────────────

test("the capture takes every role, both widths and every language, a parameter from its sample, and says each it cannot", async () => {
  const root = library();
  standIn(root);
  try {
    put(root, "brain/screens.json", { ...NAMES, booksId: { ...NAMES.booksId, sample: { id: "book-1" } } });
    globalThis.__opened = [];
    const r = await shots(root, { site: "http://library.test" });
    const opened = globalThis.__opened.filter((x) => x.path);
    assert.equal(r.made.length, 12, "three screens that open, at two widths, in two languages");
    for (const lang of ["en", "ar"]) assert.equal(opened.filter((x) => x.path === "/books/book-1" && x.lang === lang && x.role === "member").length, 2, lang);
    assert.ok(opened.every((x) => x.key === "library-lang"));
    assert.equal(r.missed.length, 4, "setup, for a person with no role");
    const record = JSON.parse(readFileSync(join(root, "brain/shots/booksId.member.390.ar.png.json"), "utf8"));
    assert.deepEqual([record.path, record.at, record.served, record.lang], ["/books/[id]", "/books/[id]", "abc1234def", "ar"], "a sample's value is in no record");
    assert.ok(record.taken);
    const { map, data } = await build(root);
    assert.equal(map.shots.find((x) => x.screen === "booksId").served, "abc1234def");
    assert.equal(data["coverage.json"].pictures, 12);
    assert.equal(data["map.json"].screens.find((s) => s.id === "setup").why.code, "failed");
    assert.equal(data["map.json"].screens.find((s) => s.id === "books").why, null);
  } finally {
    done(root);
  }
});

test("a language that cannot be asked for, or that the page did not turn to, is said and never passed off", async () => {
  for (const [more, deaf, words] of [[{ langStorage: undefined }, false, /cannot be asked for «ar»/], [{}, true, /did not turn to «ar»/]]) {
    const root = library(more);
    standIn(root, { deaf });
    try {
      const r = await shots(root, { only: ["home"], site: "http://library.test" });
      assert.deepEqual(r.made, ["home.public.390.en.png", "home.public.1280.en.png"]);
      assert.equal(r.missed.filter((x) => words.test(x)).length, 2, String(words));
    } finally {
      done(root);
    }
  }
});

test("a page that opened another page is no picture of it: not kept when taken, and an old one is not counted", async () => {
  const root = library();
  standIn(root, { lands: { "/books": "/" } });
  try {
    const r = await shots(root, { only: ["books"], site: "http://library.test" });
    assert.equal(r.made.length, 0);
    assert.match(r.missed[0], /the product opened \/ instead/);
    assert.deepEqual((await build(root)).data["map.json"].screens.find((s) => s.id === "books").why, { code: "elsewhere", at: "/" });
    // one kept by an earlier version of this program
    put(root, "brain/shots/books.member.390.en.png", "x");
    put(root, "brain/shots/books.member.390.en.png.json", { screen: "books", path: "/books", at: "/", madeUp: "yes" });
    assert.equal((await build(root)).map.shots.length, 0);
    // unless the screen is meant to go on to that page
    put(root, "brain/screens.json", { books: { lands: "/" } });
    assert.equal((await build(root)).map.shots.length, 1);
  } finally {
    done(root);
  }
});

test("a state is a picture of its own: a tab by its query, a dialog by the button's words in the page's language", async () => {
  const root = library();
  standIn(root);
  try {
    put(root, "brain/screens.json", { home: { names: NAMES.home.names, states: [{ id: "open-only", en: "Open only", ar: "المفتوح", query: "tab=open" }, { id: "dialog", en: "Dialog", ar: "نافذة", press: { en: "Open", ar: "افتح" } }, { id: "empty", en: "Empty", ar: "فارغة" }] } });
    globalThis.__opened = [];
    const r = await shots(root, { only: ["home"], site: "http://library.test" });
    assert.equal(r.made.length, 12, "the screen and two states; a state that says no way in is not guessed");
    assert.ok(globalThis.__opened.some((x) => x.path === "/?tab=open"));
    assert.deepEqual([...new Set(globalThis.__opened.filter((x) => x.pressed).map((x) => `${x.lang}:${x.pressed}`))].sort(), ["ar:افتح", "en:Open"]);
    const { map, data } = await build(root);
    assert.equal(map.shots.filter((x) => x.state === "dialog").length, 4);
    assert.equal(data["coverage.json"].pictures, 4, "a state's picture is not the screen's");
  } finally {
    done(root);
  }
});

test("a sample that must not be written is the sign-in reader's: used, and in no record, line or file", async () => {
  const root = library();
  standIn(root);
  try {
    put(root, "brain/readers/signin.mjs", `export const madeUp = { words: ["words.ts"], data: [] };\nexport const samples = () => ({ booksId: { id: "k3pt-v4lue" } });\nexport default async () => {};\n`);
    const r = await shots(root, { only: ["booksId"], site: "http://library.test" });
    assert.equal(r.made.length, 4);
    for (const f of files(root)) assert.ok(!readFileSync(join(root, "brain/shots", f), "utf8").includes("k3pt-v4lue") && !f.includes("k3pt-v4lue"), f);
    assert.ok(!r.missed.join("\n").includes("k3pt-v4lue"));
  } finally {
    done(root);
  }
});

test("only what is missing is taken with --missing, and a slot taken at last loses its reason", async () => {
  const root = library();
  standIn(root);
  try {
    await shots(root, { only: ["books"], site: "http://library.test" });
    rmSync(join(root, "brain/shots/books.member.390.ar.png"));
    rmSync(join(root, "brain/shots/books.member.390.ar.png.json"));
    put(root, "brain/shots/missed.json", { missed: { "books.member.390.ar": { code: "failed", say: "late" }, "gone.member.390.ar": { code: "notYet" } } });
    const r = await shots(root, { only: ["books"], missing: true, site: "http://library.test" });
    assert.deepEqual(r.made, ["books.member.390.ar.png"]);
    assert.ok(!existsSync(join(root, "brain/shots/missed.json")), "nothing is missed any more, and a screen that is gone leaves nothing");
  } finally {
    done(root);
  }
});

// ── the count ────────────────────────────────────────────────────────────────────────────────────────────────────────

test("the closing check counts pictures and names, names each gap's reason, and refuses «done» under the share", async () => {
  const root = library();
  standIn(root);
  const run = async (...args) => {
    const said = [];
    const code = await main(args, { cwd: root, say: (l) => said.push(l) });
    return { code, said: said.join("\n") };
  };
  try {
    put(root, "brain/screens.json", NAMES);
    let r = await run("done");
    assert.equal(r.code, 1);
    assert.match(r.said, /pictures: 0 of 16 .*4 of 4 screens have none/);
    assert.match(r.said, /names: 4 of 4/);
    assert.match(r.said, /booksId: needs a sample for \[id\] \(4\)/);
    assert.match(r.said, /not done: 0 %/);
    put(root, "brain/screens.json", { ...NAMES, booksId: { ...NAMES.booksId, sample: { id: "book-1" } }, setup: { ...NAMES.setup, waits: { en: "a test person with no role", ar: "شخص تجريبي بلا دور" } } });
    await shots(root, { site: "http://library.test" });
    r = await run("done");
    assert.equal(r.code, 0, r.said);
    assert.match(r.said, /pictures: 12 of 16 .*4 wait for a person/);
    assert.match(r.said, /setup: waits for a person: a test person with no role \(4\)/);
    const check = await run("check");
    assert.match(check.said, /^office\/brain: passed/);
    assert.match(check.said, /pictures: 12 of 16/);
    put(root, "brain/screens.json", { ...NAMES, home: {}, booksId: { ...NAMES.booksId, sample: { id: "book-1" } } });
    r = await run("done", "--share", "0.5");
    assert.equal(r.code, 1, "a screen with no name is not done, whatever the pictures");
    assert.match(r.said, /no name in each language: home/);
    assert.equal((await run("done", "--share", "2")).code, 2);
  } finally {
    done(root);
  }
});

test("coverage: a screen of developers is not counted; with nothing that can be taken, the share is whole", () => {
  const c = coverage({ screens: [{ id: "dev", dev: true, roles: ["public"], path: "/dev" }, { id: "x", roles: ["public"], path: "/x", names: { en: "X" }, waits: { en: "a" } }], shots: [], langs: ["en"] });
  assert.deepEqual([c.of, c.pictures, c.waits, c.share, c.screens, c.named], [2, 0, 2, 1, 1, 1]);
});

test("a tile with no picture says why in words, in both languages, and no live page is laid over a picture unasked", () => {
  const words = JSON.parse(readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/words.json", import.meta.url)), "utf8"));
  for (const lang of ["en", "ar"]) {
    const t = (k, v = {}) => words[lang][k].replace(/\{(\w+)\}/g, (_, x) => v[x]);
    const { whyNone } = pageParts(["whyNone"])(named(lang), t, lang, []);
    assert.ok(whyNone({}).includes("brain shots"));
    assert.ok(whyNone({ why: { code: "sample", param: "id" } }).includes("[id]"));
    assert.ok(whyNone({ why: { code: "elsewhere", at: "/home" } }).includes("/home"));
    assert.ok(whyNone({ why: { code: "waits", say: { en: "a key", ar: "مفتاح" } } }).includes(lang === "ar" ? "مفتاح" : "a key"));
  }
  assert.ok(!/class="noshot[^"]*"[^>]*>\$\{mono\(/.test(PAGE), "no tile shows only its path");
  assert.ok(PAGE.includes("if (!liveOn) return;"));
});

test("orders() reads a folder that holds only pictures, with its title from its words", () => {
  const root = library();
  try {
    put(root, "brain/orders/9/sketch.md", "# ترتيب القائمة   (round 2)\n");
    put(root, "brain/orders/9/books.with-data.after.390.ar.png", "x");
    const [o] = orders(root, ["brain/orders/9/sketch.md", "brain/orders/9/books.with-data.after.390.ar.png"]);
    assert.deepEqual([o.title, o.screensTouched], [{ ar: "ترتيب القائمة" }, ["books"]]);
  } finally {
    done(root);
  }
});

test("an order known in one language only is shown in it on the other's page: its title and its pictures, never «#5» alone", () => {
  const make = new Function("named", "t", "lang", "SITE", "width", "picUrl", `${["newestPictured", "orderPic", "orderTitle"].map(part).join("\n")}\nreturn { orderPic, orderTitle };`);
  const { orderPic, orderTitle } = make(named("en"), (k) => k, "en", { languages: ["en", "ar"] }, () => 1280, (p) => p.file);
  const pic = (v, width, lang) => ({ view: "after", v, width, lang, screen: "books", state: "with-data", file: `v${v}.${width}.${lang}` });
  const o = { n: 5, title: { ar: "عدد الكتب" }, pictures: [pic(1, 390, "ar"), pic(2, 390, "ar"), pic(2, 1280, "ar")] };
  assert.equal(orderTitle(o, null), "عدد الكتب");
  assert.equal(orderPic(o, "books", "after"), "v2.1280.ar", "the newest version's, at the width asked for");
  assert.equal(orderTitle({ n: 6, title: null }, null), "#6");
});

test("a sketch stands beside the screen it changes, a new screen beside the one it is reached from, and one tied to nothing in a band of its own", () => {
  const { bandsOf } = pageParts(["wordsOf", "screenTitle", "sketchScreens", "bandsOf"])(named("en"), (k) => k, "en", []);
  const lanes = [{ role: "member", screens: [{ id: "home" }, { id: "books" }] }, { role: "librarian", screens: [] }];
  const o = (n, screens, arrows = []) => ({ n, screensTouched: [], pictures: [], sketch: { screens, arrows } });
  const bands = bandsOf(lanes, [o(1, [{ id: "booksNew", replaces: "books" }, { id: "booksDone" }]), o(2, [{ id: "shelf" }], [{ from: "home", to: "shelf" }]), o(3, [{ id: "alone" }]), { n: 4, screensTouched: ["home"], sketch: null, pictures: [{ screen: "home" }] }], (id) => id);
  const read = (b) => b.tiles.map((x) => (x.s ? x.s.id : `#${x.o.n}:${x.sid}`));
  assert.deepEqual(bands.map((b) => [b.role, read(b)]), [["member", ["home", "#2:shelf", "#4:home", "books", "#1:booksNew", "#1:booksDone"]], [null, ["#3:alone"]]]);
});

test("the map opens as wide as the window, from its top: it is read at once, not fitted into specks", () => {
  assert.ok(PAGE.includes("} else opening();"));
  assert.match(PAGE, /const per = Math\.max\(2, Math\.floor\(\(canvas\.clientWidth \/ READ/);
});

test("a page only a phone shows is asked for at a phone's width only, and counted so", async () => {
  const root = library();
  standIn(root);
  try {
    put(root, "brain/screens.json", { books: { ...NAMES.books, widths: [390] }, home: { ...NAMES.home, widths: [77] } });
    const r = await shots(root, { only: ["books"], site: "http://library.test" });
    assert.deepEqual(r.made, ["books.member.390.en.png", "books.member.390.ar.png"]);
    const c = (await build(root)).coverage;
    assert.deepEqual([c.of, c.gaps.filter((g) => g.screen === "books").length, c.gaps.filter((g) => g.screen === "home").length], [14, 0, 4], "a width that is none of the two changes nothing");
  } finally {
    done(root);
  }
});

test("a role that cannot see the sample's record has one of its own", async () => {
  const root = library();
  standIn(root);
  try {
    put(root, "brain/readers/screens.mjs", `export default () => ({ screens: { "/books/[id]": { roles: ["member", "librarian"] } } });\n`);
    put(root, "brain/screens.json", { booksId: { ...NAMES.booksId, sample: { id: "book-1" }, sampleFor: { librarian: { id: "book-2" } } } });
    globalThis.__opened = [];
    await shots(root, { only: ["booksId"], site: "http://library.test" });
    assert.deepEqual([...new Set(globalThis.__opened.filter((x) => x.path).map((x) => `${x.role} ${x.path}`))].sort(), ["librarian /books/book-2", "member /books/book-1"]);
    put(root, "brain/screens.json", { booksId: { sampleFor: { librarian: { id: "book-2" } } } });
    rmSync(join(root, "brain/shots"), { recursive: true });
    const gaps = (await build(root)).coverage.gaps.filter((g) => g.screen === "booksId");
    assert.deepEqual([...new Set(gaps.map((g) => `${g.role} ${g.why.code}`))].sort(), ["librarian notYet", "member sample"]);
  } finally {
    done(root);
  }
});

test("order.json names a sketch's screens in the language its accepted sketch lacks, and keeps the one it has", async () => {
  const root = library();
  try {
    put(root, "brain/orders/7/sketch.json", { issue: 7, title: "قائمة", screens: [{ id: "shelf", title: "الرف" }, { id: "bare" }] });
    put(root, "brain/orders/7/order.json", { stage: "accepted", title: { en: "A list", ar: "قائمة" }, screens: { shelf: { en: "The shelf" }, bare: { en: "Bare", ar: "فارغ" } } });
    const [o] = (await build(root)).data["orders.json"].orders;
    assert.deepEqual(o.sketch.screens.map((s) => s.title), [{ ar: "الرف", en: "The shelf" }, { en: "Bare", ar: "فارغ" }]);
    assert.ok(!/orders\/7/.test((await review(root)).warned.join("\n")));
  } finally {
    done(root);
  }
});

test("the capture and the closing check read the screens alone: a product's other readers, however slow or broken, are not run", async () => {
  const root = library();
  standIn(root);
  try {
    for (const r of ["api", "db", "roles", "journeys"]) put(root, `brain/readers/${r}.mjs`, `globalThis.__ran = "${r}"; export default () => { throw new Error("${r} was read"); };\n`);
    put(root, "brain/screens.json", { ...NAMES, booksId: { ...NAMES.booksId, sample: { id: "book-1" } } });
    globalThis.__ran = null;
    assert.equal((await shots(root, { site: "http://library.test" })).made.length, 12);
    const said = [];
    await main(["done"], { cwd: root, say: (l) => said.push(l) });
    assert.match(said.join("\n"), /pictures: 12 of 16/);
    assert.equal(globalThis.__ran, null);
  } finally {
    done(root);
  }
});

test("figures are covered where the product asks for it: a count, a sum, a date; a long made-up number stays", () => {
  const at = { known: new Set(["loans", "books", "due", "from"]), data: "insert into card values ('LIB-CARD-2026-48213907', 31, 1198)" };
  for (const x of ["31", "SAR 1,198.00", "Loans 31", "From 12 December", "٤٥ كتاب", "45"]) assert.equal(shownAsIs(x, { ...at, figures: false }), false, x);
  for (const x of ["Loans", "due from books", "LIB-CARD-2026-48213907"]) assert.equal(shownAsIs(x, { ...at, figures: false }), true, x);
  assert.equal(shownAsIs("Loans 31", at), true, "only where it is asked for");
});

test("a sentence that stands whole in the product's code is shown, one that only looks like it is not", () => {
  const phrases = phrasesOf('// a person\'s note\nconst q = { a: "Pay within 14 days of the day you return it.", c: "20% of each loan", b: "All" };\nexport const P = () => <p>\n  How do I return\n  a book?\n</p>;');
  const at = { known: new Set(["days"]), data: "", figures: false, phrases };
  for (const x of ["Pay within 14 days of the day you return it.", "All", "How do I return a book?"]) assert.equal(shownAsIs(x, at), true, x);
  for (const x of ["Pay within 15 days.", "20% of each loan", "Al", "14", "Nora returned a book"]) assert.equal(shownAsIs(x, at), false, x);
});

test("a page that draws itself again after its covers: the picture is taken again, or not kept", async () => {
  const root = library();
  standIn(root);
  try {
    globalThis.__taken = 0;
    globalThis.__late = 2; // covered once before the picture, and once more found after it
    await shots(root, { only: ["books"], missing: true, site: "http://library.test" });
    const all = readdirSync(join(root, "brain/shots")).filter((f) => f.endsWith(".png"));
    assert.equal(globalThis.__taken, all.length + 1, "one picture was taken twice");
    for (const f of all) rmSync(join(root, "brain/shots", f));
    globalThis.__late = 1e9;
    const r = await shots(root, { only: ["books"], site: "http://library.test" });
    assert.deepEqual(r.made, []);
    assert.ok(!readdirSync(join(root, "brain/shots")).some((f) => f.endsWith(".png")), "a picture that is not sure is not kept");
  } finally {
    globalThis.__late = 0;
    done(root);
  }
});

test("a browser that never answers is closed, and what is left is asked of a new one; one that always hangs is said", async () => {
  const root = library();
  standIn(root);
  try {
    globalThis.__hang = 1;
    globalThis.__closed = 0;
    const r = await shots(root, { only: ["books"], site: "http://library.test", limit: 8000 });
    assert.equal(new Set(r.made).size, readdirSync(join(root, "brain/shots")).filter((f) => f.endsWith(".png")).length);
    const missed = existsSync(join(root, "brain/shots/missed.json")) ? readFileSync(join(root, "brain/shots/missed.json"), "utf8") : "";
    assert.ok(r.made.length > 0 && !missed.includes("did not answer"), "nothing is missed for one hang");
    assert.equal(globalThis.__closed, 2, "the one that hung, and the last one");
    globalThis.__hang = 1e9;
    const none = await shots(root, { only: ["books"], site: "http://library.test", limit: 10 });
    assert.deepEqual(none.made, []);
    assert.match(JSON.stringify(JSON.parse(readFileSync(join(root, "brain/shots/missed.json"), "utf8"))), /did not answer/);
  } finally {
    globalThis.__hang = 0;
    done(root);
  }
});

test("a screen shown as another made-up person of the same role is signed in as that person, in a group of its own", async () => {
  const root = library();
  standIn(root);
  try {
    put(root, "brain/readers/signin.mjs", "export default async (context, base, role, person) => { context.role = role; (globalThis.__signed ??= []).push(role + ':' + (person ?? '')); }; export const madeUp = { words: ['words.ts'], data: [] };\n");
    put(root, "brain/screens.json", { books: { as: { member: "new-member" } } });
    globalThis.__signed = [];
    await shots(root, { only: ["books", "home"], site: "http://library.test" });
    assert.ok(globalThis.__signed.includes("member:new-member"), globalThis.__signed.join(" "));
    assert.ok(globalThis.__signed.some((x) => !x.endsWith(":new-member")), "the other screens as their usual person");
  } finally {
    done(root);
  }
});
