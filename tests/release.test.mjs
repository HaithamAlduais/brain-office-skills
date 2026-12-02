// The gates and the release: the commands gates.md and release.md give are run as they are written, on a small
// repository of their own with a stand-in for gh, and the files a product copies whole hold what the parts say of them.
// Nothing reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GUARD } from "../skills/brain/hermes/settings.mjs";
import { statusesFor } from "../skills/brain/checks/post.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain");
const read = (f) => readFileSync(join(SKILL, f), "utf8").replace(/\r\n/g, "\n");
const GATES = read("gates.md");
const RELEASE = read("release.md");
const FLOW = read("templates/office-checks.yml");

// git's own shell: on Windows the «bash» of the path may be WSL's
const BASH = process.platform === "win32" ? resolve(execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(), "../../../bin/bash.exe") : "/bin/bash";
const shell = { skip: existsSync(BASH) ? false : "no bash here" };

/** The one shell block of a part that holds these words, without its indent, its names put in. */
function block(text, words, names = {}) {
  const found = [...text.matchAll(/^( *)```sh\n([\s\S]*?)\n\1```$/gm)].filter((m) => m[2].includes(words));
  assert.equal(found.length, 1, `${found.length} shell blocks hold «${words}»`);
  let out = found[0][2].split("\n").map((l) => l.slice(found[0][1].length)).join("\n");
  for (const [k, v] of Object.entries(names)) out = out.replaceAll(k, v);
  return out;
}

