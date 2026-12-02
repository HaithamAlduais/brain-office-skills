// The skill's own text: what it points at is there, the versions it names are the bundle's, and what it tells a session
// to write parses. Reads only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = join(ROOT, "skills", "brain");
const read = (f) => readFileSync(join(SKILL, f), "utf8").replace(/\r\n/g, "\n");
const PARTS = readdirSync(SKILL).filter((f) => f.endsWith(".md"));
const VERSION = read("brain-ui/VERSION").trim();

test("every part the spine's table names is beside it, and every part beside it is in the table", () => {
  const table = [...read("SKILL.md").matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]);
  for (const f of table) assert.ok(existsSync(join(SKILL, f)), f);
  for (const f of PARTS.filter((x) => x !== "SKILL.md")) assert.ok(table.includes(f), `${f} is in no row of the spine's table`);
});

test("every «file, section» a part points at has that section", () => {
  const heads = Object.fromEntries(PARTS.map((f) => [f, [...read(f).matchAll(/^#{2,4} (\d+[a-z]?(?:\.\d+)?)\b/gm)].map((m) => m[1])]));
  for (const f of PARTS)
    for (const m of read(f).matchAll(/`?(SKILL|setup-brain|github|pages|roles|office-background|release|lessons)\.md`?(?:, |'s )(?:section |sections )?(\d+[a-z]?(?:\.\d+)?)\b/g))
      assert.ok(heads[`${m[1]}.md`].includes(m[2]), `${f} points at ${m[1]}.md ${m[2]}, which has no such section (it has ${heads[`${m[1]}.md`].join(" ")})`);
});

test("every version of the bundle the skill and the README tell a session to see is the one that ships", () => {
  for (const [f, t] of [...PARTS.map((x) => [x, read(x)]), ["README.md", readFileSync(join(ROOT, "README.md"), "utf8")]])
    for (const m of t.matchAll(/(?:must print|the files; |brain-ui\/ \(|page bundle, version )(\d+\.\d+\.\d+)/g)) assert.equal(m[1], VERSION, `${f}: «${m[0]}»`);
});

test("every block of JSON and of JavaScript the skill gives parses", () => {
  const dir = mkdtempSync(join(tmpdir(), "skill-blocks-"));
  try {
    let n = 0;
    for (const f of PARTS)
      for (const m of read(f).matchAll(/^( *)```(json|js)\n([\s\S]*?)\n\1```$/gm)) {
        const text = m[3].split("\n").map((l) => l.slice(m[1].length)).join("\n");
        // a piece of a person's own file (a line of package.json or of next.config) is no whole file
        if (/^"|^\.\.\./.test(text.trim())) continue;
        n += 1;
        if (m[2] === "json") assert.doesNotThrow(() => JSON.parse(text), `${f}: ${text.slice(0, 80)}`);
        else {
          const at = join(dir, `b${n}.mjs`);
          writeFileSync(at, text);
          execFileSync(process.execPath, ["--check", at], { stdio: "pipe" });
        }
      }
    assert.ok(n >= 5, `${n} blocks read`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the spine is under the size an app cuts a skill at after a compaction, and the Brain's instructions under the one Codex reads", () => {
  assert.ok(Buffer.byteLength(read("SKILL.md")) < 20000, `SKILL.md is ${Buffer.byteLength(read("SKILL.md"))} bytes`);
  const agents = /^```markdown\n# <Product>, with its Brain\n[\s\S]*?^```$/m.exec(read("setup-brain.md"));
  assert.ok(agents && Buffer.byteLength(agents[0]) < 16000, `brain/AGENTS.md is ${agents && Buffer.byteLength(agents[0])} bytes`);
});

test("one rule for when a sketch lands, in the spine, in the commands, in the Brain's instructions and in the Hermes office", () => {
  assert.match(read("SKILL.md"), /merge the sketch's pull request at once, before the person accepts/);
  assert.match(read("github.md"), /it lands on test at once, before the person accepts/);
  assert.match(read("setup-brain.md"), /merged at once, before the accept/);
  assert.match(read("hermes/README.md"), /`office\/verdict` «sketch: no build» posted on its head; merged on that head; `office:sketch`/);
  for (const f of PARTS) assert.ok(!/[Mm]erge it after the person's accept|merge the sketch's pull request, label/.test(read(f)), f);
});

test("a proposed order and a change after the accept each have a road, and every marker the parts write is in the table of fixed words", () => {
  const g = read("github.md");
  for (const s of ["«take #<n>»", "labels/proposed", "`<!-- office:change handed -->`", "a follow-up order, `accepted` at once", "**A «yes» for a head older than the change merges nothing.**"]) assert.ok(g.includes(s), s);
  const table = /^\| Comment markers.*$/m.exec(g)[0];
  for (const f of PARTS)
    for (const m of read(f).matchAll(/<!-- (office:[a-z-]+(?: handed)?)/g)) if (m[1] !== "office:status") assert.ok(table.includes(`<!-- ${m[1]}`), `${f} writes ${m[1]}, which the table of fixed words lacks`);
});
