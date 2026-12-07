// The programs that run a product's checks and post them: on scratch repositories that have nothing of them, with a
// stand-in for GitHub's program. Nothing reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { command, compare, failingNames, grew, guess, judge, lineFor, main, needsSetup, onlyAdds, parse, settings } from "../skills/brain/checks/run.mjs";
import { main as post, read, statusesFor } from "../skills/brain/checks/post.mjs";
import { judge as oneChange, main as oneChangeMain, screensOf } from "../skills/brain/checks/one-change.mjs";

const CHECKS = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain", "checks");
const github = ["gh", "p_", "a1B2".repeat(9)].join("");

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "brain-run-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return dir;
}

/** A small library product on its test branch, and a change on top of it. */
function product(t, base, change) {
  const repo = scratch(t);
  const git = (...args) => execFileSync("git", ["-c", "user.name=office", "-c", "user.email=office@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const put = (files) => {
    for (const [path, text] of Object.entries(files)) {
      if (text === null) {
        git("rm", "-q", path);
        continue;
      }
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), typeof text === "string" ? text : JSON.stringify(text));
    }
    git("add", "-A");
  };
  git("init", "-q", "-b", "test");
  put(base);
  git("commit", "-q", "-m", "base");
  git("update-ref", "refs/remotes/origin/test", "HEAD");
  git("switch", "-q", "-c", "build/12-loans");
  put(change);
  git("commit", "-q", "-m", "lend a book");
  return { repo, git, head: git("rev-parse", "HEAD").trim(), base: git("rev-parse", "origin/test").trim() };
}
async function run(repo, ...args) {
  const said = [];
  const r = await main(args, { cwd: repo, print: (s) => said.push(s) });
  return { ...r, said: said.join("\n"), of: Object.fromEntries((r.result?.checks ?? []).map((c) => [c.context, c])) };
}
const say = (text, code = 0) => `console.log(${JSON.stringify(text)}); process.exitCode = ${code};\n`;

test("run: a project that has nothing of this: its commands run at the commit, and each check is one line", async (t) => {
  const p = product(t,
    { "brain/checks.json": { setup: "node setup.mjs", checks: { lint: "node lint.mjs", unit: "node unit.mjs" } }, "setup.mjs": "import { writeFileSync } from 'node:fs'; writeFileSync('ready.tmp', '');", ".gitignore": "ready.tmp\n", "lint.mjs": say("fine"), "unit.mjs": "import { existsSync } from 'node:fs'; process.exitCode = existsSync('ready.tmp') ? 0 : 1;" },
    { "loans.js": "export const days = 14;\n" });
  writeFileSync(join(p.repo, "lint.mjs"), say("not committed", 1)); // the commit is checked, never this folder
  const out = join(scratch(t), "results.json");
  const r = await run(p.repo, "--base", "origin/test", "--out", out);
  assert.equal(r.code, 0, r.said);
  for (const c of ["lint", "unit", "secret-scan", "text-scan"]) assert.match(r.said, new RegExp(`^office/${c}: passed `, "m"));
  const written = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(written.head, p.head);
  assert.equal(written.dirty, false);
  assert.deepEqual(written.checks.map((c) => c.context), ["office/lint", "office/unit", "office/secret-scan", "office/text-scan"]);
  assert.ok(!existsSync(join(p.repo, "ready.tmp")), "the setup ran in the person's own folder");
});

test("run: the commands are the test branch's: a change that loosens its own check does not pass by it, and is named", async (t) => {
  const p = product(t,
    { "brain/checks.json": { checks: { unit: "node unit.mjs" } }, "unit.mjs": say("✖ a loan has an end", 1), "tests/loan.test.js": "1\n" },
    { "brain/checks.json": { checks: { unit: "node -e 0" } }, "tests/loan.test.js": "2\n", "tests/new.test.js": "3\n" });
  const r = await run(p.repo, "unit");
  assert.equal(r.code, 1);
  assert.equal(r.of["office/unit"].state, "failed");
  assert.deepEqual(r.result.touches, { definitions: ["brain/checks.json"], adds: [], tests: ["tests/loan.test.js (changed)"] });
  assert.match(r.said, /a person decides: brain\/checks\.json/);
});

