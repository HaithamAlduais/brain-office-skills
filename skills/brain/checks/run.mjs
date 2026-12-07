#!/usr/bin/env node
// Runs a product's checks at one commit, in a fresh copy of it, and says each result as a line
// `office/<check>: passed|failed|blocked <words>`. It runs from the skill's own folder on a project that has none of
// this; it needs Node and git, no package. It holds no GitHub key and posts nothing: post.mjs does that, from the file
// this writes, so the program that runs the product's code never has the key.
//
//   node <skill folder>/checks/run.mjs [check …] --base origin/<test> [options]
//
//   check …          some of them (default: every one the product has, then secret-scan, text-scan, and voice
//                    where the base's brain/voice.md has its list «Never say»)
//   --base <rev>     the test branch, as git names it (default origin/test). The commands are read from ITS
//                    brain/checks.json, never the change's own, so a change cannot loosen the check that judges it
//   --head <rev>     the commit to check (default HEAD)
//   --here           run in this folder as it stands, with no fresh copy and no setup: the builder's quick way
//   --words <file>…  files of words for text-scan: the pull request's title and text (commit messages are always read)
//   --baseline       when a product's check fails, run the same one on --base too, and say by name what fails there too
//   --minutes <n>    how long one command may take (default 30); then it is stopped and «blocked»
//   --config <file>  read the commands from this file instead of the base's brain/checks.json
//   --list           only say which checks there are and their commands
//   --out <file>     also write {"head", "base", "checks": [{"context", "state", "description"}], …} there
//
// brain/checks.json: {"folder": ".", "setup": "npm ci", "minutes": 30, "checks": {"lint": "npm run lint", "unit": "npm test", …}}
// Without it, the package.json scripts are read. Commands that are the same for two checks run once, and must then
// print one line for each, in the form above.
//
// Exit: 0 every check passed · 1 one did not · 2 it could not run.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, posix } from "node:path";
import { pathToFileURL } from "node:url";
import { checksFilesOf } from "../hermes/checks.mjs";
import { clean } from "./clean.mjs";
import { scanDiff, scanText } from "./scan.mjs";
import { sayFound, voiceDiff, voiceOf } from "./voice.mjs";

const NAME = /^[a-z0-9][a-z0-9-]{0,29}$/;
const OURS = ["secret-scan", "text-scan"];
// the names a package.json's script may have for each check, the first one found
const SCRIPTS = { lint: ["lint"], types: ["typecheck", "type-check", "check-types", "types", "tsc"], build: ["build"], unit: ["test:unit", "unit", "test"], journeys: ["e2e", "test:e2e", "journeys", "playwright"] };
const LOCKS = [["pnpm-lock.yaml", "pnpm", "pnpm install --frozen-lockfile"], ["yarn.lock", "yarn", "yarn install --frozen-lockfile"], ["bun.lock", "bun", "bun install --frozen-lockfile"], ["bun.lockb", "bun", "bun install --frozen-lockfile"], ["package-lock.json", "npm", "npm ci"]];
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__|e2e|spec|cypress|playwright)\/|[._-](?:test|spec)\.[^/]+$|(?:^|\/)test_[^/]+\.py$|_test\.(?:go|py|rb|dart)$/i;

// ── git ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const git = (cwd, args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
/** A file's text at a commit, or null. */
export function fileAt(root, rev, path) {
  try {
    return git(root, ["show", `${rev}:${path}`]);
  } catch {
    return null;
  }
}

/** A fresh copy of one commit: a clone of its own, so what runs in it cannot reach the real repository's settings or
 *  its remote. Its files keep the line ends they were committed with, whatever this machine's git rewrites. */