/** A bare origin and a clone of it, with the branches main (live) and test, one commit on both. */
function product() {
  const dir = mkdtempSync(join(tmpdir(), "release-"));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, "none"), GIT_CONFIG_NOSYSTEM: "1" };
  for (const who of ["AUTHOR", "COMMITTER"]) Object.assign(env, { [`GIT_${who}_NAME`]: "mona", [`GIT_${who}_EMAIL`]: "mona@example.test" });
  const repo = join(dir, "library");
  const git = (...a) => execFileSync("git", a, { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  execFileSync("git", ["init", "--quiet", "--bare", join(dir, "origin.git")], { env });
  execFileSync("git", ["init", "--quiet", "-b", "main", repo], { env });
  git("config", "core.autocrlf", "false");
  git("remote", "add", "origin", join(dir, "origin.git"));
  const commit = (file, words) => {
    writeFileSync(join(repo, file), `${words}\n`);
    git("add", file);
    git("commit", "--quiet", "-m", words);
    return git("rev-parse", "HEAD");
  };
  const first = commit("books.txt", "the books");
  git("branch", "test");
  git("push", "--quiet", "origin", "main", "test");
  /** A pull request's merge into `into`: a branch with one file, merged by a merge commit. */
  const land = (into, branch, file, words) => {
    git("switch", "--quiet", "-c", branch, `origin/${into}`);
    const head = commit(file, words);
    git("switch", "--quiet", into);
    git("merge", "--quiet", "--no-ff", "-m", `merge ${branch}`, branch);
    git("push", "--quiet", "origin", into);
    return { head, merge: git("rev-parse", "HEAD") };
  };
  const run = (script, path = []) => execFileSync(BASH, ["-c", script], { cwd: repo, env: { ...env, PATH: [...path, env.PATH ?? env.Path].join(delimiter) }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return { dir, repo, git, commit, land, run, first, end: () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}

test("gates 5: a commit no pull request put on the test branch is printed, and one that did is not", shell, () => {
  const p = product();
  try {
    const a = p.land("test", "build/12-renew", "renew.txt", "renew a book");
    const bin = join(p.dir, "bin");
    mkdirSync(bin);
    // what GitHub would answer, already through --jq: the merged pull requests of the test branch
    writeFileSync(join(p.dir, "merged"), `${a.merge}\t13\tbuild/12-renew\tRenew a book\n`);
    writeFileSync(join(bin, "gh"), `#!/bin/sh\ncat "$(dirname "$0")/../merged"\n`);
    chmodSync(join(bin, "gh"), 0o755);
    const look = () => p.run(block(GATES, "rev-list --first-parent", { "<from>": p.first, "<test>": "test", "<R>": "mona/library" }), [bin]).trim();
    assert.equal(look(), "");
    const outside = p.commit("outside.txt", "by hand");
    p.git("push", "--quiet", "origin", "test");
    assert.equal(look(), outside);
  } finally {
    p.end();
  }
});

test("gates 5: the trial merge is the merge: its tree is the one the test branch has after it, and the checks run on it", shell, () => {
  const p = product();
  try {
    p.git("switch", "--quiet", "-c", "build/14-shelf", "origin/test");
    const head = p.commit("shelf.txt", "a shelf");
    p.land("test", "build/12-renew", "renew.txt", "renew a book");
    const lines = block(GATES, "merge-tree --write-tree", { "<head>": head, "<test>": "test", "<S>": SKILL.replaceAll("\\", "/"), "run.mjs ": "run.mjs secret-scan " });
    const out = p.run(`set -e\n${lines}\necho "tree $tree"`);
    assert.match(out, /office\/secret-scan: passed/);
    assert.equal(readFileSync(join(p.repo, "theirs.txt"), "utf8"), "renew.txt\n");
    const tree = /^tree ([0-9a-f]{40})$/m.exec(out)[1];
    p.git("switch", "--quiet", "test");
    p.git("merge", "--quiet", "--no-ff", "-m", "merge", "build/14-shelf");
    assert.equal(p.git("rev-parse", "HEAD^{tree}"), tree);
  } finally {
    p.end();
  }
});

test("release 3: the name is the day's next number, and a live branch with a mend the test branch lacks is seen", shell, () => {
  const p = product();
  try {
    p.land("test", "build/12-renew", "renew.txt", "renew a book");
    const script = block(RELEASE, "candidate=$(git rev-parse", { "<test>": "test", "<live>": "main" }).replace(/day=\$\(.*\)/, "day=2026.12.05");
    assert.ok(script.includes("day=2026.12.05"));
    const name = () => p.run(`${script}\necho "$name"`);
    assert.match(name(), /^nothing on live is missing from test\nv2026\.12\.05-1\n$/);
    for (const t of ["v2026.12.05-2", "v2026.12.05-9", "v2026.12.05-10", "v2026.12.04-30"]) p.git("tag", t, p.first);
    p.git("push", "--quiet", "origin", "--tags");
    assert.match(name(), /v2026\.12\.05-11\n$/);
    p.land("main", "hotfix/15-limit", "limit.txt", "three books at most");
    assert.equal(name(), "v2026.12.05-11\n");
  } finally {
    p.end();
  }
});

test("release 5: the tag on the candidate is found from the test branch after the owner's merge commit", shell, () => {
  const p = product();
  try {
    const { merge: candidate } = p.land("test", "build/12-renew", "renew.txt", "renew a book");
    p.git("switch", "--quiet", "main");
    p.git("merge", "--quiet", "--no-ff", "-m", "Release v2026.12.05-1", candidate);
    p.git("push", "--quiet", "origin", "main");
    p.git("tag", "v2026.12.05-1", candidate);
    p.git("push", "--quiet", "origin", "--tags");
    p.land("test", "build/14-shelf", "shelf.txt", "a shelf");
    assert.equal(p.run(`${block(RELEASE, "last=$(git describe", { "<test>": "test", "<live>": "main" })}\necho "$last"`), "v2026.12.05-1\n");
  } finally {
    p.end();
  }
});

test("release: a session opens it as a draft and no line of the part marks it ready or merges it", () => {
  assert.match(block(RELEASE, "base=<live>"), /-F draft=true/);
  for (const [, , text] of RELEASE.matchAll(/^( *)```sh\n([\s\S]*?)\n\1```$/gm)) assert.ok(!/gh pr (?:merge|ready)|pulls\/\S+\/merge|--delete-branch/.test(text), text);
  assert.match(RELEASE, /\*\*One rule over all of it: the owner alone moves the live branch\.\*\*/);
});

test("the checks workflow: results that come with a verdict lose it, and a run that left none is not green", () => {
  const script = /node --input-type=module -e '\n([\s\S]*?)\n\s*'\n/.exec(FLOW)[1];
  const dir = mkdtempSync(join(tmpdir(), "release-flow-"));
  const head = "a".repeat(40);
  const kept = () => {
    execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: dir, env: { ...process.env, HEAD_SHA: head } });
    return JSON.parse(readFileSync(join(dir, "results.json"), "utf8"));
  };
  try {
    assert.deepEqual(kept(), { head, checks: [] });
    assert.deepEqual(statusesFor([{ name: "r", result: kept() }], { head, expect: ["secret-scan"] }).map((s) => [s.context, s.state]), [["office/secret-scan", "error"]]);
    mkdirSync(join(dir, "in"));
    const lint = { context: "office/lint", state: "passed", description: "0 problems" };
    writeFileSync(join(dir, "in", "results.json"), JSON.stringify({ head: "b".repeat(40), verdict: "yes", checks: [lint, { context: "office/verdict", state: "passed" }, { context: "office/one-change", state: "passed" }, { context: "other", state: "passed" }] }));
    assert.deepEqual(kept(), { head, checks: [lint] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the checks workflow: the job that runs the change holds no key that writes, and the job that posts runs none of it", () => {
  const code = FLOW.replace(/^\s*#.*$/gm, "");
  assert.ok(!code.includes("pull_request_target"));
  const [, run, post] = /\n {2}run:\n([\s\S]*?)\n {2}post:\n([\s\S]*)$/.exec(code);
  assert.ok(!/: write|GH_TOKEN|github\.token|secrets\./.test(run));
  assert.ok(!/path: product|working-directory|run\.mjs/.test(post));
  assert.equal((post.match(/: write/g) ?? []).join(), ": write");
  assert.match(post, /statuses: write/);
  const uses = [...code.matchAll(/- uses: (\S+)/g)].map((m) => m[1]);
  assert.ok(uses.length >= 6);
  for (const u of uses) assert.match(u, /^actions\/[a-z-]+@[0-9a-f]{40}$/);
  assert.equal((code.match(/ref: SKILL_COMMIT/g) ?? []).length, (code.match(/repository: HaithamAlduais\/brain-office-skills/g) ?? []).length);
  // a person's words reach the shell as variables, never inside a command
  for (const m of code.matchAll(/run: \|?([\s\S]*?)(?=\n {6}- |$)/g)) assert.ok(!m[1].includes("${{"), m[1]);
});

test("the rulesets: what each holds, and no status is required that a sketch's pull request does not carry", () => {
  const [onTest, live, owner] = ["test", "live", "live-owner"].map((n) => JSON.parse(read(`templates/ruleset-${n}.json`)));
  const rule = (r, type) => r.rules.find((x) => x.type === type);
  for (const r of [onTest, live]) {
    assert.deepEqual(r.bypass_actors, []);
    for (const t of ["deletion", "non_fast_forward", "pull_request"]) assert.ok(rule(r, t), `${r.name}: ${t}`);
    assert.equal(rule(r, "pull_request").parameters.required_approving_review_count, 0);
  }
  assert.deepEqual(rule(onTest, "required_status_checks").parameters.required_status_checks.map((c) => c.context), ["office/secret-scan", "office/verdict"]);
  assert.deepEqual(rule(live, "pull_request").parameters.allowed_merge_methods, ["merge"]);
  assert.deepEqual(owner.rules.map((r) => r.type), ["update"]);
  assert.deepEqual(owner.bypass_actors.map((a) => [a.actor_type, a.bypass_mode]), [["User", "pull_request"]]);
});

test("the guarded paths are one list: the dispatcher's, the code owners' and the part's", () => {
  const owned = read("templates/CODEOWNERS").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/)[0]);
  const part = /## 3\. The guarded paths[\s\S]*?\*\*Why:\*\*/.exec(GATES)[0];
  for (const g of [...DEFAULT_GUARD, "brain/office.json", "brain/checks.json"]) {
    assert.ok(owned.includes(`/${g}`), `CODEOWNERS lacks ${g}`);
    assert.ok(part.includes(`\`${g}\``), `gates.md 3 lacks ${g}`);
  }
});

test("every file of templates/ is named in a part, and each «gates.md» or «release.md» section pointed at is there", () => {
  for (const f of ["CODEOWNERS", "office-checks.yml", "ruleset-test.json", "ruleset-live.json", "ruleset-live-owner.json"]) assert.ok(GATES.includes(f), f);
  const heads = { gates: GATES, release: RELEASE };
  for (const t of [GATES, RELEASE, FLOW, read("templates/CODEOWNERS")])
    for (const m of t.matchAll(/`?(gates|release)\.md`?(?:, |'s )?(?:section )?(\d+)\b/g)) assert.match(heads[m[1]], new RegExp(`^## ${m[2]}\\. `, "m"), m[0]);
});