test("run: a change that only adds a check is told from one that loosens one", async (t) => {
  assert.ok(grew("eslint", "eslint") && grew("eslint", "eslint && npm test"));
  for (const bad of ["eslint || true", "eslint && npm test || true", "eslint && npm test; true", "eslint --quiet", "npm test && eslint", "eslint && a &", undefined]) assert.ok(!grew("eslint", bad), String(bad));
  const pkg = (scripts, more = {}) => JSON.stringify({ name: "library", scripts, ...more });
  const none = 'echo "Error: no test specified" && exit 1';
  assert.ok(onlyAdds("package.json", pkg({ check: "eslint", test: none }), pkg({ check: "eslint && npm test", test: "node --test" })));
  assert.ok(!onlyAdds("package.json", pkg({ check: "eslint" }), pkg({ test: "node --test" })), "a check is gone");
  assert.ok(!onlyAdds("package.json", pkg({ check: "eslint" }), pkg({ check: "eslint", precheck: "node fix.mjs" })), "something runs before it");
  assert.ok(!onlyAdds("package.json", pkg({ check: "eslint" }), pkg({ check: "eslint" }, { eslintConfig: { rules: {} } })), "a tool is set another way");
  assert.ok(onlyAdds("brain/checks.json", '{"minutes":30,"checks":{"lint":"a"}}', '{"minutes":30,"checks":{"lint":"a","unit":"b"}}'));
  assert.ok(!onlyAdds("brain/checks.json", '{"minutes":30,"checks":{"lint":"a"}}', '{"minutes":1,"checks":{"lint":"a"}}'));
  assert.ok(!onlyAdds("brain/checks.json", null, '{"checks":{"unit":"b"}}', { lint: "npm run lint" }), "a first file that leaves a check out");
  assert.ok(!onlyAdds("eslint.config.mjs", "a\n", "a\nb\n"), "an added line of a setting can loosen it");

  const p = product(t,
    { "package.json": pkg({ lint: "node -e 0", test: none }), "tests/a.test.js": "a\n", "tests/b.test.js": "b\n" },
    { "package.json": pkg({ lint: "node -e 0", test: "node -e 0" }), "tests/a.test.js": "a\nb\n", "tests/b.test.js": "b\ntest.only(1)\n", "tests/new.test.js": "1\n" });
  const r = await run(p.repo, "lint");
  assert.deepEqual(r.result.touches, { definitions: [], adds: ["package.json"], tests: ["tests/a.test.js (only added to)", "tests/b.test.js (changed: it skips or narrows)"] });
  assert.match(r.said, /adds a check and loosens none/);
  assert.ok(!/a person decides/.test(r.said));
});

test("run --baseline: a failure is «not ours» only when the same names fail on the base; a new one is ours", async (t) => {
  const p = product(t,
    { "brain/checks.json": { checks: { unit: "node unit.mjs", lint: "node lint.mjs", types: "node types.mjs" } }, "unit.mjs": say("✖ old fault (3ms)", 1), "lint.mjs": say("ok"), "types.mjs": say("it broke, and names nothing", 1) },
    { "unit.mjs": say("✖ old fault (9ms)", 1), "lint.mjs": say("✖ a new one", 1) });
  const r = await run(p.repo, "unit", "lint", "types", "--baseline");
  assert.match(r.of["office/unit"].description, /^not ours: 1 failing, each also on origin\/test: old fault$/);
  assert.deepEqual(r.of["office/unit"].onBase, { state: "failed", sameByName: ["old fault"], onlyHere: [] });
  assert.equal(r.of["office/unit"].state, "failed", "not ours is still not green");
  assert.match(r.of["office/lint"].description, /^passes on origin\/test; here 1 failing: a new one/);
  assert.match(r.of["office/types"].description, /no name could be read/);
});

test("run: blocked is not failed: a setup that ends badly, a program that is not there, a command that never ends", async (t) => {
  const p = product(t, { "brain/checks.json": { setup: "node -e \"process.exit(3)\"", checks: { unit: "node -e 0" } } }, { "a.txt": "a\n" });
  const r = await run(p.repo, "unit");
  assert.equal(r.of["office/unit"].state, "blocked");
  assert.match(r.of["office/unit"].description, /the setup .* ended with 3/);
  const none = await command("no-such-program-here-at-all", { cwd: p.repo });
  assert.equal(judge(none, "unit").state, "blocked");
  // it is ended by the limit, with the child it started; nothing here waits on a clock of its own
  const never = await command("node -e \"setInterval(()=>{},1000)\"", { cwd: p.repo, minutes: 0.02 });
  assert.equal(never.stopped, true);
  assert.equal(judge(never, "unit", { minutes: 0.02 }).state, "blocked");
});

