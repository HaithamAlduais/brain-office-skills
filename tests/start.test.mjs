// The session-start page, on scratch folders: what it prints, that it only reads, and where it finds the clerk.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { findClerk, LINKED_OUT, newestMissions } from "../skills/brain/hooks/start.mjs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain");
const START = join(SKILL, "hooks", "start.mjs");
const NO_BRAIN = 'This project has no Brain yet: say "connect the Brain".';
// A static guard over the source, beside the run-time watch (network, programs) and the listing (files): the
// node:fs calls that write, delete, make or change a file or folder (each with its Sync form, and the promises' rm),
// writeSync on a descriptor, fetch, child_process, and a dynamic import (which could load node:http or node:net).
// It reads the text only: a call named another way would pass it, and the two run-time checks are what catch that.
const WRITES = /\b(writeFile|appendFile|writeSync|mkdir|mkdtemp|rm|rmdir|unlink|rename|copyFile|cp|symlink|link|truncate|chmod|chown|utimes|lutimes|createWriteStream|open)(Sync)?\(|\bfetch\(|child_process|\bimport\s*\(/;

function scratch() {
  return mkdtempSync(join(tmpdir(), "brain-start-"));
}

function put(root, rel, text) {
  const p = join(root, ...rel.split("/"));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
}

// A repository with a remote «origin», and optionally a Brain.
function repo(root, { brain = true, agents = "# A product, with its Brain\n\nThe first lines.\n" } = {}) {
  put(root, ".git/config", '[core]\n\tbare = false\n[remote "origin"]\n\turl = https://github.com/example-owner/example-repo.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n');
  put(root, ".git/HEAD", "ref: refs/heads/main\n");
  if (brain) {
    put(root, "brain/AGENTS.md", agents);
    put(root, "brain/goals.md", "## A goal\n");
    put(root, "brain/missions/7.md", "a report\n");
  }
  return root;
}

// Every file under a folder, with its size and time, to show that nothing was written.
function listing(root) {
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else out.push(`${relative(root, p)} ${s.size} ${s.mtimeMs}`);
    }
  };
  walk(root);
  return out.sort().join("\n");
}

// Runs the program with a preload that records any network use or any other program started.
function run(dir, home, script = START) {
  const log = join(home, "calls.log");
  const preload = join(home, "watch.mjs");
  writeFileSync(
    preload,
    [
      'import { appendFileSync } from "node:fs";',
      'import { createRequire, syncBuiltinESMExports } from "node:module";',
      "const require = createRequire(import.meta.url);",
      `const LOG = ${JSON.stringify(log)};`,
      "const note = (what) => { try { appendFileSync(LOG, what + '\\n'); } catch {} };",
      "const wrap = (mod, names, tag) => { for (const n of names) { const f = mod[n]; if (typeof f !== 'function') continue; mod[n] = function (...a) { note(tag + '.' + n); return f.apply(this, a); }; } };",
      "const net = require('node:net');",
      "const sc = net.Socket.prototype.connect; net.Socket.prototype.connect = function (...a) { note('net.connect'); return sc.apply(this, a); };",
      "wrap(net, ['connect', 'createConnection'], 'net');",
      "wrap(require('node:dns'), ['lookup', 'resolve', 'resolve4', 'resolve6'], 'dns');",
      "wrap(require('node:http'), ['request', 'get'], 'http');",
      "wrap(require('node:https'), ['request', 'get'], 'https');",
      "wrap(require('node:child_process'), ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'], 'child_process');",
      "if (typeof globalThis.fetch === 'function') { const f = globalThis.fetch; globalThis.fetch = (...a) => { note('fetch'); return f(...a); }; }",
      "syncBuiltinESMExports();",
      "",
    ].join("\n"),
  );
  const r = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, script, "--dir", dir], {
    encoding: "utf8",
    timeout: 10000,
    env: { ...process.env, PATH: "", HOME: home, USERPROFILE: home },
  });
  const calls = existsSync(log) ? readFileSync(log, "utf8") : "";
  return { out: r.stdout, err: r.stderr, status: r.status, calls };
}