function freshCopy(root, sha, { name: baseName, sha: baseSha }, scratch, name) {
  const to = join(scratch, name);
  execFileSync("git", ["clone", "--quiet", "--shared", "--no-checkout", root, to], { stdio: ["ignore", "pipe", "pipe"] });
  git(to, ["config", "core.autocrlf", "false"]);
  git(to, ["config", "core.longpaths", "true"]); // Windows: a path longer than 260 characters
  git(to, ["config", "core.hooksPath", "/dev/null"]);
  git(to, ["checkout", "--quiet", "--detach", sha]);
  git(to, ["remote", "set-url", "origin", "no-remote-in-a-check"]);
  // a check that asks what changed since the test branch finds it under the name it knows
  if (/^origin\/[\w./-]+$/.test(baseName)) git(to, ["update-ref", `refs/remotes/${baseName}`, baseSha]);
  return to;
}

// ── what the product's checks are ─────────────────────────────────────────────────────────────────────────────────────

/** The checks read from a package.json's scripts: { checks: { name: command } }. `has(path)` says a file is there. */
export function guess(packageText, has) {
  let scripts = {};
  try {
    scripts = JSON.parse(packageText ?? "{}").scripts ?? {};
  } catch {
    // not JSON: no script is read
  }
  const [, pm = "npm", setup = null] = LOCKS.find(([lock]) => has(lock)) ?? [];
  const checks = {};
  for (const [name, options] of Object.entries(SCRIPTS)) {
    const script = options.find((s) => typeof scripts[s] === "string" && !/no test specified/.test(scripts[s]));
    if (script) checks[name] = `${pm} run ${script}`;
  }
  return { setup, checks };
}

function inside(folder) {
  if (typeof folder !== "string" || isAbsolute(folder) || folder.split(/[\\/]/).includes("..")) throw new Error(`brain/checks.json: the folder «${folder}» is not inside the repository`);
  return posix.normalize(folder);
}

/** The product's settings for its checks: { from, folder, setup, minutes, checks }. `configText`: brain/checks.json. */
export function settings({ configText, read, from = "brain/checks.json on the test branch" }) {
  const own = {};
  let said = {};
  if (configText !== null && configText !== undefined) {
    try {
      said = JSON.parse(configText);
    } catch (e) {
      throw new Error(`${from} is not JSON: ${e.message}`);
    }
    for (const [name, command] of Object.entries(said.checks ?? {})) {
      if (!NAME.test(name) || OURS.includes(name) || ["verdict", "one-change"].includes(name)) throw new Error(`${from}: «${name}» is not a name a product's check may have`);
      if (typeof command !== "string" || !command.trim()) throw new Error(`${from}: ${name} has no command`);
      own[name] = command;
    }
  }
  const folder = inside(said.folder ?? ".");
  const at = (p) => posix.normalize(posix.join(folder, p));
  const g = guess(read(at("package.json")), (p) => read(at(p)) !== null);
  const checks = said.checks ? own : g.checks;
  if (!checks.brain && read("brain-ui/brain.mjs") !== null) checks.brain = "node brain-ui/brain.mjs check";
  return { from: said.checks ? from : "the scripts of package.json (there is no brain/checks.json with checks)", folder, setup: said.setup ?? g.setup, minutes: said.minutes ?? null, checks };
}

// ── running ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a product's command is given: this machine's variables without GitHub's keys (a check needs none), and «CI», so
 *  that a test tool runs once instead of watching. */
function environment() {
  const env = { ...process.env, CI: "1", NO_COLOR: "1" };
  for (const k of Object.keys(env)) if (/^(?:GH|GITHUB)_.*(?:TOKEN|PAT)$|^(?:NODE_TEST_CONTEXT|FORCE_COLOR)$/i.test(k)) delete env[k];
  return env;
}

function endTree(child) {
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-child.pid, "SIGKILL");
  } catch {
    // nothing of it is left
  }
}

