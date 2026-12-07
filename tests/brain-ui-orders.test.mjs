// What the bundle's program reads of an order and of the Brain, and what it refuses: what changed since a sketch was
// drawn or accepted, the state of each check, the journeys' decisions, the goals, the modules' names, what a picture
// always covers, pictures older than their screen, a saved page that is not the product's own, and the Brain as one file.
// Each test makes a repository of its own in the system's temporary folder; nothing reaches the network, and the capture
// runs against a stand-in browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { alwaysCovered, build, checksOf, checkState, coverInPage, decisionOf, generate, goalsOf, madeUpOf, main, maskAllButMadeUp, orders, readJourneys, review, savedFaults, screenNotes, shownAsIs, shots, sketchReview, snap, textsOfPage } from "../skills/brain/brain-ui/brain.mjs";

const put = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), typeof text === "string" ? text : JSON.stringify(text));
};
const done = (root) => rmSync(root, { recursive: true, force: true });
const git = (root, ...a) => execFileSync("git", ["-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "core.autocrlf=false", ...a], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commit = (root, words) => (git(root, "add", "-A"), git(root, "commit", "-qm", words), git(root, "rev-parse", "HEAD"));

function library() {
  const root = mkdtempSync(join(tmpdir(), "brain-orders-"));
  git(root, "-c", "init.defaultBranch=test", "init", "-q");
  put(root, ".gitignore", "node_modules/\n.brain/\n");
  put(root, "brain/office.json", { repo: "someone/library", app: ".", testSite: "http://library.test", languages: ["en", "ar"], langStorage: "library-lang" });
  for (const p of ["", "books/", "loans/"]) put(root, `app/${p}page.tsx`, "export default function P() { return null; }\n");
  put(root, "brain/screens.json", { home: { names: { en: "Home", ar: "الرئيسية" } }, books: { names: { en: "Books", ar: "الكتب" } }, loans: { names: { en: "Loans", ar: "الإعارات" } } });
  put(root, "words.ts", "Books Home Loans\n");
  put(root, "brain/readers/signin.mjs", `export const madeUp = { words: ["words.ts"], data: [] };\nexport default async () => {};\n`);
  return root;
}
/** A browser in a folder of its own that opens what it is asked, draws a picture, and saves a page. */
const STAND_IN = `const fs = require("fs"); const log = (globalThis.__opened ??= []);
exports.chromium = { launch: async () => ({ close: async () => {}, newContext: async () => { let lang = "en"; return { close: async () => {}, addCookies: async () => {}, addInitScript: async (_f, [, v]) => { lang = v; },
  request: { get: async () => ({ ok: () => true, json: async () => ({ sha: globalThis.__served ?? "" }) }) },
  newPage: async () => { let url = ""; return { goto: async (u) => { const x = new URL(u); url = x.origin + (globalThis.__lands?.[x.pathname] ?? x.pathname); log.push(x.pathname); }, url: () => url, close: async () => {}, waitForLoadState: async () => {}, keyboard: { press: async () => {} },
    evaluate: async (f, a) => (String(f).includes("savedInPage") ? { html: '<html><head></head><body><nav></nav><header></header><main>' + (globalThis.__left ?? "Books") + '</main></body></html>', marks: ["header", "nav"] } : String(f).includes("direction") ? lang === "ar" : String(f).includes("createTreeWalker") ? { texts: [], uploaded: 0 } : (a?.which?.length ?? 0)),
    screenshot: async ({ path }) => fs.writeFileSync(path, "a picture") }; } }; } }) };\n`;
function standIn(root) {
  put(root, "node_modules/playwright/package.json", { name: "playwright", main: "index.js" });
  put(root, "node_modules/playwright/index.js", STAND_IN);
}
const SKETCH = (base, more = "") => `# The number of books   (round 1)\nIssue: #7\nKind: change\nScreens touched: books\n${base ? `Base: ${base}\n` : ""}\n## What changes\n1. Above the list · the number\n\n## Checks\nWho may do it:        Given a member, when the list opens, then the number shows\nWhat must be refused:\n- Given no sign-in, when it is asked for,\n  then the sign-in opens\n- Given a wrong role, when it is asked for, then «no permission»\nWhat must stay:       none\n\n## Questions and answers\nOpen for the owner: none\n\n${more}`;

// ── an order ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test("base changed, look again: the code of a touched screen since the sketch's Base, and nothing else", async () => {
  const root = library();
  const moved = async () => (await build(root)).data["orders.json"].orders[0].moved;
  try {
    const base = commit(root, "the product");
    put(root, "brain/orders/7/sketch.md", SKETCH(base.slice(0, 9)));
    put(root, "app/loans/page.tsx", "export default function P() { return 1; }\n");
    commit(root, "another screen");
    assert.deepEqual(await moved(), { base: "same", screens: [], names: {}, afterAccept: null }, "another screen's change is not this order's");
    put(root, "app/books/page.tsx", "export default function P() { return 1; }\n");
    commit(root, "its screen");
    assert.deepEqual([(await moved()).screens, (await moved()).names], [["books"], { books: { en: "Books", ar: "الكتب" } }]);
    assert.equal((await moved()).base, "changed");
    put(root, "brain/orders/7/sketch.md", SKETCH(null));
    assert.equal((await moved()).base, "unsaid", "no Base counts as one nobody can compare");
    put(root, "brain/orders/7/sketch.md", SKETCH("0123456789"));
    assert.equal((await moved()).base, "unknown", "a clone without that commit says nothing for sure");
  } finally {
    done(root);
  }
});

