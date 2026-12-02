// The office's small commands (skills/brain/hermes/office.mjs): the line-ups, the settings made from one and the person's
// answers, the status in plain words and as the page reads it, and what «undo» takes off beside the settings.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checksFilesOf } from "../../skills/brain/hermes/checks.mjs";
import { lineups, settingsFrom, status, words } from "../../skills/brain/hermes/office.mjs";
import { DAILY, ROLES, entryHash, loadSettings, matchesAny, profileKeys } from "../../skills/brain/hermes/settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HERMES = join(HERE, "..", "..", "skills", "brain", "hermes");
const OFFICE = join(HERMES, "office.mjs");
const run = (args, env = {}) => { const r = spawnSync(process.execPath, [OFFICE, ...args], { encoding: "utf8", env: { ...process.env, ...env } }); return { status: r.status, said: `${r.stdout}${r.stderr}` }; };
const scratch = () => mkdtempSync(join(tmpdir(), "office-cmd-"));
// a product's files on its test branch, as init reads them (--files-from stands for the branch on GitHub)
const PRODUCT = scratch();
after(() => rmSync(PRODUCT, { recursive: true, force: true }));
for (const [f, t] of Object.entries({ "product/package.json": JSON.stringify({ scripts: { check: "npm run lint && node scripts/check.mjs", lint: "eslint ." } }), "product/package-lock.json": "{}",
  "product/scripts/check.mjs": "// the product's own checks\n", "product/eslint.config.js": "export default [];\n", "README.md": "a product\n" })) { mkdirSync(dirname(join(PRODUCT, f)), { recursive: true }); writeFileSync(join(PRODUCT, f), t); }
const CHECKS = ["--checks", "cd product && npm ci && npm run check", "--files-from", PRODUCT];
// settings of one repository, written once, for the reads that need only some settings
let dir0_ = null;
const dir0 = () => { if (!dir0_) { dir0_ = scratch(); after(() => rmSync(dir0_, { recursive: true, force: true })); writeFileSync(join(dir0_, "x.json"), JSON.stringify(settingsFrom({ lineup: "openrouter", repo: "o/trial", checks: "npm test", checksFiles: ["package.json"], login: "x", office: dir0_ }))); } return dir0_; };