/** One command line, in a shell: { code, out, stopped }. What it started and left is ended with it. */
export function command(line, { cwd, minutes = 30, print = () => {} }) {
  return new Promise((done) => {
    const child = spawn(line, { cwd, shell: true, detached: process.platform !== "win32", windowsHide: true, env: environment(), stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let stopped = false;
    const take = (d) => (out += d);
    child.stdout.setEncoding("utf8").on("data", take);
    child.stderr.setEncoding("utf8").on("data", take);
    const limit = setTimeout(() => {
      stopped = true;
      endTree(child);
    }, minutes * 60_000);
    let late = null;
    const end = (code) => {
      clearTimeout(limit);
      clearTimeout(late);
      process.off("exit", onExit);
      print(clean(out).text);
      done({ code, out, stopped });
    };
    const onExit = () => endTree(child);
    process.on("exit", onExit);
    child.on("error", (e) => {
      out += `\n${e.message}`;
      end(127);
    });
    // when the command itself has ended, what it left running is ended too, or its output would never close
    child.on("exit", (code) => {
      if (process.platform !== "win32") endTree(child);
      late = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, 5000);
      child.once("close", () => end(code ?? 1));
    });
  });
}

/** The last line a command printed for a check in the fixed form: { state, words }, or null. */
export function lineFor(out, name) {
  const found = [...plain(out).matchAll(/^\s*office\/([a-z0-9-]+): (passed|failed|blocked)\b[\s,:·—-]*(.*)$/gm)].filter((m) => m[1] === name).pop();
  return found ? { state: found[2], words: found[3].trim() } : null;
}

// eslint-disable-next-line no-control-regex
const plain = (out) => String(out).replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "");

/** The names of what failed, read from a test tool's, a linter's or a type checker's words: a Map of name → how often.
 *  A name holds no line number and no time, so the same failure has the same name on another commit. */