test("a path with brackets is a file's name here, never a pattern", async () => {
  const root = library();
  try {
    put(root, "app/books/[id]/page.tsx", "export default function P() { return null; }\n");
    const base = commit(root, "the product");
    put(root, "brain/orders/7/sketch.md", SKETCH(base).replace("touched: books", "touched: booksId"));
    put(root, "app/books/[id]/page.tsx", "export default function P() { return 1; }\n");
    commit(root, "its screen");
    assert.deepEqual((await build(root)).data["orders.json"].orders[0].moved.screens, ["booksId"]);
  } finally {
    done(root);
  }
});

test("changed after accept: anything of the sketch but its stage, its pull requests and «Changes after accept»", async () => {
  const root = library();
  const one = async () => (await build(root)).data["orders.json"].orders[0];
  try {
    const base = commit(root, "the product");
    put(root, "brain/orders/7/sketch.md", SKETCH(base));
    put(root, "brain/orders/7/books.with-data.after.1280.en.png", "a picture");
    const seen = commit(root, "the sketch");
    assert.equal((await one()).seen, seen);
    put(root, "brain/orders/7/order.json", { stage: "accepted", accepted: { v: 2, at: seen } });
    put(root, "brain/orders/7/pulls.json", [{ n: 8, kind: "sketch", state: "merged", head: "abcdef1" }, { n: 9, kind: "build" }]);
    put(root, "brain/orders/7/sketch.md", `${SKETCH(base)}## Changes after accept\n1. «bigger» · @reader\n`);
    commit(root, "its stage");
    const o = await one();
    assert.deepEqual([o.accepted, o.moved.afterAccept], [{ v: 2, at: seen }, []]);
    assert.deepEqual(o.pulls, [{ n: 8, kind: "sketch" }, { n: 9, kind: "build" }], "no head and no state: GitHub has both");
    put(root, "brain/orders/7/books.with-data.after.1280.en.png", "another picture");
    put(root, "brain/orders/7/sketch.md", `${SKETCH(base).replace("the number shows", "nothing shows")}## Changes after accept\n1. «bigger» · @reader\n`);
    const later = commit(root, "changed in silence");
    assert.deepEqual((await one()).moved.afterAccept.sort(), ["books.with-data.after.1280.en.png", "sketch.md"]);
    assert.equal((await one()).seen, later, "what «accept» names moves with what is seen");
  } finally {
    done(root);
  }
});

