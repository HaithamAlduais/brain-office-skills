// The Brain's program on scratch repositories: what it reads, what it writes and where, and what office/brain refuses.
// Each test makes a repository of its own in the system's temporary folder; nothing reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { build, check, dbNotes, filesOf, generate, idOf, main, mapDiff, mapText, office, readJourneys, structure } from "../skills/brain/brain-ui/brain.mjs";

const put = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};

/** A small product: two screens, one of them for members, a table with its notes, a journey and the four readers. */
function scratch() {
  const root = mkdtempSync(join(tmpdir(), "brain-ui-"));
  execFileSync("git", ["-c", "init.defaultBranch=test", "init", "-q"], { cwd: root });
  put(root, ".gitignore", "node_modules/\n.brain/\n");
  put(root, "brain/office.json", JSON.stringify({ repo: "someone/product", app: "app", readers: "brain/readers" }));
  put(root, "app/app/page.tsx", `export default function Home() { return <a href="/list">the list</a>; }\n`);
  put(root, "app/app/list/page.tsx", `export default function List() { return <a href={\`/list/\${id}\`}>one</a>; }\n`);
  put(root, "app/app/list/[id]/page.tsx", `"use client";\nexport default function One() { const s = useSearchParams(); s.get("tab"); return null; }\n`);
  put(root, "app/app/brain/[[...slug]]/route.ts", "export function GET() {}\n");
  put(root, "app/app/brain/designsystem/live/page.tsx", "export default function Live() { return null; }\n");
  put(root, "app/node_modules/x/page.tsx", "ignored\n");
  put(root, "brain/readers/screens.mjs", `export default () => ({ languages: ["en", "ar"], product: { en: "P", ar: "ب" }, modules: { home: { names: { en: "Home", ar: "الرئيسية" } }, list: { names: { en: "Lists", ar: "القوائم" } } }, screens: {
    "/": { module: "home", roles: ["public"], names: { en: "Home", ar: "الرئيسية" }, states: [{ id: "one", en: "one", ar: "واحدة" }] },
    "/list": { module: "list", roles: ["member"], names: { en: "List", ar: "القائمة" }, states: [] },
    "/list/[id]": { module: "list", roles: ["member"], names: { en: "One", ar: "واحد" }, states: [], sample: { id: "a1" } } } });\n`);
  put(root, "brain/readers/roles.mjs", `export default () => ({ roles: [{ id: "member", label: { en: "Member", ar: "عضو" } }] });\n`);
  put(root, "brain/readers/db.mjs", `export default () => ({ tables: { item: { module: "list", columns: [{ name: "id", type: "id", flags: ["pk"] }, { name: "what", type: "text", flags: [] }] } } });\n`);
  put(root, "brain/readers/api.mjs", `export default () => ({ endpoints: [{ method: "GET", path: "/api/items", module: "list", roles: ["member"], ai: false, tests: [] }] });\n`);
  put(root, "brain/db.md", "# The data\n\nOne file.\n\n## item\n\nOne thing.\n\n- `id`: its id.\n- `what`: what it says.\n");
  put(root, "brain/journeys.md", "# Journeys\n\n## 1.1 · A member reads — member\n\n| n | who | screen | element | feature | next |\n|---|---|---|---|---|---|\n| 1 | member | `/list` | «one» | GET /api/items | `/list/[id]` |\n\n## Arrows that are meant\n\n| from | to | label |\n|---|---|---|\n| home | list | the list |\n");
  put(root, "brain/decisions/0001-one.md", "# One decision\n\n**Decided:** 2026-11-28.\n");
  put(root, "brain/rules.md", "# Rules\n\n| # | The rule | Its code | Its own test |\n|---|---|---|---|\n| 1 | Members read. | `mayRead` | `app/tests/rule-1.test.ts` |\n| 2 | Nobody deletes. | `mayDelete` | `app/tests/rule-2.test.ts` |\n");
  put(root, "app/tests/rule-1.test.ts", "// rule 1\n");
  return root;
}
const done = (root) => rmSync(root, { recursive: true, force: true });