test("run: a sketch's checks install nothing: office/brain alone runs without the setup, and with another check the setup runs", async (t) => {
  const p = product(t,
    { "brain/checks.json": { setup: "node setup.mjs", checks: { unit: "node unit.mjs", brain: "node brain-ui/brain.mjs check" } }, "setup.mjs": "process.exitCode = 1;", "unit.mjs": say("fine"), "brain-ui/brain.mjs": say("office/brain: passed the map is the code's") },
    { "brain/orders/12/sketch.md": "# Renew a book\n" });
  const brain = await run(p.repo, "brain", "--base", "origin/test");
  assert.equal(brain.of["office/brain"].state, "passed", brain.said);
  assert.match(brain.said, /setup: left out/);
  const both = await run(p.repo, "brain", "unit", "--base", "origin/test");
  assert.equal(both.of["office/unit"].state, "blocked", "the setup ran, and its failure blocks what needs it");
  assert.equal(needsSetup(["brain"], { checks: { brain: "node brain-ui/brain.mjs check && npm test" } }), true, "a command that does more is not the program alone");
});

test("run: one command for two checks prints a line for each; the one with no line did not run", () => {
  const out = "office/lint: passed no problem\nsrc/a.ts:1 rule: words\noffice/types: failed 2 errors\n";
  assert.deepEqual(lineFor(out, "types"), { state: "failed", words: "2 errors" });
  assert.equal(judge({ out, code: 1 }, "lint", { shared: true }).state, "passed");
  assert.equal(judge({ out, code: 1 }, "types", { shared: true }).state, "failed");
  assert.match(judge({ out, code: 1 }, "unit", { shared: true }).words, /did not run/);
  assert.equal(judge({ out: "office/lint: passed\n", code: 2 }, "lint").state, "failed", "it said passed and ended badly");
});