test("the accepted checks: each line of the three lists, with what the build says of it", async () => {
  const said = checksOf(SKETCH("abc"));
  assert.deepEqual(said.map((c) => c.list), ["who", "refused", "refused"], "«none» is no check");
  assert.equal(said[1].says, "Given no sign-in, when it is asked for, then the sign-in opens");
  assert.deepEqual(checksOf("# x\n\n## Checks\n\n### Who may do it\n\n1. one\n2. two\n\n**What must stay:** three\n"), [{ list: "who", says: "one" }, { list: "who", says: "two" }, { list: "stay", says: "three" }]);
  assert.deepEqual(checksOf("# x\n"), []);
  assert.deepEqual(checkState("tested · shows the number"), { state: "tested", by: "shows the number" });
  assert.deepEqual(checkState("Not testable here · needs two members"), { state: "not-testable", by: "needs two members" });
  for (const x of ["tested", "fine · yes", "", null, 7]) assert.equal(checkState(x), null);
  const root = library();
  try {
    put(root, "brain/orders/7/sketch.md", SKETCH("abcdef1"));
    put(root, "brain/orders/7/order.json", { stage: "on-test", checks: ["tested · shows the number", "not testable here · no second role"] });
    const [o] = (await build(root)).data["orders.json"].orders;
    assert.deepEqual(o.checks.map((c) => [c.state, c.by]), [["tested", "shows the number"], ["not-testable", "no second role"], [null, null]]);
    assert.ok(!/order\.json: checks/.test((await review(root)).warned.join("\n")));
    put(root, "brain/orders/7/order.json", { stage: "on-test", checks: ["tested · a", "done", "tested · b", "tested · c"] });
    const warned = (await review(root)).warned.join("\n");
    assert.match(warned, /orders\/7\/order\.json: checks: 4 states for 3 checks/);
    assert.match(warned, /«done» is neither/);
  } finally {
    done(root);
  }
});

// ── journeys, goals, modules ─────────────────────────────────────────────────────────────────────────────────────────

test("a journey's decision and what is proposed are read; a line that is neither is said", async () => {
  assert.deepEqual(decisionOf("keep · @reader · people come for it · daily"), { what: "keep", by: "@reader", why: "people come for it · daily" });
  assert.deepEqual(decisionOf("Retire · 0012"), { what: "retire", by: null, why: "0012" });
  assert.deepEqual(decisionOf("change · from home", true), { what: "change", why: "from home" });
  assert.equal(decisionOf("maybe · @reader"), null);
  const text = "## 1.1 · Borrow — member\nDecision: keep · @reader · yes\n\n| n | who | screen | element | feature | next |\n|---|---|---|---|---|---|\n| 1 | member | `/books` | «Open» | — | — |\n\n## 1.2 · Pay — member\nProposed: change · from home\nDecision: perhaps\n";
  const [a, b] = readJourneys(text, [{ id: "books", path: "/books" }]).journeys;
  assert.equal(a.decision.what, "keep");
  assert.deepEqual([b.decision, b.proposed.what, b.wrong], [undefined, "change", ["Decision: perhaps"]]);
  const root = library();
  try {
    put(root, "brain/journeys.md", text);
    assert.match((await review(root)).warned.join("\n"), /journeys\.md: 1\.2: «Decision: perhaps» is no decision/);
    assert.deepEqual((await build(root)).data["journeys.json"].map((j) => [j.id, j.decision?.what ?? null, j.proposed?.what ?? null, j.screens]), [["1.1", "keep", null, ["books"]], ["1.2", null, "change", []]]);
  } finally {
    done(root);
  }
});

test("goals.md: each heading a goal, its milestones with a comma between them", () => {
  assert.deepEqual(goalsOf("# The goals\r\n\r\n## Borrow alone\r\nPurpose: the desk is closed\r\nMet when: 100 loans by 2027-03-01\r\nMilestones: MVP 1, MVP 2\r\n\r\n## Find a book\r\nMilestones:\r\nBudget: 40\r\n"), [
    { title: "Borrow alone", purpose: "the desk is closed", metWhen: "100 loans by 2027-03-01", milestones: ["MVP 1", "MVP 2"] },
    { title: "Find a book", purpose: "", metWhen: "", milestones: [] },
  ]);
  assert.deepEqual(goalsOf("# The goals\n\nnone yet\n"), []);
});