test("no Brain: one line and nothing else", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"), { brain: false });
    const r = run(root, home);
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, NO_BRAIN + "\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a Brain: the read-first list, the clerk line, then brain/AGENTS.md", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    const r = run(root, home);
    assert.equal(r.status, 0, r.err);
    const out = r.out;
    assert.ok(out.startsWith("This project has a Brain. Before anything else, read these now, fresh, not from memory:\n"), out);
    for (const f of ["brain/AGENTS.md", "brain/goals.md", "brain/rules.md", "brain/structure.md", "brain/decisions/0000-owner-decisions.md"]) {
      assert.ok(out.includes(`- ${f}`), `lists ${f}`);
    }
    assert.ok(out.includes("- brain/rules.md (not there yet)"), "says which files are missing");
    assert.ok(!out.includes("- brain/goals.md (not there yet)"));
    assert.ok(out.includes("brain/missions/7.md"));
    assert.ok(out.includes("- brain/memory/state.md (not there yet): an open order's labels"), "no state was written yet: it says where to look instead");
    assert.ok(out.includes("the pinned issue «Meetings»"));
    assert.ok(!out.includes("What is remembered"), "no memory yet");
    assert.ok(out.includes("read the skill `brain` again too"), "a session in the middle of an order reads the spine again");
    assert.ok(out.includes("`git ls-files '*.md'`"));
    assert.ok(out.includes("Read the rest fresh as the task needs it."));
    const clerk = /Then run once: `node "([^"]+)" now example-owner\/example-repo`\./.exec(out);
    assert.ok(clerk, "the clerk line names the repository from origin");
    assert.ok(/clerk\.mjs$/.test(clerk[1]) && existsSync(clerk[1]), "the clerk's path is absolute and real");
    assert.ok(out.indexOf("Then run once") < out.indexOf("# A product, with its Brain"), "AGENTS.md comes last");
    assert.ok(out.includes("The first lines."));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the memory is shown by its first lines, the newest twelve, and never the state among them", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    put(root, "brain/memory/state.md", "Where the open work stands\n");
    for (let i = 1; i <= 14; i++) {
      put(root, `brain/memory/fact-${i}.md`, i === 14 ? `---\n\n# ${"a long first line ".repeat(20)}\n` : `\n# When you touch loans, ${i}\n\nNOT SHOWN\n`);
      utimesSync(join(root, "brain", "memory", `fact-${i}.md`), 1000 + i, 1000 + i);
    }
    const r = run(root, home);
    assert.equal(r.status, 0, r.err);
    const lines = r.out.split("\n").filter((l) => /^- fact-/.test(l));
    assert.equal(lines.length, 12);
    assert.match(lines[0], /^- fact-14\.md: a long first line .*…$/);
    assert.ok(lines[0].length < 130);
    assert.equal(lines[1], "- fact-13.md: When you touch loans, 13");
    assert.ok(r.out.includes("- and 2 older in brain/memory/"));
    assert.ok(!r.out.includes("NOT SHOWN") && !r.out.includes("- state.md"));
    assert.ok(r.out.includes("- brain/memory/state.md: where the open work stands"));
    assert.ok(r.out.length <= 9000);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the page is at most 9,000 characters, cut with a word to read the file whole", () => {
  const home = scratch();
  try {
    const long = "# A product, with its Brain\n" + Array.from({ length: 2000 }, (_, i) => `Line ${i}: plain words, ééé.`).join("\n") + "\nTHE LAST LINE\n";
    const root = repo(join(home, "p"), { agents: long });
    const r = run(root, home);
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.length <= 9000, `printed ${r.out.length} characters`);
    assert.ok(r.out.length > 8000, "as much as fits");
    assert.ok(r.out.includes("(cut here: read brain/AGENTS.md whole)"));
    assert.ok(!r.out.includes("THE LAST LINE"));
    assert.ok(r.out.startsWith("This project has a Brain."));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("no network, no other program, nothing written", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    const before = listing(root);
    const r = run(root, home);
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.startsWith("This project has a Brain."));
    assert.equal(r.calls, "", "no network call and no program started");
    assert.equal(listing(root), before, "no file written or changed in the project");
    const src = readFileSync(START, "utf8");
    const imports = [...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]).sort();
    assert.deepEqual(imports, ["node:fs", "node:os", "node:path", "node:url"], "imports only file and path modules");
    assert.ok(!WRITES.test(src), "no write and no process in the source");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the watch itself sees a network call and a program started", () => {
  const home = scratch();
  try {
    const bad = join(home, "bad.mjs");
    writeFileSync(
      bad,
      'import { lookup } from "node:dns";\nimport { spawnSync } from "node:child_process";\nlookup("localhost", () => {});\nspawnSync(process.execPath, ["-e", "0"]);\n',
    );
    const r = run(home, home, bad);
    assert.match(r.calls, /dns\.lookup/);
    assert.match(r.calls, /child_process\.spawnSync/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a folder below the root finds the root", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    const deep = join(root, "src", "a", "b");
    mkdirSync(deep, { recursive: true });
    const r = run(deep, home);
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.startsWith("This project has a Brain."));
    assert.ok(r.out.includes("now example-owner/example-repo"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a worktree's .git file leads to the shared config's origin", () => {
  const home = scratch();
  try {
    const main = repo(join(home, "main"), { brain: false });
    put(main, ".git/worktrees/wt/commondir", "../..\n");
    const wt = join(home, "wt");
    put(wt, ".git", `gitdir: ${join(main, ".git", "worktrees", "wt")}\n`);
    put(wt, "brain/AGENTS.md", "# The worktree's Brain\n");
    const r = run(join(wt), home);
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.includes("now example-owner/example-repo"), r.out);
    assert.ok(r.out.includes("# The worktree's Brain"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the write guard sees the sync forms a source would use", () => {
  for (const call of ["writeFileSync(p, t)", "appendFileSync(p, t)", "mkdirSync(d)", "unlinkSync(p)", "renameSync(a, b)", "rmSync(d)", "writeFile(p, t)", "fetch(u)", 'import "node:child_process"', "writeSync(fd, b)", "mkdtempSync(p)", "chmodSync(p, 1)", "utimesSync(p, a, b)", "promises.rm(p)", 'import("node:http")', "await import ('node:net')"])
    assert.ok(WRITES.test(call), call);
  for (const read of ["readFileSync(p)", "readdirSync(d)", "statSync(p)", "realpathSync(p)", "existsSync(p)"]) assert.ok(!WRITES.test(read), read);
});

test("run through a linked plugin folder, the page is still printed", (t) => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    const plugin = join(home, "plugin");
    try {
      symlinkSync(SKILL, plugin, "junction");
    } catch (e) {
      return t.skip(`no folder link here: ${e.code}`);
    }
    const r = run(root, home, join(plugin, "hooks", "start.mjs"));
    assert.equal(r.status, 0, r.err);
    assert.ok(r.out.startsWith("This project has a Brain."), `printed: ${JSON.stringify(r.out.slice(0, 80))}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

for (const kind of ["dir", "file"]) {
  test(`brain${kind === "dir" ? "/" : "/AGENTS.md"} as a link that leads out of the project is never read`, (t) => {
    const home = scratch();
    try {
      const root = repo(join(home, "p"), { brain: false });
      const outside = join(home, "outside");
      put(outside, "AGENTS.md", "SECRET-OUTSIDE-TEXT\n");
      try {
        if (kind === "dir") symlinkSync(outside, join(root, "brain"), "junction");
        else {
          mkdirSync(join(root, "brain"), { recursive: true });
          symlinkSync(join(outside, "AGENTS.md"), join(root, "brain", "AGENTS.md"), "file");
        }
      } catch (e) {
        if (e.code === "EPERM") return t.skip("this machine refuses file links to this user");
        throw e;
      }
      const r = run(root, home);
      assert.equal(r.status, 0, r.err);
      assert.ok(!r.out.includes("SECRET-OUTSIDE-TEXT"), "what the link points at is not printed");
      assert.equal(r.out, `${LINKED_OUT}\n`);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
}

test("an origin that is not a plain owner/repo never reaches the clerk's command", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    put(root, ".git/config", '[remote "origin"]\n\turl = https://github.com/o/r;echo${IFS}pwned`id`$(x)|&.git\n');
    const r = run(root, home);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /now <owner\/repo>`/);
    assert.ok(!/pwned|`id`|\$\(x\)/.test(r.out), r.out.slice(0, 600));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("missions at the same time: the larger number first", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    rmSync(join(root, "brain", "missions"), { recursive: true });
    const when = new Date("2026-11-01T00:00:00Z");
    for (const n of [9, 10, 11, 12]) {
      put(root, `brain/missions/${n}.md`, "a report\n");
      utimesSync(join(root, "brain", "missions", `${n}.md`), when, when);
    }
    assert.deepEqual(newestMissions(root), ["brain/missions/12.md", "brain/missions/11.md", "brain/missions/10.md"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("copied into a product, it finds the skill's clerk where the skill is installed, for the project or for the person, else says there is none", () => {
  const home = scratch();
  try {
    const root = repo(join(home, "p"));
    const copy = join(root, "brain", "start.mjs");
    writeFileSync(copy, readFileSync(START));
    put(root, "brain/memory/state.md", "where it stands\n");
    let r = run(root, home, copy);
    assert.ok(r.out.includes("The skill `brain` is not installed here"), r.out.slice(0, 900));
    assert.ok(r.out.includes("- brain/memory/state.md: where the open work stands"));
    put(home, ".agents/skills/brain/clerk/clerk.mjs", "// the person's\n");
    r = run(root, home, copy);
    assert.ok(r.out.includes(`node "${join(home, ".agents", "skills", "brain", "clerk", "clerk.mjs")}" now example-owner/example-repo`), r.out.slice(0, 900));
    put(root, ".claude/skills/brain/clerk/clerk.mjs", "// the project's\n");
    assert.equal(findClerk(root, { here: join(root, "brain"), home }), join(root, ".claude", "skills", "brain", "clerk", "clerk.mjs"), "the project's own wins");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the Hermes plugin carries the same program, whole", () => {
  assert.equal(readFileSync(join(SKILL, "hermes", "start.mjs"), "utf8"), readFileSync(START, "utf8"));
});