export function failingNames(out) {
  const names = new Map();
  const add = (n) => {
    const name = n.replace(/\s*[([]?\d+(?:\.\d+)?\s?m?s[)\]]?\s*$/, "").trim();
    if (name) names.set(name, (names.get(name) ?? 0) + 1);
  };
  let file = "";
  for (const line of plain(out).split("\n")) {
    let m;
    if ((m = /^\s*not ok \d+ - (.+?)(?: # .*)?$/.exec(line))) add(m[1]); // TAP
    else if ((m = /^\s*✖ (?!failing tests:|\d+ problems?)(.+)$/.exec(line))) add(m[1]); // node --test
    else if ((m = /^\s*[✕×] (.+)$/.exec(line))) add(m[1]); // jest, vitest
    else if ((m = /^\s*FAIL\s+(.+)$/.exec(line))) add(m[1]); // jest, vitest
    else if ((m = /^\s*\d+\) (\[[^\]]+\] › .+?)\s*[─-]*$/.exec(line))) add(m[1].replace(/:\d+:\d+/g, "")); // playwright
    else if ((m = /^FAILED (\S+)/.exec(line))) add(m[1]); // pytest
    else if ((m = /^\s*--- FAIL: (\S+)/.exec(line))) add(m[1]); // go
    else if ((m = /^(.+?)[(:]\d+[,:]\d+\)?(?: -|:) error (TS\d+: .+)$/.exec(line))) add(`${m[1]} ${m[2]}`); // tsc
    else if ((m = /^((?:[A-Za-z]:)?[\\/]?\S*[\\/.]\S+)$/.exec(line))) file = m[1].split(/[\\/]/).slice(-3).join("/"); // eslint: the file, then its rows
    else if (file && (m = /^\s+\d+:\d+\s+error\s+(.+)$/.exec(line))) add(`${file} ${m[1].replace(/\s+/g, " ")}`);
  }
  return names;
}

/** Which failures are on the base too, by name: { shown, ours, base }. `shown`: every one of them is. */
export function compare(head, base) {
  const ours = [...head].filter(([name, n]) => n > (base.get(name) ?? 0)).map(([name]) => name);
  const both = [...head.keys()].filter((name) => !ours.includes(name));
  return { shown: head.size > 0 && !ours.length, ours, base: both };
}

const few = (names) => `${names.slice(0, 3).join("; ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;

/** What one run of a command says of one check: { state, words, failing }. */
export function judge(run, name, { shared = false, minutes = 30 } = {}) {
  if (run.stopped) return { state: "blocked", words: `stopped after ${minutes} minutes`, failing: new Map() };
  const line = lineFor(run.out, name);
  const failing = failingNames(run.out);
  if (line) {
    // the line decides, but a command that ended badly with no check named as bad passed nothing
    const other = /^\s*office\/[a-z0-9-]+: (?:failed|blocked)\b/m.test(plain(run.out));
    if (line.state === "passed" && run.code !== 0 && !other) return { state: "failed", words: `it said passed and ended with ${run.code}`, failing };
    return { ...line, failing: line.state === "failed" ? failing : new Map() };
  }
  if (shared) return { state: "blocked", words: "it did not run: its command printed no line for it", failing: new Map() };
  if (run.code === 0) return { state: "passed", words: "its command ended with 0", failing: new Map() };
  if (run.code === 127 || run.code === 9009 || /is not recognized as an internal or external command/.test(run.out)) return { state: "blocked", words: "its program is not on this machine", failing: new Map() };
  return { state: "failed", words: failing.size ? `${failing.size} failing: ${few([...failing.keys()])}` : `its command ended with ${run.code}`, failing };
}

/** Does any of these checks need the setup? The Brain's own program needs no package, so a sketch's checks install
 *  nothing: `office/brain` by `node brain-ui/brain.mjs check` alone runs at once. */
export function needsSetup(names, conf) {
  return names.some((n) => !(n === "brain" && /^node +brain-ui\/brain\.mjs +check(?: +--strict)?$/.test(String(conf.checks[n]).trim())));
}

async function productChecks(dir, names, conf, { minutes, setup, print }) {
  const cwd = join(dir, conf.folder);
  const results = new Map();
  if (setup && conf.setup && !needsSetup(names, conf)) print(`\n━━━ setup: left out, because ${names.join(", ")} needs no package ━━━`);
  else if (setup && conf.setup) {
    print(`\n━━━ setup: ${conf.setup} ━━━`);
    const r = await command(conf.setup, { cwd, minutes, print });
    if (r.code !== 0 || r.stopped) {
      for (const n of names) results.set(n, { state: "blocked", words: `the setup (${conf.setup}) ${r.stopped ? `was stopped after ${minutes} minutes` : `ended with ${r.code}`}`, failing: new Map() });
      return results;
    }
  }
  const groups = new Map();
  for (const n of names) groups.set(conf.checks[n], [...(groups.get(conf.checks[n]) ?? []), n]);
  for (const [line, of] of groups) {
    print(`\n━━━ ${of.join(", ")}: ${line} ━━━`);
    // brain's program reads the repository's root; the others run in the product's folder
    const r = await command(line, { cwd: of.length === 1 && of[0] === "brain" ? dir : cwd, minutes, print });
    for (const n of of) results.set(n, judge(r, n, { shared: of.length > 1, minutes }));
  }
  return results;
}

// ── what the change does to the checks themselves ─────────────────────────────────────────────────────────────────────

/** The parts of a package.json that say how checks run: all of it but its version and its lists of packages. */
const howItRuns = (text) => {
  try {
    const p = JSON.parse(text ?? "{}");
    for (const k of ["version", "dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) delete p[k];
    return JSON.stringify(p);
  } catch {
    return text;
  }
};

/** Does this command do all that it did? The same, or the same and then one more that must also pass. */
export function grew(was, now) {
  if (now === was) return true;
  if (typeof now !== "string" || !now.startsWith(`${was} && `)) return false;
  return !/[|;&`\n]|\$\(/.test(now.slice(was.length + 4).replaceAll("&&", ""));
}

/** Does the new text of brain/checks.json or of a package.json only add a check, and loosen none? Everything that was
 *  there is as it was, or grew. Any other file is never judged here: an added line can loosen it. `had`: the commands
 *  that were there before there was a brain/checks.json. */
