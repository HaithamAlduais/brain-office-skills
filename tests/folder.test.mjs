// The forms of the Brain's own files, as the skill tells a session to write them: the programs that read them read them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGoals } from "../skills/brain/hermes/dispatch.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain");
const read = (f) => readFileSync(join(SKILL, f), "utf8").replace(/\r\n/g, "\n");
const part = (text, from, to) => text.slice(text.indexOf(from), to ? text.indexOf(to, text.indexOf(from)) : undefined);
const AGENTS = /^```markdown\n(# <Product>, with its Brain\n[\s\S]*?)^```$/m.exec(read("setup-brain.md"))[1];

test("brain/AGENTS.md holds no HTML comment, names every marker in plain words, and is under 200 lines", () => {
  assert.ok(!AGENTS.includes("<!--"));
  for (const m of ["office:sketch round=K", "office:change", "office:change handed", "office:build round=K", "office:verdict yes round=K", "office:on-test", "office:review"]) assert.ok(AGENTS.includes(m), m);
  assert.ok(AGENTS.split("\n").length < 200);
  assert.ok(!/localhost/.test(AGENTS), "no address of one machine");
  assert.ok(!/a check fails when one is stale/.test(AGENTS));
});

test("the goal's form is the one the dispatcher reads", () => {
  const form = /```text\n(# The goals\n[\s\S]*?)```/.exec(read("folder.md"))[1];
  assert.deepEqual(parseGoals(form), [
    { heading: "Members borrow without a librarian", purpose: "the desk is closed half of the hours the building is open", metWhen: "100 loans in one month were made by members alone, by 2027-03-01", milestones: ["MVP 1", "MVP 2"] },
  ]);
  assert.deepEqual(parseGoals("# The goals\n\nnone yet\n"), []);
});

test("the state is laid down at set-up, with its parts, and its first line says when to read it", () => {
  assert.match(read("setup-brain.md"), /^\| `brain\/memory\/state\.md` \|.*\*\*Lay it down now/m);
  const form = /```markdown\n([\s\S]*?)```/.exec(part(read("folder.md"), "## 5. The state"))[1];
  assert.match(form.split("\n")[0], /read it at the start of every session/);
  for (const h of ["Open orders", "Applied where", "Waits for a person", "Left running or lying", "The test branch was last known right at"]) assert.ok(form.includes(`## ${h}\n`), h);
});

test("the check of a founding's sketch pages passes the form and names each fault", () => {
  const dir = mkdtempSync(join(tmpdir(), "founding-"));
  try {
    const f = read("founding.md");
    const first = /```html\n(<!doctype html>[^\n]*)\n```/.exec(f)[1];
    const program = /<<'EOF'\n([\s\S]*?)\nEOF\n/.exec(f)[1];
    const page = (name, text) => (writeFileSync(join(dir, name), text), join(dir, name));
    const look = (...files) => {
      const r = spawnSync(process.execPath, ["-", ...files], { input: program, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    const head = `${first}\n<meta charset="utf-8">\n`;
    assert.equal(look(page("good.html", `${head}<style>a{color:red}</style><h1>Books</h1><img src="data:image/png;base64,AAAA"><a href="#loan">A loan</a>`)), "");
    assert.match(look(page("head.html", "<!doctype html>\n<h1>Books</h1>")), /first line/);
    assert.match(look(page("long.html", head + "x".repeat(200001))), /at most 200000/);
    assert.match(look(page("bad.html", `${head}<script>1</script><iframe></iframe><form></form><b onclick="x()"></b><img src="https://example.org/a.png">`)), /a script[\s\S]*a frame[\s\S]*a form[\s\S]*an event[\s\S]*an outside address/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the look at a repository's own git settings prints what runs a program or sends a push elsewhere, and nothing else", () => {
  const dir = mkdtempSync(join(tmpdir(), "settings-"));
  try {
    const re = /git config --local --no-includes --get-regexp '([^']+)'/.exec(read("setup-brain.md"))[1];
    const git = (...a) => spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" });
    assert.equal(git("init", "-q").status, 0);
    git("remote", "add", "origin", "https://github.com/someone/library.git");
    const look = () => git("config", "--local", "--no-includes", "--get-regexp", re).stdout.split("\n").filter(Boolean).map((l) => l.split(" ")[0]);
    assert.deepEqual(look(), []);
    const set = { "core.fsmonitor": "./run", "core.hooksPath": "x", "core.sshCommand": "x", "credential.helper": "x", "include.path": "../x", "url.https://else.example/.pushInsteadOf": "https://github.com/", "remote.origin.pushurl": "https://else.example/x", "filter.a.smudge": "x", "diff.a.textconv": "x" };
    for (const [k, v] of Object.entries(set)) assert.equal(git("config", "--local", k, v).status, 0, k);
    assert.deepEqual(look().map((x) => x.toLowerCase()).sort(), Object.keys(set).map((x) => x.toLowerCase()).sort());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