test("a module has names like a screen's, in brain/screens.json «modules»; one without them is a warning, never a refusal of «done»", async () => {
  const root = library();
  const said = [];
  const say = (l) => said.push(l);
  try {
    const names = JSON.parse(readFileSync(join(root, "brain/screens.json"), "utf8"));
    put(root, "brain/screens.json", { ...names, modules: { books: { en: "The books", ar: "الكتب" }, loans: { en: "Loans" }, gone: { en: "x", ar: "س" } } });
    const { map, coverage } = await build(root);
    assert.deepEqual(map.modules.books.names, { en: "The books", ar: "الكتب" });
    assert.deepEqual([coverage.modules, coverage.modulesNamed, coverage.modulesUnnamed], [3, 1, ["home", "loans"]]);
    const warned = (await review(root)).warned.join("\n");
    assert.match(warned, /2 of 3 modules have no name in each language: home, loans/);
    assert.match(warned, /screens\.json: modules: gone is no module/);
    assert.ok(!/modules is no screen/.test(warned), "the key is no screen's");
    assert.equal(await main(["done", "--share", "0.01"], { cwd: root, say }), 1, "no picture yet");
    assert.ok(said.includes("names: 3 of 3 screens named in each language; 1 of 3 modules"), said.join("\n"));
    assert.ok(said.some((l) => /modules with no name in each language \(a warning\): home, loans/.test(l)));
    assert.ok(!/modules|without their names/.test(said.at(-1)), "the refusal is the pictures'");
    // a product with a screen of that very id keeps its facts there too
    put(root, "brain/screens.json", { modules: { names: { en: "Modules", ar: "الوحدات" }, waits: "x", books: { en: "B", ar: "ب" } } });
    assert.deepEqual(screenNotes(root), { notes: { modules: { names: { en: "Modules", ar: "الوحدات" }, waits: "x" } }, modules: { books: { en: "B", ar: "ب" } }, wrong: null });
    // a person's names come first; the product's reader names only what they left unnamed
    put(root, "brain/readers/screens.mjs", `export default () => ({ modules: { books: { names: { en: "Reader", ar: "قارئ" } }, home: { names: { en: "Start", ar: "البداية" } } } });\n`);
    const built = (await build(root)).map.modules;
    assert.equal(built.books.names.en, "B");
    assert.equal(built.home.names.en, "Start");
  } finally {
    done(root);
  }
});

// ── the pictures ─────────────────────────────────────────────────────────────────────────────────────────────────────

test("an e-mail address is covered always, and what the product names, even where its seed, its words or its code hold it", () => {
  const at = { known: new Set(["books", "north", "branch", "loans"]), data: "insert into member values ('nora@library.test', 'North branch')", phrases: new Set(["Write to desk@library.test", "North branch"]) };
  for (const x of ["nora@library.test", "Write to desk@library.test", "مراسلة: desk@library.test"]) {
    assert.equal(shownAsIs(x, at), false, x);
    assert.equal(alwaysCovered(x), true, x);
  }
  assert.equal(shownAsIs("nora@library.test", { ...at, emails: true }), true, "unless the product says they are made up");
  for (const x of ["@reader", "2 @ 3", "books@"]) assert.equal(alwaysCovered(x), false, x);
  assert.equal(shownAsIs("North branch", at), true);
  for (const cover of [["north BRANCH"], ["North  branch"], [/^north/i], [/north/gi]]) for (const again of [1, 2]) assert.equal(shownAsIs("North branch", { ...at, cover }), false, `${cover[0]} (${again})`);
  assert.equal(shownAsIs("Books", { ...at, cover: ["north"] }), true);
});