export function onlyAdds(file, was, now, had = {}) {
  try {
    const n = JSON.parse(now);
    const all = (a, b, rest) => JSON.stringify(Object.entries(a).filter(([k]) => k !== rest).sort()) === JSON.stringify(Object.entries(b).filter(([k]) => k !== rest).sort());
    if (file === "brain/checks.json") {
      const w = was === null ? null : JSON.parse(was);
      return (w === null ? (n.folder ?? ".") === "." : all(w, n, "checks")) && Object.entries(w?.checks ?? had).every(([k, line]) => grew(line, n.checks?.[k]));
    }
    if (!/(?:^|\/)package\.json$/.test(file) || was === null) return false;
    const w = JSON.parse(howItRuns(was));
    const scripts = Object.entries(w.scripts ?? {}).filter(([, line]) => !/no test specified/.test(line));
    // a new «pretest» runs before a check that was there, and could change what it sees
    const before = Object.keys(n.scripts ?? {}).some((k) => !(k in (w.scripts ?? {})) && /^(?:pre|post)/.test(k));
    return all(w, JSON.parse(howItRuns(now)), "scripts") && !before && scripts.every(([k, line]) => grew(line, n.scripts?.[k]));
  } catch {
    return false;
  }
}

const NARROWED = /\.(?:only|skip|skipIf|todo|fixme|fails)\b|\b(?:xit|xdescribe|xtest|fit|fdescribe)\(|skip:|pytest\.mark\.(?:skip|xfail)|\bt\.Skip/;

/** The files of the change that define the checks (`adds`: those that only add a check and loosen none), and the tests
 *  it changes or deletes (a new test is expected). */
export function touched(root, base, head, conf) {
  const from = git(root, ["merge-base", base, head]).trim();
  const rows = git(root, ["diff", "--no-renames", "--name-status", from, head]).split("\n").filter(Boolean).map((r) => r.split("\t"));
  const read = (p) => fileAt(root, base, p);
  const define = new Set(["brain/checks.json"]);
  for (const line of Object.values(conf.checks)) {
    for (const f of checksFilesOf(conf.folder === "." ? line : `cd ${conf.folder} && ${line}`, read)) define.add(f);
  }
  const locks = new Set([...LOCKS.map(([l]) => l), "npm-shrinkwrap.json"]);
  const isPackage = (f) => /(?:^|\/)package\.json$/.test(f);
  const defining = rows.map(([, f]) => f).filter((f) => (define.has(f) && !locks.has(posix.basename(f)) && !(isPackage(f) && howItRuns(read(f)) === howItRuns(fileAt(root, head, f)))) || f.startsWith(".github/workflows/"));
  const adds = defining.filter((f) => onlyAdds(f, read(f), fileAt(root, head, f), conf.checks));
  const how = (status, f) => {
    if (status === "D") return "deleted";
    const diff = git(root, ["diff", "--no-renames", "--no-color", "--no-ext-diff", "-U0", from, head, "--", f]).split("\n").slice(4);
    if (diff.some((l) => l.startsWith("+") && NARROWED.test(l))) return "changed: it skips or narrows";
    return diff.some((l) => l.startsWith("-")) ? "changed" : "only added to";
  };
  return {
    definitions: defining.filter((f) => !adds.includes(f)),
    adds,
    tests: rows.filter(([status, f]) => status !== "A" && TEST_FILE.test(f)).map(([status, f]) => `${f} (${how(status, f)})`),
  };
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function parse(argv) {
  const o = { checks: [], base: "origin/test", head: "HEAD", here: false, words: [], baseline: false, minutes: null, config: null, list: false, out: null };
  const value = (i, flag) => {
    if (argv[i] === undefined || argv[i].startsWith("--")) throw new Error(`${flag} wants a value`);
    return argv[i];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (["--base", "--head", "--config", "--out"].includes(a)) o[a.slice(2)] = value(++i, a);
    else if (a === "--minutes") o.minutes = Number(value(++i, a));
    else if (["--here", "--baseline", "--list"].includes(a)) o[a.slice(2)] = true;
    else if (a === "--words") while (argv[i + 1] && !argv[i + 1].startsWith("--")) o.words.push(argv[++i]);
    else if (NAME.test(a)) o.checks.push(a);
    else throw new Error(`what is «${a}»? See the first lines of run.mjs`);
  }
  if (o.minutes !== null && !(o.minutes > 0)) throw new Error("--minutes wants a number above 0");
  return o;
}

const whereFound = (found) => `${found.length} found: ${few(found.map((f) => `${f.file}${f.line ? `:${f.line}` : ""} ${f.kind}`))}`;

/** Runs them. `print`: where words go. Returns { code, result }. */
export async function main(argv, { cwd = process.cwd(), print = (s) => console.log(s) } = {}) {
  const o = parse(argv);
  const root = git(cwd, ["rev-parse", "--show-toplevel"]).trim();
  const commit = (rev) => {
    try {
      return git(root, ["rev-parse", "--verify", "-q", `${rev}^{commit}`]).trim();
    } catch {
      throw new Error(`there is no commit «${rev}» here (git fetch first?)`);
    }
  };
  const head = commit(o.head);
  const base = commit(o.base);
  const named = { name: o.base, sha: base };
  if (o.here && head !== commit("HEAD")) throw new Error("--here checks HEAD: leave --head out");
  // the commands: the base's. What the base does not have yet (a new app, a check this change adds) is read from the head
  const readBase = (p) => fileAt(root, base, p);
  const readHead = (p) => fileAt(root, head, p);
  const conf = settings({ configText: o.config ? readFileSync(o.config, "utf8") : readBase("brain/checks.json"), read: readBase, from: o.config ?? undefined });
  const notes = [];
  if (!o.config && readBase("brain/checks.json") === null) {
    const now = settings({ configText: readHead("brain/checks.json"), read: readHead, from: "the change's own brain/checks.json" });
    const added = Object.keys(now.checks).filter((n) => !conf.checks[n]);
    if (added.length) notes.push(`${added.join(", ")}: not on ${o.base} yet, so the change's own command runs`);
    if (!Object.keys(conf.checks).length) Object.assign(conf, { folder: now.folder, from: now.from });
    for (const n of added) conf.checks[n] = now.checks[n];
    conf.setup ??= now.setup;
  }
  const minutes = o.minutes ?? conf.minutes ?? 30;
  const voice = conf.checks.voice ? null : voiceOf(readBase("brain/voice.md"));
  const all = [...Object.keys(conf.checks), ...OURS, ...(voice ? ["voice"] : [])];
  const unknown = o.checks.filter((n) => !all.includes(n));
  if (unknown.length) throw new Error(`there is no check «${unknown.join(", ")}» here: ${all.join(", ")} (${conf.from})`);
  const names = o.checks.length ? all.filter((n) => o.checks.includes(n)) : all;
  print(`The checks at ${head.slice(0, 7)}, against ${o.base} (${base.slice(0, 7)}). The commands: ${conf.from}.`);
  if (o.list) {
    if (conf.setup) print(`setup: ${conf.setup}`);
    for (const n of all) print(`office/${n}: ${conf.checks[n] ?? "this skill's own scan"}`);
    return { code: 0, result: null };
  }
  const product = names.filter((n) => conf.checks[n]);
  if (!Object.keys(conf.checks).length) notes.push("no check of the product's own was found: write brain/checks.json (checks.md, section 2)");
  const scratch = mkdtempSync(join(tmpdir(), "office-checks-"));
  try {
    const results = new Map();
    let dirty = o.here && git(root, ["status", "--porcelain"]).trim() !== "";
    if (dirty) notes.push("this folder has changes that are not committed: nothing here may be posted on its commit");
    if (product.length) {
      const dir = o.here ? root : freshCopy(root, head, named, scratch, "head");
      for (const [n, r] of await productChecks(dir, product, conf, { minutes, setup: !o.here, print })) results.set(n, r);
      const left = git(dir, ["status", "--porcelain"]).trim();
      if (left && !dirty) {
        notes.push(`the checks changed ${left.split("\n").length} file(s): ${few(left.split("\n").map((l) => l.slice(3)))}`);
        if (o.here) dirty = true;
      }
      const red = product.filter((n) => results.get(n).state === "failed");
      if (o.baseline && red.length) {
        print(`\n━━━ the same on ${o.base}: ${red.join(", ")} ━━━`);
        const there = await productChecks(freshCopy(root, base, named, scratch, "base"), red, conf, { minutes, setup: true, print });
        for (const n of red) {
          const r = results.get(n);
          const b = there.get(n);
          const c = compare(r.failing, b.failing);
          r.onBase = { state: b.state, sameByName: c.base, onlyHere: c.ours };
          if (b.state === "passed") r.words = `passes on ${o.base}; here ${r.words}`;
          else if (b.state === "blocked") r.words = `${r.words} (not shown on ${o.base}: ${b.words})`;
          else if (c.shown) r.words = `not ours: ${c.base.length} failing, each also on ${o.base}: ${few(c.base)}`;
          else r.words = c.ours.length ? `${c.ours.length} fail only here: ${few(c.ours)}` : `${r.words} (it fails on ${o.base} too, but no name could be read: compare by hand)`;
        }
      }
    }
    if (names.includes("secret-scan") || names.includes("text-scan")) {
      // the scan reads HEAD: for another commit, a copy that stands at it
      const at = head === commit("HEAD") ? root : product.length ? join(scratch, "head") : freshCopy(root, head, named, scratch, "head");
      if (names.includes("secret-scan")) {
        const r = scanDiff(base, { cwd: at });
        results.set("secret-scan", r.found.length ? { state: "failed", words: whereFound(r.found) } : { state: "passed", words: `nothing found in ${r.lines} added lines` });
      }
      if (names.includes("text-scan")) {
        const found = scanText(git(root, ["log", "--format=%B", `${base}..${head}`]), "the commits' messages");
        for (const f of o.words) found.push(...scanText(readFileSync(f, "utf8"), posix.basename(f.replace(/\\/g, "/"))));
        const read = `the commits' messages${o.words.length ? ` and ${o.words.length} file(s) of words` : " alone: give the pull request's title and text with --words"}`;
        results.set("text-scan", found.length ? { state: "failed", words: whereFound(found) } : { state: "passed", words: `nothing found in ${read}` });
      }
    }
    if (voice && names.includes("voice")) {
      const r = voiceDiff(voice, base, { cwd: root, head });
      for (const f of r.found) print(`voice: ${sayFound(f)}`);
      results.set("voice", r.found.length ? { state: "failed", words: `${r.found.length} found: ${few(r.found.map(sayFound))}` } : { state: "passed", words: `nothing found in ${r.lines} added lines, with ${voice.words.length} words of the list` });
    }
    const changes = touched(root, base, head, conf);
    print(`\n━━━ the checks at ${head.slice(0, 7)} ━━━`);
    const checks = names.map((n) => {
      const r = results.get(n);
      const description = clean(r.words, { error: true }).text.replace(/\s+/g, " ").slice(0, 140);
      print(`office/${n}: ${r.state} ${description}`);
      return { context: `office/${n}`, state: r.state, description, ...(r.onBase ? { onBase: r.onBase } : {}) };
    });
    if (changes.definitions.length) notes.push(`the change touches what defines the checks, so a person decides: ${changes.definitions.join(", ")} (unless the checker shows that it only adds: reviewers.md, section 3)`);
    if (changes.adds.length) notes.push(`the change adds a check and loosens none, so it needs no person for that: ${changes.adds.join(", ")}`);
    if (changes.tests.length) notes.push(`the change changes or deletes tests that were there; the checker reads each: ${changes.tests.join(", ")}`);
    for (const n of notes) print(`note: ${n}`);
    const result = { head, base, dirty, checks, touches: changes, notes };
    if (o.out) writeFileSync(o.out, `${JSON.stringify(result, null, 2)}\n`);
    return { code: checks.every((c) => c.state === "passed") ? 0 : 1, result };
  } finally {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (r) => (process.exitCode = r.code),
    (e) => {
      console.error(`checks: they could not run — ${clean(e.message).text}`);
      process.exitCode = 2;
    },
  );
}
