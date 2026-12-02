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