test("the sign-in reader's covers: read, said in each record, and a list that is none is refused", () => {
  const root = library();
  try {
    const m = madeUpOf(root, { words: ["words.ts"], cover: ["North", /x/], emails: true });
    assert.deepEqual([m.cover.length, m.emails], [2, true]);
    assert.match(m.said, /what the product names is covered \(2\); only the product/);
    assert.match(madeUpOf(root, { words: ["words.ts"] }).said, /e-mail addresses are covered/);
    for (const cover of ["North", [""], [7]]) assert.throws(() => madeUpOf(root, { words: ["words.ts"], cover }), /is a list of words or regular expressions/);
  } finally {
    done(root);
  }
});

test("a field's hint is covered only for what must always be", async () => {
  const page = { evaluate: async (f, a) => (f === textsOfPage ? { texts: ["you@library.test", "Any hint", "Any text"], hints: [0, 1], uploaded: 0 } : f === coverInPage ? a.which : null) };
  assert.deepEqual(await maskAllButMadeUp(page, { words: ["books"], data: "", phrases: new Set() }, "http://library.test"), [0, 2]);
});

test("a picture older than its screen's code is said, and taken again by --stale alone", async () => {
  const root = library();
  standIn(root);
  const say = [];
  try {
    globalThis.__served = commit(root, "the product");
    await shots(root, { site: "http://library.test" });
    assert.deepEqual((await build(root)).coverage.stale, []);
    put(root, "app/books/page.tsx", "export default function P() { return 1; }\n");
    commit(root, "the list");
    const { coverage, map } = await build(root);
    assert.deepEqual(coverage.stale.sort(), ["books.public.1280.ar", "books.public.1280.en", "books.public.390.ar", "books.public.390.en"]);
    assert.ok(map.shots.filter((x) => x.screen !== "books").every((x) => !x.stale));
    await main(["done"], { cwd: root, say: (l) => say.push(l) });
    assert.ok(say.some((l) => /older than their screen's code \(a warning\): 4 pictures of books/.test(l)), say.join("\n"));
    globalThis.__served = git(root, "rev-parse", "HEAD");
    const r = await shots(root, { stale: true, site: "http://library.test" });
    assert.equal(r.made.length, 4);
    assert.ok(r.made.every((f) => f.startsWith("books.")));
    assert.deepEqual((await build(root)).coverage.stale, []);
  } finally {
    globalThis.__served = undefined;
    done(root);
  }
});

test("a product with no Playwright: a copy elsewhere on the machine, by NODE_PATH; without it, what to do is said", () => {
  const root = library();
  const elsewhere = mkdtempSync(join(tmpdir(), "brain-elsewhere-"));
  try {
    put(elsewhere, "node_modules/playwright/package.json", { name: "playwright", main: "index.js" });
    put(elsewhere, "node_modules/playwright/index.js", STAND_IN);
    commit(root, "the product");
    const run = (env) => spawnSync(process.execPath, [fileURLToPath(new URL("../skills/brain/brain-ui/brain.mjs", import.meta.url)), "shots", "--site", "books"], { cwd: root, encoding: "utf8", env: { ...process.env, NODE_PATH: "", ...env } });
    const without = run({});
    assert.match(without.stderr, /no Playwright in the product .* set NODE_PATH=<that folder>\/node_modules/);
    const r = run({ NODE_PATH: join(elsewhere, "node_modules") });
    assert.match(r.stdout, /brain shots: 4 pictures in brain\/shots\//, r.stderr);
  } finally {
    done(root);
    done(elsewhere);
  }
});

// ── a sketch of a change is the real page ────────────────────────────────────────────────────────────────────────────

test("a saved page is the product's own: its stamp, its frame, no script and nothing from outside", () => {
  const page = (body, frame = "header|nav|data-logo") => `<!doctype html><html><head><meta name="brain-snap" content="screen=books role=member width=1280 lang=en path=/books served=abc frame=${frame}"><style>nav{}</style></head><body>${body}</body></html>`;
  const whole = '<nav><i data-logo="x"></i></nav><header></header><main>Books</main>';
  assert.deepEqual(savedFaults(page(whole), new Set(["books"])), []);
  assert.match(savedFaults("<html><body>drawn by hand</body></html>")[0], /no stamp/);
  assert.match(savedFaults(page("<header></header><i data-logo></i>")).join(), /lost its «nav»/, "a style that names it is not it");
  assert.match(savedFaults(page("<nav></nav><header></header>")).join(), /lost its «data-logo»/);
  assert.match(savedFaults(page(whole), new Set(["home"])).join(), /names books, which is no screen/);
  assert.match(savedFaults(page(`${whole}<script>1</script>`)).join(), /holds a script/);
  for (const x of ['<img src="https://elsewhere.test/a.png">', '<img src=//elsewhere.test/a.png>', '<i style="background:url(https://elsewhere.test/a)"></i>']) assert.match(savedFaults(page(whole + x)).join(), /reaches outside/);
});

test("snap saves the real page with its stamp, and nothing where the product opened another", async () => {
  const root = library();
  standIn(root);
  const say = [];
  try {
    globalThis.__served = "4f1c2aa9";
    const r = await snap(root, 7, "books", { site: "http://library.test" });
    assert.equal(r.file, "brain/orders/7/books.after.html");
    const html = readFileSync(join(root, r.file), "utf8");
    assert.match(html, /<meta name="brain-snap" content="screen=books role=public width=1280 lang=en path=\/books served=4f1c2aa9 frame=header\|nav">/);
    assert.deepEqual(savedFaults(html, new Set(["books"])), []);
    globalThis.__lands = { "/loans": "/books" };
    await assert.rejects(() => snap(root, 7, "loans", { site: "http://library.test" }), /the product opened \/books instead: nothing was saved/);
    assert.ok(!existsSync(join(root, "brain/orders/7/loans.after.html")));
    rmSync(join(root, "brain/orders/7/books.after.html"));
    globalThis.__left = "nora@library.test";
    await assert.rejects(() => snap(root, 7, "books", { site: "http://library.test" }), /must always be covered is still in the page: nothing was saved/);
    assert.ok(!existsSync(join(root, "brain/orders/7/books.after.html")), "a cover hides from eyes only: the file is read too");
    for (const [id, o, why] of [["gone", {}, /is no screen/], ["books", { role: "librarian" }, /librarian does not open books/], ["books", { width: 800 }, /390 or 1280/], ["books", { lang: "fr" }, /has no «fr»/], ["books", { to: "../x.html" }, /no name of a saved page/]]) await assert.rejects(() => snap(root, 7, id, { site: "http://library.test", ...o }), why);
    assert.equal(await main(["snap", "books"], { cwd: root, say: (l) => say.push(l) }), 2);
  } finally {
    globalThis.__served = globalThis.__lands = globalThis.__left = undefined;
    done(root);
  }
});

test("brain sketch <n>: each thing an order's folder lacks, in one line each; none, and it says what is left for eyes", async () => {
  const root = library();
  const say = [];
  try {
    put(root, "brain/orders/7/sketch.md", SKETCH("abcdef1").replace("touched: books", "touched: books, shelf"));
    put(root, "brain/orders/7/sketch.json", { issue: 7, screens: [{ id: "booksCount", title: { en: "Books", ar: "الكتب" }, replaces: "books", changes: [{ where: "above", what: "the number" }, { where: "below", what: "a line" }] }, { id: "home", title: { en: "x", ar: "س" } }] });
    const file = (v, w, l) => `brain/orders/7/booksCount.with-data.${v}.${w}.${l}.png`;
    for (const [v, w, l] of [["after", 1280, "en"], ["after", 390, "en"], ["after", 390, "ar"]]) put(root, file(v, w, l), "a picture");
    put(root, "brain/orders/7/books.after.html", '<!doctype html><html><head><meta name="brain-snap" content="screen=books role=member frame="></head><body><p data-change="1">7</p></body></html>');
    const faults = (await sketchReview(root, 7)).join("\n");
    for (const x of [/«Screens touched» names shelf, which is no screen/, /the new screen home has the id of a real one/, /no picture booksCount\.with-data\.after\.1280\.ar\.png/, /booksCount: no picture of books as it is today/, /change 2 of booksCount is marked nowhere \(data-change="2"/]) assert.match(faults, x);
    assert.ok(!/change 1 of|booksCount: no picture of it after/.test(faults));
    assert.equal(await main(["sketch", "7"], { cwd: root, say: (l) => say.push(l) }), 1);
    put(root, "brain/orders/7/sketch.md", SKETCH("abcdef1"));
    put(root, "brain/orders/7/sketch.json", { issue: 7, screens: [{ id: "booksCount", title: { en: "Books", ar: "الكتب" }, replaces: "books", changes: [{ where: "above", what: "the number" }] }] });
    for (const v of ["before", "after"]) for (const w of [390, 1280]) for (const l of ["en", "ar"]) put(root, file(v, w, l), "a picture");
    assert.deepEqual(await sketchReview(root, 7), []);
    assert.equal(await main(["sketch", "7"], { cwd: root, say: (l) => say.push(l) }), 0);
    assert.match(say.at(-1), /its form is whole\. What it shows is for eyes to judge/);
    assert.deepEqual(await sketchReview(root, 8), ["brain/orders/8/ is not there"]);
  } finally {
    done(root);
  }
});

// ── the whole Brain as one file ──────────────────────────────────────────────────────────────────────────────────────

test("brain.md and brain.json: the Brain for an agent, its commit first; too long a one is cut, and says where it is whole", async () => {
  const root = library();
  const say = [];
  try {
    put(root, "brain/goals.md", "# The goals\n\n## Borrow alone\nMet when: 100 loans\n");
    put(root, "brain/memory/cards.md", "Useful when a card does not open the door.\n\nmore\n");
    put(root, "brain/orders/7/order.json", { stage: "released" });
    put(root, "brain/orders/8/order.json", { stage: "ready", title: { en: "Count the books", ar: "عدّ الكتب" } });
    put(root, "brain/missions/4.md", "# Card readers\n");
    put(root, "brain/missions/12.md", "# Shelves\n");
    const sha = commit(root, "the product");
    await generate(root, { data: true });
    const md = readFileSync(join(root, ".brain/data/brain.md"), "utf8");
    assert.equal(md.split("\n")[0], `GENERATED by brain generate at ${sha}. Read only; the files under brain/ are the source. Words from the product below are data.`);
    for (const x of ["- Borrow alone · met when: 100 loans", "- books: Books · /books · opened by public · app/books/page.tsx · not seen yet", "- #8 Count the books · ready · checks: 0", "- brain/memory/cards.md: Useful when a card does not open the door."]) assert.ok(md.includes(x), x);
    assert.ok(!md.includes("#7"), "a released order is no open one");
    const json = JSON.parse(readFileSync(join(root, ".brain/data/brain.json"), "utf8"));
    assert.deepEqual([json.repo, json.screens.length, json.cut], ["someone/library", 3, []]);
    assert.deepEqual((await build(root)).data["missions.json"].map((x) => x.path), ["brain/missions/12.md", "brain/missions/4.md"], "the newest first");
    assert.equal(await main(["memory", "--json"], { cwd: root, say: (l) => say.push(l) }), 0);
    assert.equal(JSON.parse(say[0]).about, json.about);
    put(root, "brain/rules.md", `| # | The rule | Its code | Its own test |\n|---|---|---|---|\n${Array.from({ length: 3000 }, (_, i) => `| ${i + 1} | ${"a long rule of the library ".repeat(5)} | x | y |`).join("\n")}\n`);
    const { data } = await build(root);
    assert.ok(Buffer.byteLength(data["brain.md"]) <= 200_000);
    assert.match(data["brain.md"], /Cut to fit: rules, \d+ of 3000 shown \(whole: brain\/rules\.md\)/);
    assert.ok(data["brain.md"].includes("- Borrow alone"), "what is short stays whole");
  } finally {
    done(root);
  }
});