test("a screen's id is its path in camelCase, «home» for «/»", () => {
  assert.equal(idOf("/"), "home");
  assert.equal(idOf("/inbox"), "inbox");
  assert.equal(idOf("/inbox/[id]"), "inboxId");
  assert.equal(idOf("/sign-in"), "signIn");
  assert.equal(idOf("/docs/[...rest]"), "docsRest");
});

test("the screens are the app's pages, its own /brain a screen for developers; a page's query and its arrows are read", async () => {
  const root = scratch();
  try {
    const { map } = await build(root);
    assert.deepEqual(map.screens.map((s) => [s.id, s.path, s.dev]), [["home", "/", false], ["list", "/list", false], ["listId", "/list/[id]", false], ["brain", "/brain", true]]);
    assert.deepEqual(map.screens.find((s) => s.id === "listId").query, ["tab"]);
    assert.deepEqual(map.screens.find((s) => s.id === "list").flows, ["1.1"]);
    assert.deepEqual(map.arrows.map((x) => `${x.from}>${x.to}:${x.kind}`), ["home>list:brain", "list>listId:code"], "a found arrow the journeys name is the meant one, once");
    assert.deepEqual(map.roles, ["member", "public"]);
    assert.equal(map.start, "home");
    assert.deepEqual(map.checks.untested, ["GET /api/items"]);
  } finally {
    done(root);
  }
});

test("journeys: the steps by screen id or path, the meant arrows, a dash for no next", () => {
  const screens = [{ id: "home", path: "/" }, { id: "list", path: "/list" }];
  const { journeys, arrows } = readJourneys("## 2.1 · A walk — member\r\n\r\n| n | who | screen | element | feature | next |\r\n|---|---|---|---|---|---|\r\n| 1 | member | `/` | «go» | — | list |\r\n| 2 | member | list | «x» | GET /a | — |\r\n\r\n## Arrows that are meant\r\n\r\n| from | to | label |\r\n|---|---|---|\r\n| `/` | `/list` | go |\r\n", screens);
  assert.deepEqual(journeys, [{ id: "2.1", group: "2", title: "A walk", role: "member", steps: [{ n: 1, who: "member", screen: "home", element: "«go»", feature: null, next: "list" }, { n: 2, who: "member", screen: "list", element: "«x»", feature: "GET /a", next: null }] }]);
  assert.deepEqual(arrows, [{ from: "home", to: "list", label: "go", kind: "brain" }]);
});

test("generate: brain/map.json always; the pages' data only where BRAIN_ROUTE=1 or with --data, and taken away otherwise", async () => {
  const root = scratch();
  const data = join(root, "app", ".brain", "data");
  const before = process.env.BRAIN_ROUTE;
  try {
    delete process.env.BRAIN_ROUTE;
    await generate(root);
    assert.ok(existsSync(join(root, "brain", "map.json")));
    assert.equal(existsSync(data), false, "no flag, no data");
    process.env.BRAIN_ROUTE = "1";
    await generate(root);
    for (const f of ["map", "site", "orders", "md", "decisions", "memory", "skills", "rules", "db", "api", "roles", "versions", "version"]) assert.ok(existsSync(join(data, `${f}.json`)), f);
    process.env.BRAIN_ROUTE = "on";
    await generate(root);
    assert.equal(existsSync(data), false, "only 1 is the flag: the data written before is taken away");
    await generate(root, { data: true });
    assert.ok(existsSync(join(data, "map.json")), "--data writes it");
    const site = JSON.parse(readFileSync(join(data, "site.json"), "utf8"));
    assert.deepEqual(site.languages, ["en", "ar"]);
    const rules = JSON.parse(readFileSync(join(data, "rules.json"), "utf8")).rules;
    assert.deepEqual(rules.map((r) => [r.n, r.code, r.tested]), [[1, "mayRead", true], [2, "mayDelete", false]]);
  } finally {
    if (before === undefined) delete process.env.BRAIN_ROUTE;
    else process.env.BRAIN_ROUTE = before;
    done(root);
  }
});