describe("the office's own commands", () => {
  it("three ready line-ups, each a whole set of five model lines that the settings read, keys by name only", () => {
    const l = lineups();
    assert.deepEqual(Object.keys(l).sort(), ["direct-keys", "hermes-sign-in", "openrouter"]);
    const dir = scratch();
    try {
      for (const [name, up] of Object.entries(l)) {
        assert.ok(up.title && up.about && Array.isArray(up.needs) && Array.isArray(up.unproven), name);
        const s = settingsFrom({ lineup: name, repo: "o/trial", checks: "npm test", checksFiles: ["package.json"], login: "a-login", home: { provider: "openai-codex", model: "the-home-model" }, office: join(dir, name) });
        const f = join(dir, `${name}.json`);
        writeFileSync(f, JSON.stringify(s));
        const read = loadSettings(f);
        assert.deepEqual(Object.keys(read.roles), ROLES);
        // the merger and the cleaner: in every line-up on the builder's model, off until a person names the hour
        assert.deepEqual(DAILY.map((r) => [s.roles[r].at, s.roles[r].model]), DAILY.map(() => ["off", s.roles.builder.model]), name);
        writeFileSync(f, JSON.stringify({ ...s, roles: { ...s.roles, merger: { ...s.roles.merger, at: "17:00" } } }));
        const on = loadSettings(f);
        assert.deepEqual([Object.keys(on.roles), on.roles.merger.at, on.roles.merger.needs], [[...ROLES, "merger"], "17:00", ["tools", "pictures"]], name);
        for (const e of Object.values(read.endpoints)) assert.match(e.key_env, /^[A-Z][A-Z0-9_]+$/, `${name}: a key by its name`);
      }
      // the checker on another maker than the builder, where the line-up says so; no subscription that forbids the office
      for (const name of ["openrouter", "direct-keys"]) assert.ok(!/gemini/.test(l[name].roles.checker.model.model) && /gemini/.test(l[name].roles.builder.model.model), name);
      assert.ok(!JSON.stringify(l).includes("kimi-coding-plan"), "Kimi Code is for interactive use only");
      // OpenRouter's line-up pins each role to its maker and refuses upstreams that keep or train; setup writes it
      const or = settingsFrom({ lineup: "openrouter", repo: "o/trial", checks: "npm test", checksFiles: ["package.json"], login: "x", office: join(dir, "or") });
      writeFileSync(join(dir, "or.json"), JSON.stringify(or));
      const keys = Object.fromEntries(profileKeys(loadSettings(join(dir, "or.json")), "checker"));
      assert.deepEqual([keys["model.provider"], keys["provider_routing.only"], keys["provider_routing.data_collection"]], ["openrouter", ["moonshotai"], "deny"]);
      assert.match(l.openrouter.needs[0], /an OpenRouter key of the office's own .* monthly spending limit/);
      // «the sign-in Hermes already holds»: the home's own model, on every role
      const own = settingsFrom({ lineup: "hermes-sign-in", repo: "o/trial", login: "x", home: { provider: "openai-codex", model: "the-home-model" } });
      assert.ok(ROLES.every((r) => own.roles[r].model.provider === "openai-codex" && own.roles[r].model.model === "the-home-model"));
      assert.deepEqual(Object.keys(own.plans), ["openai-codex"]);
      assert.throws(() => settingsFrom({ lineup: "hermes-sign-in", repo: "o/trial", login: "x" }), /takes the Hermes home's own model, and the home names none/);
      assert.throws(() => settingsFrom({ lineup: "none-such", repo: "o/trial", login: "x" }), /no line-up «none-such»/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a model's name stands only in the line-ups and the settings: no program of the office names one", () => {
    const names = new Set(Object.values(lineups()).flatMap((u) => Object.values(u.roles).flatMap((r) => [r.model, r.vision]).filter(Boolean)
      .flatMap((m) => [m.model]).filter((m) => m !== "@home")));
    const files = [...readdirSync(join(HERMES)).filter((f) => /\.(mjs|sh|py|js|md)$/.test(f) && !["README.md", "OPEN.md"].includes(f)).map((f) => join(HERMES, f)),
      ...["dashboard/plugin_api.py", "dashboard/dist/index.js", "desktop/plugin.js"].map((f) => join(HERMES, f)),
      ...readdirSync(join(HERMES, "roles")).map((f) => join(HERMES, "roles", f))];
    for (const f of files) for (const n of names) assert.ok(!readFileSync(f, "utf8").includes(n), `${f} names the model ${n}`);
  });

  it("init makes the settings from a line-up and the answers, once: never over a file that is there; the settings refuse a key's value", () => {
    const dir = scratch();
    try {
      const f = join(dir, ".office", "office.json");
      const made = run(["init", "--repo", "o/trial", "--lineup", "direct-keys", "--test", "test", "--live", "main", "--login", "a-login", ...CHECKS, "--settings", f]);
      assert.equal(made.status, 0, made.said);
      assert.match(made.said, /made: .*office\.json \(the line-up «Direct keys, Google and Moonshot»\)/);
      assert.match(made.said, /needs you: a Google AI Studio key with billing on/);
      const s = loadSettings(f);
      assert.deepEqual([s.officeLogin, s.repos[0].repo, s.repos[0].test, s.repos[0].live, s.roles.checker.model.provider], ["a-login", "o/trial", "test", "main", "custom:kimi-api"]);
      assert.ok(s.repos[0].clone.startsWith(join(dir, ".office")) && s.repos[0].workdir.startsWith(join(dir, ".office")), "its clone and work folders beside the settings");
      const text = readFileSync(f, "utf8");
      const again = run(["init", "--repo", "o/other", "--lineup", "openrouter", "--login", "a-login", ...CHECKS, "--settings", f]);
      assert.equal(again.status, 0);
      assert.match(again.said, /kept: .*office\.json \(the settings are never written over/);
      assert.equal(readFileSync(f, "utf8"), text);
      assert.equal(run(["init", "--repo", "not a repo", "--lineup", "direct-keys", "--login", "x", ...CHECKS, "--settings", join(dir, "b.json")]).status, 2);
      // a value with a key's shape anywhere in the settings stops it, saying where and never what
      const value = ["sk", "-", "a".repeat(24)].join("");
      const raw = JSON.parse(text);
      raw.endpoints["kimi-api"].key_env = value;
      writeFileSync(join(dir, "bad.json"), JSON.stringify(raw));
      assert.throws(() => loadSettings(join(dir, "bad.json")), (e) => /looks like a key's value at endpoints\.kimi-api\.key_env: keys go by name only/.test(e.message) && !e.message.includes(value));
      Object.assign(raw.endpoints["kimi-api"], { key_env: ["MOONSHOT", "API", "KEY"].join("_") }); raw.repos[0].testSite = ["https://u", "p".repeat(9)].join(":") + ["", "trial.example.test"].join("@");
      writeFileSync(join(dir, "bad.json"), JSON.stringify(raw));
      assert.throws(() => loadSettings(join(dir, "bad.json")), /at repos\[0\]\.testSite/);
      // a key's value pasted into an answer: refused BEFORE anything is written, so nothing of it is on disk
      const pasted = join(dir, "pasted", "office.json");
      const r = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", "--checks", `GH_TOKEN=${["ghp", "_", "a".repeat(36)].join("")} npm run check`, "--files-from", PRODUCT, "--settings", pasted]);
      assert.equal(r.status, 2, r.said);
      assert.match(r.said, /looks like a key's value at repos\[0\]\.checks/);
      assert.equal(existsSync(pasted), false, "no file holds it");
      // a broken file is told by its place, never by its text (a key pasted without quotes would show)
      writeFileSync(join(dir, "broken.json"), `{"officeLogin": "x", "note": ${["FAKE", "VALUE", "notakey"].join("_")}}`);
      assert.throws(() => loadSettings(join(dir, "broken.json")), (e) => /are not read: not valid JSON/.test(e.message) && !/FAKE/.test(e.message));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the status: each role, its model, proven or not and why; what runs; what waits for a person; why the office cannot run", () => {
    const dir = scratch();
    try {
      const f = join(dir, "office.json");
      assert.match(words(status(f)), /^The office is not set up\. no settings at .*office\.json: run «hermes office setup»/);
      writeFileSync(f, JSON.stringify(settingsFrom({ lineup: "direct-keys", repo: "o/trial", checks: "npm test", checksFiles: ["package.json"], login: "x", office: dir })));
      const s = loadSettings(f);
      let st = status(f, Date.parse("2026-11-29T10:00:00Z"));
      assert.ok(st.roles.every((r) => !r.proven && r.why === "not proven yet: run «hermes office setup»"));
      assert.match(st.cannotRun[0], /the dispatcher has not run a pass yet: is its timer on\?/);
      // setup proved four roles; the checker's picture probe failed; then the builder's line changed by a hand
      const row = (r, over = {}) => ({ role: r, hash: entryHash(s, r), hermes: "Hermes Agent v0.23.1", at: "2026-11-29T09:00:00Z", passed: true, probes: { answer: { passed: true } }, ...over });
      writeFileSync(join(dir, "model-check.json"), JSON.stringify({ rows: { sketcher: row("sketcher"), eyes: row("eyes"), builder: row("builder", { hash: "an-older-entry" }), founder: row("founder"),
        checker: row("checker", { passed: false, probes: { answer: { passed: true }, picture: { passed: false } } }) } }));
      writeFileSync(join(dir, "status.json"), JSON.stringify({ at: "2026-11-29T09:58:00Z", failed: 0,
        running: [{ repo: "o/trial", issue: 7, kind: "sketch", round: 1, role: "sketcher", status: "running" }],
        waiting: [{ repo: "o/trial", issue: 3, title: "The list keeps its filter", stage: "ready", why: "its sketch waits for a person: «accepted», or «wrong:» with what is wrong" }], cannot: {} }));
      st = status(f, Date.parse("2026-11-29T10:00:00Z"));
      const by = Object.fromEntries(st.roles.map((r) => [r.role, r]));
      assert.deepEqual([by.sketcher.proven, by.builder.why, by.checker.why], [true, "its model line changed since it was proven: run «hermes office setup»", "not proven: the probe picture failed"]);
      const w = words(st);
      assert.match(w, /^The office · o\/trial · models: Direct keys, Google and Moonshot$/m);
      assert.match(w, /^ {2}sketcher +gemini \/ gemini-4-hydrogen — proven$/m);
      assert.match(w, /^ {2}checker +custom:kimi-api \/ kimi-k3\.1-pro — not proven: the probe picture failed$/m);
      assert.match(w, /^Running or waiting to start:\n {2}sketch of o\/trial#7 \(round 1\): sketcher, running$/m);
      assert.match(w, /^Waits for a person:\n {2}o\/trial#3 «The list keeps its filter»: its sketch waits for a person/m);
      assert.match(w, /^The office cannot run all of it now:\n {2}builder: its model line changed/m);
      assert.doesNotMatch(w, /has not run a pass|minutes ago/);
      assert.match(w, /^Daily: the merger is off, the cleaner is off \(roles\.<role>\.at in the settings/m);
      // the merger on, its trial running, and what came of the last one
      const on = JSON.parse(readFileSync(f, "utf8")); on.roles.merger.at = "17:00";
      writeFileSync(join(dir, "on.json"), JSON.stringify(on));
      const pass = JSON.parse(readFileSync(join(dir, "status.json"), "utf8"));
      writeFileSync(join(dir, "status.json"), JSON.stringify({ ...pass, running: [{ repo: "o/trial", issue: null, kind: "batch", round: "2026-11-29.1", role: "merger", status: "running" }], notes: ["o/trial: batch 2026-11-28.1: landed #7"] }));
      const wOn = words(status(join(dir, "on.json"), Date.parse("2026-11-29T10:00:00Z")));
      assert.match(wOn, /^ {2}batch of o\/trial \(round 2026-11-29\.1\): merger, running$/m);
      assert.match(wOn, /^Daily: the merger at 17:00, the cleaner is off [^\n]*\n {2}o\/trial: batch 2026-11-28\.1: landed #7$/m);
      assert.match(wOn, /^ {2}merger +\S+ \/ \S+ — not proven yet/m);
      // a pass long ago: its timer is asked after
      assert.match(words(status(f, Date.parse("2026-11-29T11:00:00Z"))), /the dispatcher's last pass was 62 minutes ago: is its timer on\?/);
      // the command gives the same, in words and as JSON for the page
      const cmd = run(["status", "--json", "--settings", f]);
      assert.equal(cmd.status, 0);
      assert.equal(JSON.parse(cmd.said).roles.length, 5);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("forget (after setup's undo) takes off the office's own files and the settings only as init made them; the agents' folders are kept", () => {
    const dir = scratch();
    try {
      const f = join(dir, ".office", "office.json");
      assert.equal(run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", ...CHECKS, "--settings", f]).status, 0);
      for (const n of ["model-check.json", "status.json", "cannot-run.json"]) writeFileSync(join(dir, ".office", n), "{}");
      mkdirSync(join(dir, ".office", "agents"));
      const dry = run(["forget", "--dry-run", "--settings", f]);
      assert.match(dry.said, /would remove: .*office\.json \(as setup made it\)/);
      assert.ok(existsSync(f) && existsSync(join(dir, ".office", "status.json")), "a dry run removes nothing");
      const gone = run(["forget", "--settings", f]);
      assert.equal(gone.status, 0, gone.said);
      assert.deepEqual(readdirSync(join(dir, ".office")), ["agents"]);
      assert.match(gone.said, /kept: .*agents \(the dispatcher's clones and the agents' folders: work may be in them/);
      // settings changed by a hand since: theirs, kept
      assert.equal(run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", ...CHECKS, "--settings", f]).status, 0);
      writeFileSync(f, readFileSync(f, "utf8").replace('"sketchLimit": 7', '"sketchLimit": 3'));
      assert.match(run(["forget", "--settings", f]).said, /kept: .*office\.json \(changed since setup made it: yours to remove\)/);
      assert.ok(existsSync(f));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the checks' own files are found from their command, shown, guarded and copied for the checker; with none found, nothing is written", () => {
    const read = (p) => { try { return readFileSync(join(PRODUCT, p), "utf8"); } catch { return null; } };
    assert.deepEqual(checksFilesOf("cd product && npm ci && npm run check", read), ["product/eslint.config.js", "product/package-lock.json", "product/package.json", "product/scripts/check.mjs"]);
    assert.deepEqual(checksFilesOf("make check", read), [], "no Makefile there: nothing");
    // small and declared: the manifest, the script files run, each tool's config and the setup files it names; never
    // what a script imports into the product's source, never a folder, never a path out of the repository
    const files = { "package.json": JSON.stringify({ scripts: { checks: "run-p lint unit", lint: "eslint .", unit: "bash scripts/checks.sh && vitest run src/" } }), "scripts/checks.sh": "#!/bin/sh\nnode scripts/checks.mjs\ncd .. && node ../outside.mjs\n",
      "scripts/checks.mjs": "import { run } from './lib/run.mjs';\n", "scripts/lib/run.mjs": "export const run = () => 1;\n", "eslint.config.js": "export default [];\n",
      "vitest.config.ts": "export default { test: { setupFiles: ['./test/setup.ts'] } };\n", "test/setup.ts": "// setup\n", "src/a.test.ts": "x\n", "../outside.mjs": "never\n" };
    const at = (p) => (Object.prototype.hasOwnProperty.call(files, p) ? files[p] : null);
    const asked = [];
    const got = checksFilesOf("npm run checks", (p) => { asked.push(p); return at(p); });
    assert.deepEqual(got, ["eslint.config.js", "package.json", "scripts/checks.mjs", "scripts/checks.sh", "test/setup.ts", "vitest.config.ts"]);
    assert.ok(!got.includes("scripts/lib/run.mjs"), "what a script imports is the product's own source: not followed");
    assert.ok(!got.includes(".") && !got.includes("src") && !got.includes("src/"), "never a folder");
    // a jest setup path written with <rootDir>/
    const jest = { "package.json": JSON.stringify({ scripts: { test: "jest" } }), "jest.config.js": "module.exports = { setupFilesAfterEach: ['<rootDir>/test/jest.setup.js'] };\n", "test/jest.setup.js": "// setup\n" };
    assert.deepEqual(checksFilesOf("npm test", (p) => jest[p] ?? null), ["jest.config.js", "package.json", "test/jest.setup.js"]);
    // the default test names: Go, Python, Ruby, and the rest; a new name is a glob on the file's own name
    const tf = loadSettings(join(dir0(), "x.json")).repos[0].testFiles;
    for (const f of ["pkg/list_test.go", "app/test_list.py", "app/list_test.py", "conftest.py", "spec/list_spec.rb", "lib/list_spec.rb", "src/a.test.ts", "e2e/run.ts", "jest.config.ts"]) assert.ok(matchesAny(f, tf), f);
    for (const f of ["src/list.ts", "app/list.py", "pkg/list.go", "lib/testing.rb"]) assert.ok(!matchesAny(f, tf), f);
    assert.ok(asked.every((p) => !p.startsWith("..") && p !== "."), "never a path out of the repository");
    const dir = scratch();
    try {
      const f = join(dir, "office.json");
      const made = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", ...CHECKS, "--settings", f]);
      assert.equal(made.status, 0, made.said);
      assert.match(made.said, /the checks: «cd product && npm ci && npm run check», defined by product\/eslint\.config\.js, product\/package-lock\.json, product\/package\.json, product\/scripts\/check\.mjs\. These files are guarded/);
      const s = loadSettings(f);
      assert.ok(["product/package.json", "product/scripts/check.mjs"].every((x) => s.repos[0].checksFiles.includes(x) && s.repos[0].guard.includes(x)));
      // nothing that defines the command: refused, no file
      const none = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", "--checks", "make check", "--files-from", PRODUCT, "--settings", join(dir, "none.json")]);
      assert.equal(none.status, 2);
      assert.match(none.said, /no file on o\/trial's test branch defines the checks command «make check»/);
      assert.equal(existsSync(join(dir, "none.json")), false);
      assert.equal(run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", "--files-from", PRODUCT, "--settings", join(dir, "nochecks.json")]).status, 2, "a checks command is needed");
      // the list the person keeps or writes again: used as given, each a file there, never a folder
      const exact = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", ...CHECKS, "--checks-files-only", "product/package.json,product/scripts/check.mjs", "--settings", join(dir, "exact.json")]);
      assert.equal(exact.status, 0, exact.said);
      assert.deepEqual(loadSettings(join(dir, "exact.json")).repos[0].checksFiles, ["product/package.json", "product/scripts/check.mjs"]);
      const absent = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", ...CHECKS, "--checks-files-only", "product/none.js", "--settings", join(dir, "absent.json")]);
      assert.equal(absent.status, 2);
      assert.match(absent.said, /these checks files are not files on o\/trial's test branch: product\/none\.js/);
      assert.equal(run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", ...CHECKS, "--checks-files-only", "product", "--settings", join(dir, "folder.json")]).status, 2, "a folder is no checks file");
      const hand = JSON.parse(readFileSync(f, "utf8")); hand.repos[0].checksFiles = ["./"];
      writeFileSync(join(dir, "dot.json"), JSON.stringify(hand));
      assert.throws(() => loadSettings(join(dir, "dot.json")), /«checksFiles» names files only, not «\.\/»/);
      // the existing tests' rule: its list shown at setup
      assert.match(made.said, /existing tests and test support, by name and place: \*\.test\.\*, \*\.spec\.\*, __tests__\/, tests\/, test\/, spec\/, e2e\/, \*_test\.go, .*A build that changes or deletes one of them is not merged without your word/);
      // the finder's list, for the person to confirm: what find-checks gives
      const found = run(["find-checks", "--repo", "o/trial", "--checks", "cd product && npm ci && npm run check", "--files-from", PRODUCT]);
      assert.deepEqual(JSON.parse(found.said), ["product/eslint.config.js", "product/package-lock.json", "product/package.json", "product/scripts/check.mjs"]);
      assert.equal(run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", "--no-database", "--database-files", "db/", ...CHECKS, "--settings", join(dir, "both.json")]).status, 2, "two answers that cannot both be true");
      // the settings refuse a checks command with no checks files (hand-written settings too)
      const raw = JSON.parse(readFileSync(f, "utf8")); raw.repos[0].checksFiles = [];
      writeFileSync(join(dir, "hand.json"), JSON.stringify(raw));
      assert.throws(() => loadSettings(join(dir, "hand.json")), /«checks» is set and «checksFiles» is empty: the checker would run the change's own checks/);
      delete raw.repos[0].checks;
      writeFileSync(join(dir, "hand.json"), JSON.stringify(raw));
      assert.throws(() => loadSettings(join(dir, "hand.json")), /«checks» is needed/, "settings with no checks at all are refused too");
      // the database places: shown at setup; an empty list refused unless the product has none, said in words
      assert.match(made.said, /database changes are looked for in: supabase\/migrations\/, migrations\/, .*alembic\/versions\/.*\*\.sql \(at any depth\)/);
      const raw2 = JSON.parse(readFileSync(f, "utf8")); raw2.repos[0].databaseFiles = [];
      writeFileSync(join(dir, "nodb.json"), JSON.stringify(raw2));
      assert.throws(() => loadSettings(join(dir, "nodb.json")), /«databaseFiles» is empty: name where the product's database changes live, or say it has none/);
      writeFileSync(join(dir, "nodb.json"), JSON.stringify({ ...raw2, noDatabase: true }));
      assert.deepEqual(loadSettings(join(dir, "nodb.json")).repos[0].databaseFiles, []);
      // an empty test list too, unless the product has no tests, said in words
      const raw3 = JSON.parse(readFileSync(f, "utf8")); raw3.repos[0].testFiles = [];
      writeFileSync(join(dir, "notests.json"), JSON.stringify(raw3));
      assert.throws(() => loadSettings(join(dir, "notests.json")), /«testFiles» is empty: name where the product's tests live, or say it has none/);
      writeFileSync(join(dir, "notests.json"), JSON.stringify({ ...raw3, noTests: true }));
      assert.deepEqual(loadSettings(join(dir, "notests.json")).repos[0].testFiles, []);
      const said = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", "--no-database", ...CHECKS, "--settings", join(dir, "nodb2.json")]);
      assert.match(said.said, /the product has no database, as you said/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("who the office writes as is said plainly: one login shared with a person means no build merged without the person's word; an account of its own, said so", () => {
    const dir = scratch();
    try {
      const shared = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "a-person", ...CHECKS, "--settings", join(dir, "a.json")]);
      assert.match(shared.said, /the office writes as a-person, the GitHub login this machine's gh holds\. With one login for you and the office, your words and the office's cannot be told apart on GitHub\. So:\n {2}- the office merges no build without your word: «merge <its head>» on its pull request, from this login or one of the repository's people/);
      assert.match(shared.said, /a GitHub App of its own \(officeApp in the settings\), or a second GitHub account no person uses/);
      // and what it does not protect, said in the code's own terms
      assert.match(shared.said, /what this does NOT protect: a sketch's pull request .* is still merged with no word; and a marker typed by hand under this login .* is taken as the office's own: it can move an order, and on any collaborator's pull request that says «merge when green» it can stand for the office's own verdict/);
      assert.equal(loadSettings(join(dir, "a.json")).sharedLogin, true);
      const own = run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "the-office", "--own-account", "--plan-owner", "a-person", ...CHECKS, "--settings", join(dir, "b.json")]);
      assert.match(own.said, /the office writes as the-office, a GitHub account of its own/);
      assert.equal(loadSettings(join(dir, "b.json")).sharedLogin, false);
      // whose orders run: the person's, from their own login or named beside an account of the office's; everybody's only when said
      assert.match(shared.said, /only a-person's orders run on it \(«planOwner»\)/);
      assert.deepEqual(["a.json", "b.json"].map((f) => { const s = loadSettings(join(dir, f)); return [s.planOwner, s.sharedKey]; }), [["a-person", false], ["a-person", false]]);
      const init = (...more) => run(["init", "--repo", "o/trial", "--lineup", "openrouter", "--login", "the-office", "--own-account", ...more, ...CHECKS, "--settings", join(dir, "d.json")]);
      assert.match(init().said, /--plan-owner is the GitHub login of the person whose plan or key the office runs on/);
      assert.match(init("--plan-owner", "a-person", "--shared-key").said, /say two things/);
      assert.match(init("--shared-key").said, /everybody's orders run on it/);
      assert.deepEqual([loadSettings(join(dir, "d.json")).planOwner, loadSettings(join(dir, "d.json")).sharedKey], [null, true]);
      assert.match(words(status(join(dir, "d.json"))), /^Whose orders run: everybody's \(a shared key\)\.$/m);
      // hand-written settings with no App and no word on it: shared, the stricter way
      const raw = JSON.parse(readFileSync(join(dir, "b.json"), "utf8")); delete raw.sharedLogin;
      writeFileSync(join(dir, "c.json"), JSON.stringify(raw));
      assert.equal(loadSettings(join(dir, "c.json")).sharedLogin, true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