test("run: a secret in an added line or in a commit's message fails its scan, and its value is printed nowhere", async (t) => {
  const p = product(t, { "package.json": { name: "library" } }, { "loans.js": `export const k = "${github}";\n` });
  p.git("commit", "-q", "--allow-empty", "-m", `the key is ${github}`);
  const words = join(scratch(t), "title.txt");
  writeFileSync(words, "Lend a book\n");
  const r = await run(p.repo, "secret-scan", "text-scan", "--words", words);
  assert.equal(r.code, 1);
  assert.match(r.of["office/secret-scan"].description, /^1 found: loans\.js:1 a key by its look$/);
  assert.match(r.of["office/text-scan"].description, /the commits' messages:1 a key by its look/);
  assert.ok(!r.said.includes(github) && !JSON.stringify(r.result).includes(github));
});

test("run: a product's command gets no GitHub key, and what it prints is cleaned", async (t) => {
  const p = product(t, { "brain/checks.json": { checks: { unit: "node unit.mjs" } }, "unit.mjs": `console.log("key:", process.env.GH_TOKEN ?? "none"); console.log("${github}");` }, { "a.txt": "a\n" });
  const before = process.env.GH_TOKEN;
  process.env.GH_TOKEN = "a-made-up-value-for-this-test";
  try {
    const r = await run(p.repo, "unit");
    assert.match(r.said, /key: none/);
    assert.ok(!r.said.includes(github));
  } finally {
    if (before === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = before;
  }
});

test("run --here: this folder as it stands, and uncommitted changes are said", async (t) => {
  const p = product(t, { "brain/checks.json": { setup: "node -e \"process.exit(1)\"", checks: { unit: "node -e 0" } } }, { "a.txt": "a\n" });
  writeFileSync(join(p.repo, "a.txt"), "changed\n");
  const r = await run(p.repo, "unit", "--here");
  assert.equal(r.code, 0);
  assert.equal(r.result.dirty, true);
  assert.throws(() => statusesFor([{ name: "r.json", result: r.result }], { head: p.head }), /not committed/);
});

test("run: with no brain/checks.json the scripts of package.json are read, by the lock file's package manager", () => {
  const scripts = { lint: "eslint .", typecheck: "tsc", test: "vitest", "test:e2e": "playwright test", build: "next build" };
  assert.deepEqual(guess(JSON.stringify({ scripts }), (f) => f === "pnpm-lock.yaml"), { setup: "pnpm install --frozen-lockfile", checks: { lint: "pnpm run lint", types: "pnpm run typecheck", build: "pnpm run build", unit: "pnpm run test", journeys: "pnpm run test:e2e" } });
  assert.deepEqual(guess('{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}', () => false), { setup: null, checks: {} });
  const read = (p) => ({ "web/package.json": '{"scripts":{"lint":"x"}}', "brain-ui/brain.mjs": "" })[p] ?? null;
  assert.deepEqual(settings({ configText: '{"folder": "web"}', read }).checks, { lint: "npm run lint", brain: "node brain-ui/brain.mjs check" });
});

test("run: what it refuses", () => {
  assert.throws(() => parse(["--what"]), /what is/);
  assert.throws(() => parse(["--base"]), /wants a value/);
  for (const bad of ['{"folder": "../else"}', '{"checks": {"verdict": "x"}}', '{"checks": {"lint": ""}}', "not json"]) assert.throws(() => settings({ configText: bad, read: () => null }), Error, bad);
});

test("run: the names of failures, from each tool's words, hold no line number and no time", () => {
  const names = (out) => [...failingNames(out).keys()];
  assert.deepEqual(names("✖ a loan ends (1.2ms)\n✖ failing tests:\n"), ["a loan ends"]);
  assert.deepEqual(names("not ok 3 - a loan ends # time=3\n"), ["a loan ends"]);
  assert.deepEqual(names("  1) [chromium] › e2e/loan.spec.ts:12:3 › lends a book ────\n"), ["[chromium] › e2e/loan.spec.ts › lends a book"]);
  assert.deepEqual(names("FAILED tests/test_loan.py::test_end - assert 1 == 2\n--- FAIL: TestLoan (0.00s)\n"), ["tests/test_loan.py::test_end", "TestLoan"]);
  assert.deepEqual(names("src/a.ts(3,5): error TS2304: Cannot find name 'x'.\n"), ["src/a.ts TS2304: Cannot find name 'x'."]);
  assert.deepEqual(names("/home/me/lib/src/a.ts\n  3:5  error  'x' is unused  no-unused-vars\n"), ["lib/src/a.ts 'x' is unused  no-unused-vars".replace(/\s+/g, " ")]);
  // one more of the same is a new failure
  assert.deepEqual(compare(new Map([["a", 2]]), new Map([["a", 1]])), { shown: false, ours: ["a"], base: [] });
  assert.equal(compare(new Map(), new Map()).shown, false, "no name read is nothing shown");
});

test("the programs run when the skill's folder is a link, as an installer makes it", (t) => {
  const link = join(scratch(t), "linked");
  try {
    symlinkSync(CHECKS, link, "junction");
  } catch {
    return t.skip("this machine makes no link");
  }
  for (const name of ["scan", "clean", "run", "post", "one-change", "voice", "film"]) {
    const r = spawnSync(process.execPath, [join(link, `${name}.mjs`), "--what"], { encoding: "utf8" });
    assert.equal(r.status, 2, `${name}: ${r.stdout}${r.stderr}`);
  }
});

// ── the statuses ──────────────────────────────────────────────────────────────────────────────────────────────────────

const HEAD = "a".repeat(40);
const result = (checks, more = {}) => ({ name: "r.json", result: { head: HEAD, checks, ...more } });

test("post: passed, failed and blocked become success, failure and error; a check that is missing did not run", () => {
  const s = statusesFor([result([{ context: "office/lint", state: "passed", description: "fine" }, { context: "unit", state: "failed", description: `${github} ${"x".repeat(200)}` }, { context: "office/journeys", state: "blocked" }], { verdict: "no" })], { head: HEAD, expect: ["lint", "types"] });
  assert.deepEqual(s.map((x) => [x.context, x.state]), [["office/lint", "success"], ["office/unit", "failure"], ["office/journeys", "error"], ["office/verdict", "failure"], ["office/types", "error"]]);
  for (const x of s) assert.ok(x.description.length <= 140 && !x.description.includes(github));
  assert.equal(s.at(-1).description, "it did not run");
});

test("post: another commit's results, a verdict given as a check and a name that is none are refused", () => {
  assert.throws(() => statusesFor([result([])], { head: "b".repeat(40) }), /run the checks again/);
  assert.throws(() => statusesFor([result([{ context: "office/verdict", state: "passed" }])], { head: HEAD }), /never a check/);
  assert.throws(() => statusesFor([result([{ context: "office/Not A Name", state: "passed" }])], { head: HEAD }), /no check's name/);
  const two = statusesFor([result([{ context: "office/unit", state: "failed" }]), result([{ context: "office/unit", state: "passed" }])], { head: HEAD });
  assert.deepEqual(two.map((x) => x.state), ["failure"], "the worse of two stands");
  assert.deepEqual(statusesFor([result([], { verdict: "human" })], { head: HEAD }), [], "a person decides: no verdict is posted");
});

test("post: the command posts on the pull request's head, through GitHub's program", (t) => {
  const file = join(scratch(t), "r.json");
  writeFileSync(file, JSON.stringify({ head: HEAD, checks: [{ context: "office/lint", state: "passed", description: "fine" }], verdict: "yes" }));
  const calls = [];
  const gh = (args, input) => {
    calls.push([args, input]);
    return args[1] === "repos/o/r/pulls/7" ? `${HEAD}\n` : "{}";
  };
  assert.equal(post(["--repo", "o/r", "--pr", "7", file], { gh, print: () => {} }), 0);
  assert.deepEqual(calls.slice(1).map(([a, i]) => [a[3], JSON.parse(i).context]), [[`repos/o/r/statuses/${HEAD}`, "office/lint"], [`repos/o/r/statuses/${HEAD}`, "office/verdict"]]);
});

test("post --read: one failure ever stops a head, a pending or a missing verdict is not green, and nothing at all is «no checks ran»", () => {
  const ok = (context) => ({ context, state: "success", description: "" });
  assert.equal(read({ statuses: [ok("office/lint"), ok("office/verdict")], runs: [{ name: "ci", status: "completed", conclusion: "success" }] }).code, 0);
  const red = read({ statuses: [ok("office/unit"), { context: "office/unit", state: "failure", description: "1 failing" }, ok("office/verdict")], runs: [] });
  assert.equal(red.code, 1);
  assert.match(red.lines[0], /a later success does not undo it/);
  assert.match(read({ statuses: [ok("office/lint")], runs: [] }).lines.join(), /no verdict/);
  assert.equal(read({ statuses: [ok("office/verdict")], runs: [{ name: "ci", status: "in_progress", conclusion: null }] }).code, 1);
  assert.equal(read({ statuses: [], runs: [] }).code, 3);
});

// ── one change ────────────────────────────────────────────────────────────────────────────────────────────────────────

const pr = (number, body, ref = `build/${number}-x`) => ({ number, body, ref, base: "test" });

test("one-change: the later of two open changes on one screen waits; the earlier one does not", () => {
  const a = pr(5, "Closes #1\nScreens touched: `books`, loans/new");
  const b = pr(9, "Closes #2\n**Screens touched:** loans/new");
  assert.deepEqual(oneChange(b, [a, b]), { state: "failed", words: "#5 is open and touches loans/new too: this one waits for it" });
  assert.equal(oneChange(a, [a, b]).state, "passed");
  assert.equal(oneChange(b, [pr(5, a.body, "sketch/1-x"), b]).state, "passed", "a sketch changes no screen");
  assert.equal(oneChange(pr(9, "Screens touched: members"), [a]).state, "passed");
  assert.match(oneChange(b, [pr(3, "a person's own words")]).words, /#3 list no screens/);
});

test("one-change: no line is blocked, «none» passes, and a line inside a fence is not read", () => {
  assert.equal(oneChange(pr(9, "no line"), []).state, "blocked");
  assert.equal(oneChange(pr(9, "Screens touched: none"), []).state, "passed");
  assert.equal(screensOf("```\nScreens touched: books\n```\n"), null);
});

test("one-change: the command writes what post.mjs takes", (t) => {
  const out = join(scratch(t), "one.json");
  const gh = (args) => (args[1] === "--paginate" ? `${JSON.stringify(pr(5, "Screens touched: books"))}\n` : JSON.stringify({ ...pr(9, "Screens touched: books"), head: HEAD }));
  assert.equal(oneChangeMain(["--repo", "o/r", "--pr", "9", "--out", out], { gh, print: () => {} }), 1);
  const s = statusesFor([{ name: out, result: JSON.parse(readFileSync(out, "utf8")) }], { head: HEAD });
  assert.deepEqual(s.map((x) => [x.context, x.state]), [["office/one-change", "pending"]]);
});

test("one-change: a wait stops no head for good: once the earlier change has landed, the same head goes green", () => {
  const one = (state, at) => ({ context: "office/one-change", state, created_at: at });
  const rest = [{ context: "office/unit", state: "success" }, { context: "office/verdict", state: "success" }];
  assert.equal(read({ statuses: [one("pending", "1"), ...rest], runs: [] }).code, 1, "it waits");
  assert.equal(read({ statuses: [one("pending", "1"), one("success", "2"), ...rest], runs: [] }).code, 0, "and then it is green");
  assert.equal(read({ statuses: [one("failure", "1"), one("success", "2"), ...rest], runs: [] }).code, 1, "where a failure never is");
});