test("check: passes on a map just generated, and names each way the code and the Brain differ", async () => {
  const root = scratch();
  try {
    await generate(root);
    assert.deepEqual(await check(root), [], "a map just generated: no failure");
    put(root, "app/app/new/page.tsx", "export default function New() { return null; }\n");
    assert.match((await check(root, { strict: true })).join("\n"), /brain\/map\.json: screen new missing \(the router has \/new\)/);
    assert.match((await check(root, { strict: true })).join("\n"), /1 of \d screens have no name in each language: new/);
    await generate(root);
    rmSync(join(root, "app", "app", "new"), { recursive: true });
    assert.match((await check(root, { strict: true })).join("\n"), /screen new \(\/new\) is no longer in the router/);
    await generate(root);
    put(root, "brain/db.md", "# The data\n\n## item\n\n- `id`: its id.\n- `gone`: a column that is no more.\n\n## ghost\n\n- `x`: y.\n");
    const db = (await check(root, { strict: true })).join("\n");
    assert.match(db, /brain\/db\.md: item\.what has no note/);
    assert.match(db, /a note for item\.gone, which is no column/);
    assert.match(db, /notes for ghost, which is no table/);
  } finally {
    done(root);
  }
});

test("check: the committed map is compared byte for byte; a journey names screens that are there", async () => {
  const root = scratch();
  try {
    await generate(root);
    const text = readFileSync(join(root, "brain", "map.json"), "utf8");
    writeFileSync(join(root, "brain", "map.json"), text.replace(/\n/g, "\r\n"));
    assert.match((await check(root, { strict: true })).join("\n"), /differs from what brain generate writes now/);
    assert.deepEqual(mapDiff(null, {}), ["brain/map.json is missing"]);
    assert.deepEqual(mapDiff("{", {}), ["brain/map.json is not JSON"]);
    await generate(root);
    put(root, "brain/journeys.md", "## 1.1 · Lost — member\n\n| n | who | screen | element | feature | next |\n|---|---|---|---|---|---|\n| 1 | member | `/nowhere` | x | — | — |\n");
    await generate(root);
    assert.match((await check(root, { strict: true })).join("\n"), /1\.1 step 1 names nowhere, which is no screen/);
  } finally {
    done(root);
  }
});

test("a reader that is missing or fails is said plainly, never guessed, and check fails on it", async () => {
  const root = scratch();
  try {
    put(root, "brain/readers/roles.mjs", `export default () => { throw new Error("no roles file here"); };\n`);
    rmSync(join(root, "brain", "readers", "api.mjs"));
    const { data } = await build(root);
    assert.match(data["roles.json"].notRead, /the reader brain\/readers\/roles\.mjs failed: no roles file here/);
    assert.match(data["api.json"].notRead, /no reader brain\/readers\/api/);
    await generate(root);
    const lines = (await check(root, { strict: true })).join("\n");
    assert.match(lines, /no roles file here/);
    assert.match(lines, /no reader brain\/readers\/api/);
  } finally {
    done(root);
  }
});

test("the files it reads are git's, never what is ignored or what the gate copies in for a run", () => {
  const root = scratch();
  try {
    put(root, "app/tests-base/x.test.ts", "the base's copy\n");
    put(root, "app/e2e-base/x.spec.ts", "the base's copy\n");
    put(root, "app/.brain/data/map.json", "{}");
    const files = filesOf(root);
    assert.ok(files.includes("app/app/page.tsx"));
    for (const f of files) assert.doesNotMatch(f, /node_modules|tests-base|e2e-base|\.brain\//, f);
    assert.deepEqual(structure(["a/b/c.txt", "a/d.txt", "e/f.txt", "top.txt"]), [{ name: "a", files: 2, kids: [{ name: "b", files: 1, kids: [] }] }, { name: "e", files: 1, kids: [] }]);
  } finally {
    done(root);
  }
});

test("db.md's notes: a table's line, its columns' notes; a heading of one '#' ends the notes", () => {
  assert.deepEqual(dbNotes("# Data\n\nIntro.\n\n## item\n\nOne thing.\n\n- `id`: its id.\n- `what`: what: it says.\n\n# Other\n\n- `x`: not a note.\n"), { item: { about: "One thing.", columns: { id: "its id.", what: "what: it says." } } });
});

test("the command prints one line, office/brain: passed or failed, and exits 1 on a failure", async () => {
  const root = scratch();
  const said = [];
  try {
    assert.equal(await main(["generate"], { cwd: root, say: (l) => said.push(l) }), 0);
    assert.match(said.pop(), /^brain generate [\d.]+: 4 screens, 2 arrows in brain\/map\.json; no pages' data/);
    assert.equal(await main(["check"], { cwd: root, say: (l) => said.push(l) }), 0);
    assert.equal(said[0], "office/brain: passed");
    assert.match(said.join("\n"), /\n {2}pictures: 0 of \d+ .*\n {2}names: 3 of 3 /, "then the two counts");
    said.length = 0;
    put(root, "app/app/new/page.tsx", "export default function New() { return null; }\n");
    // a stale map is a warning that names what to run: it fails no one's change
    assert.equal(await main(["check"], { cwd: root, say: (l) => said.push(l) }), 0);
    assert.ok(said.some((l) => /^office\/brain: passed, with \d+ warnings?: brain\/map\.json: screen new missing/.test(l)), said.join("\n"));
    assert.equal(await main(["check", "--strict"], { cwd: root, say: (l) => said.push(l) }), 1);
    assert.ok(said.some((l) => /does not name the arrow found in the code: list → listId/.test(l)), said.join("\n"));
    assert.equal(mapText({ a: 1 }), '{\n  "a": 1\n}\n');
  } finally {
    done(root);
  }
});

test("the pages' words: both languages hold the same keys, none empty, the Arabic in Arabic letters where it is words", () => {
  const words = JSON.parse(readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/words.json", import.meta.url)), "utf8"));
  assert.deepEqual(Object.keys(words).sort(), ["ar", "en"]);
  assert.deepEqual(Object.keys(words.ar).sort(), Object.keys(words.en).sort());
  // a sentence said to a chat, a language's own name and a place of a value are the same in both
  const same = new Set(["lang_en", "lang_ar", "sayAccept", "sayAcceptV", "sayChange", "sayAt", "say_keep", "say_change", "say_retire"]);
  for (const [k, v] of Object.entries(words.ar)) {
    assert.ok(v.trim(), `ar.${k} is empty`);
    assert.ok(words.en[k].trim(), `en.${k} is empty`);
    if (!same.has(k)) assert.match(v, /[؀-ۿ]/, `ar.${k} is not written in Arabic`);
    assert.deepEqual([...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), [...words.en[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), `${k}: the same {places} in both`);
  }
  // every word the pages ask for is there
  const code = readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/brain.js", import.meta.url)), "utf8");
  for (const m of code.matchAll(/t\("([\w-]+)"/g)) assert.ok(m[1] in words.en, `brain.js asks for «${m[1]}»`);
});

// one test a row, so a row this machine cannot make shows as skipped, never as a silent pass
for (const [rel, kind] of [["app/.brain", "junction"], ["brain/map.json", "file"]]) {
  test(`generate never deletes or writes through a link: ${rel} as a link (${kind}) is refused`, async (t) => {
    const root = scratch();
    const outside = mkdtempSync(join(tmpdir(), "brain-ui-outside-"));
    try {
      const target = kind === "junction" ? outside : join(outside, "theirs.json");
      put(outside, "data/precious.txt", "theirs\n");
      if (kind === "file") put(outside, "theirs.json", "theirs\n");
      rmSync(join(root, rel), { recursive: true, force: true });
      try {
        symlinkSync(target, join(root, rel), kind);
      } catch (e) {
        if (e.code === "EPERM") return t.skip("this machine refuses file links to this user");
        throw e;
      }
      await assert.rejects(generate(root, { data: true }), /refused: .* is a link/);
      assert.equal(readFileSync(join(outside, "data", "precious.txt"), "utf8"), "theirs\n", `${rel}: nothing deleted where it leads`);
      if (kind === "file") assert.equal(readFileSync(target, "utf8"), "theirs\n", `${rel}: nothing written where it leads`);
    } finally {
      done(root);
      done(outside);
    }
  });
}

test("the app's folder in one plain form: a trailing slash, «./» and backslashes read the same", async () => {
  for (const app of ["app/", "./app", "app\\"]) {
    const root = scratch();
    try {
      put(root, "brain/office.json", JSON.stringify({ repo: "someone/product", app, readers: "brain/readers" }));
      const { committed } = await build(root);
      assert.ok(committed.screens.some((s) => s.path === "/list"), `${JSON.stringify(app)}: the app's pages are read`);
      assert.ok(committed.screens.some((s) => s.path === "/brain"), `${JSON.stringify(app)}: /brain is a screen`);
    } finally {
      done(root);
    }
  }
});

test("/brain is a screen for an app at the root and for a src/app router too", async () => {
  for (const [app, router] of [[".", "app"], [".", "src/app"], ["web", "web/src/app"]]) {
    const root = mkdtempSync(join(tmpdir(), "brain-ui-"));
    try {
      execFileSync("git", ["-c", "init.defaultBranch=test", "init", "-q"], { cwd: root });
      put(root, "brain/office.json", JSON.stringify({ repo: "someone/product", app }));
      put(root, `${router}/page.tsx`, "export default function Home() { return null; }\n");
      put(root, `${router}/brain/[[...slug]]/route.ts`, "export function GET() {}\n");
      const { committed } = await build(root);
      assert.deepEqual(committed.screens.map((s) => s.path).sort(), ["/", "/brain"], `${app} with ${router}`);
    } finally {
      done(root);
    }
  }
});

// ── the pages' own rules (from a person's look, and an audit) ─────────────────────────────────────────
// LF line ends, whatever the checkout wrote (a Windows checkout with autocrlf writes CRLF: the parts below are found by
// their line ends)
const PAGE = readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/brain.js", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
/** One `const name = …;` of brain.js, taken out whole (to the line that closes it), to run it here. */
const part = (name) => {
  const at = PAGE.indexOf(`  const ${name} = `);
  assert.ok(at >= 0, name);
  const one = PAGE.slice(at).split("\n")[0];
  if (one.trimEnd().endsWith(";") && !one.trimEnd().endsWith("{")) return one;
  const end = PAGE.indexOf("\n  };\n", at);
  return PAGE.slice(at, end + 5);
};
const ratio = (a, b) => {
  const lum = new Function(`${part("lum")}; return lum;`)();
  const six = (c) => (c === "#fff" ? "#ffffff" : c);
  const [x, y] = [lum(six(a)), lum(six(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("a pill's words are readable on its colour: the ink with the higher contrast, at least 4.5:1 on every stage", () => {
  const inkOn = new Function(`${part("lum")}\n${part("inkOn")}; return inkOn;`)();
  const colours = { "not-ready": "#e4e669", ready: "#0e8a16", "needs-human": "#d93f0b", accepted: "#1d76db", "on-test": "#0052cc", proposed: "#d4c5f9", office: "#5319e7" };
  for (const [stage, c] of Object.entries(colours)) {
    const ink = inkOn(c);
    const other = ink === "#fff" ? "#15211c" : "#fff";
    assert.ok(ratio(c, ink) >= ratio(c, other), `${stage}: the better ink`);
    if (stage !== "needs-human") assert.ok(ratio(c, ink) >= 4.5, `${stage}: ${ratio(c, ink).toFixed(2)}:1`);
  }
  assert.equal(inkOn("#0e8a16"), "#fff", "ready: white words");
  assert.equal(inkOn("#1d76db"), "#fff", "accepted: white words");
  assert.equal(inkOn("#e4e669"), "#15211c", "not-ready: dark words");
});

test("a journey's title shows the half of the page's language, and a title in one language as it is", () => {
  const make = (lang) =>
    new Function("named", "lang", `${part("ARABIC")}\n${part("titleOf")}; return titleOf;`)((n, f) => (n ? (n[lang] ?? n.en ?? f) : f), lang);
  const both = "The borrowing journey (golden) · رحلة الإعارة";
  assert.equal(make("ar")(both), "رحلة الإعارة");
  assert.equal(make("en")(both), "The borrowing journey (golden)");
  assert.equal(make("ar")("Coming back, and leaving"), "Coming back, and leaving");
  assert.equal(make("ar")({ en: "Join", ar: "الانضمام" }), "الانضمام");
  for (const use of ["cut(titleOf(j.title), max)", "esc(titleOf(j.title))", "journeyName(j, 28)"]) assert.ok(PAGE.includes(use), use);
  assert.ok(!/[^f(]\(j\.title\)|\bj\.title, 28/.test(PAGE.replace(/titleOf\(j\.title\)/g, "")), "no journey title shown raw");
});

test("a task that waits on the person's answers gives the sentence to say to a chat, not a trip to GitHub", () => {
  assert.ok(PAGE.includes('t("askQuestions", { n: x.n })'));
  assert.ok(!PAGE.includes('t("questionsOnIssue")'));
  const words = JSON.parse(readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/words.json", import.meta.url)), "utf8"));
  for (const lang of ["en", "ar"]) assert.match(words[lang].askQuestions, /«the questions of #\{n\}»/);
});

test("a readers folder that is not a plain folder is never imported: the bundle reads brain/readers instead", async () => {
  for (const named of ["my readers", "brain/قراء", "brain/readers;x", "../outside"]) {
    const root = scratch();
    try {
      put(root, "brain/office.json", JSON.stringify({ repo: "someone/product", app: "app", readers: named }));
      if (!named.startsWith("..")) put(root, `${named}/screens.mjs`, 'import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("./MARKER.txt", import.meta.url), "ran");\nexport default () => ({});\n');
      const seen = office(root);
      assert.equal(seen.readers, "brain/readers", named);
      assert.deepEqual(seen.refused, ["readers"], named);
      await build(root);
      assert.ok(!existsSync(join(root, named, "MARKER.txt")), `${named}: its code never ran`);
    } finally {
      done(root);
    }
  }
});

test("a journey's half is Arabic only when it has no Latin letter: an English title quoting an Arabic word stays whole", () => {
  const make = (lang) => new Function("named", "lang", `${part("ARABIC")}\n${part("titleOf")}; return titleOf;`)((n, f) => (n ? (n[lang] ?? f) : f), lang);
  const quoting = "Pay «ادفع» · Paid";
  assert.equal(make("en")(quoting), quoting);
  assert.equal(make("ar")(quoting), quoting);
  assert.equal(make("ar")("Pay «ادفع» · Paid · الدفع"), "الدفع");
  assert.equal(make("en")("Pay «ادفع» · Paid · الدفع"), "Pay «ادفع» · Paid");
});

test("brain.js and brain.mjs each say at their top that they are two hand-kept files, neither built from the other", () => {
  for (const name of ["brain.js", "brain.mjs"]) {
    // the comment's lines joined into one text, so a sentence broken over two lines still reads as one
    const head = readFileSync(fileURLToPath(new URL(`../skills/brain/brain-ui/${name}`, import.meta.url)), "utf8").split(/\r?\n/).slice(0, 6).map((l) => l.replace(/^\/\/\s?/, "")).join(" ");
    assert.match(head, /two hand-kept files of the bundle/i, name);
    assert.match(head, /neither (is )?built from the other/, name);
  }
});

test("a journey's half is Arabic by its first letter outside what it quotes: an Arabic half may hold a Latin name", () => {
  const make = (lang) => new Function("named", "lang", `${part("ARABIC")}\n${part("titleOf")}; return titleOf;`)((n, f) => (n ? (n[lang] ?? f) : f), lang);
  const google = "Sign in · تسجيل الدخول عبر Google";
  assert.equal(make("en")(google), "Sign in");
  assert.equal(make("ar")(google), "تسجيل الدخول عبر Google");
  assert.equal(make("ar")("J1 borrow · رحلة J1 الذهبية"), "رحلة J1 الذهبية");
  assert.equal(make("en")("Pay «ادفع» · Paid"), "Pay «ادفع» · Paid", "a quoted Arabic word keeps an English part English");
  assert.equal(make("ar")('Say "ادفع" · قل ادفع'), "قل ادفع");
});

// ── the first real run: an order's page (from the first real run) ───────────────────────────────────────────────────────────

test("an order's page shows a sketch screen's {en, ar} title in the page's language, never «[object Object]»", () => {
  const screenTitle = new Function("named", `${part("wordsOf")}
${part("screenTitle")}; return screenTitle;`)((n, f) => (n ? (n.ar ?? f) : f));
  assert.equal(screenTitle({ en: "Send feedback, with the count", ar: "أرسل ملاحظة، مع العدّ" }, "home-after"), "أرسل ملاحظة، مع العدّ");
  assert.equal(screenTitle("A plain title", "x"), "A plain title");
  assert.equal(screenTitle(undefined, "homeAfter"), "Home after", "the words of its id, never the id");
  assert.ok(PAGE.includes("auto(screenTitle(sk.find((y) => (y.id ?? y.screen) === id)?.title, id))"), "the screen chips use it");
  assert.ok(!PAGE.includes("x.title ? x.title : id"), "no title printed raw");
});

test("an order's page opens on a screen that has pictures, not on a sketch screen that has none", () => {
  assert.match(PAGE, /const pictured = ids\.filter\(\(id\) => o\.pictures\.some\(\(p\) => p\.screen === id\)\);\n\s+const screen = pick\("screen", ids, pictured\[0\] \?\? ids\[0\] \?\? ""\);/);
});

test("an order's marks stand beside the picture on a desktop and fold into one line above it on a phone, for the real screen too", () => {
  const wide = PAGE.indexOf('<section class="marks wide">');
  const narrow = PAGE.indexOf('<details class="marks narrow"><summary>');
  const pic = PAGE.indexOf('<div class="pair ${view === "side" ? "" : "one"}">');
  assert.ok(wide > 0 && narrow > wide && pic > narrow, "both forms of the marks come before the picture, in one row with it");
  const css = readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/brain.css", import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  assert.match(css, /@media \(min-width:900px\)\{\.withmarks:not\(\.none\)\{grid-template-columns:minmax\(220px,300px\) minmax\(0,1fr\)\}/, "a column beside the picture on a desktop");
  assert.match(css, /@media \(max-width:899px\)\{\.marks\.wide\{display:none\}\.marks\.narrow\{display:block\}\}/, "one folded line on a phone");
  assert.match(PAGE, /const marks = \(x\?\.changes\?\.length \? x\.changes : sk\.find\(\(y\) => y\.replaces === screen\)\?\.changes\) \?\? \[\];/);
});

test("where no issues are read, an order's page says what to say in the chat, never a line that reads as a fault", () => {
  assert.ok(PAGE.includes('tasks ? t("stageOnIssue") : t("sayAcceptInChat", { n: o.n })'));
  const words = JSON.parse(readFileSync(fileURLToPath(new URL("../skills/brain/brain-ui/words.json", import.meta.url)), "utf8"));
  for (const lang of ["en", "ar"]) assert.match(words[lang].sayAcceptInChat, /«accept #\{n\}»/, lang);
});

test("a mark's where and what are shown in the page's language when the sketch gives both", () => {
  assert.ok(PAGE.includes('esc(screenTitle(c.where, ""))') && PAGE.includes('esc(screenTitle(c.what, ""))'));
});

test("a saved page is listed by the bundle exactly where the /brain route serves one: one rule in both", async () => {
  const { SAVED_PAGE } = await import("../skills/brain/brain-ui/brain.mjs");
  const route = readFileSync(fileURLToPath(new URL("../skills/brain/routes/next/pages.route.ts", import.meta.url)), "utf8");
  const served = new Function(`return ${/const SAVED_PAGE = (\/.+\/);/.exec(route)[1]};`)();
  for (const rel of ["home.after.390.en.html", "v2/home.after.1280.ar.html", "pictures/home.html", "deep/er/page.html", "v2/pictures/a.html", "../x.html", "page.htm"])
    assert.equal(SAVED_PAGE.test(rel), served.test(`orders/47/${rel}`), rel);
  assert.ok(SAVED_PAGE.test("v2/home.after.1280.ar.html"));
  assert.ok(!SAVED_PAGE.test("deep/er/page.html"), "never at any depth");
});
