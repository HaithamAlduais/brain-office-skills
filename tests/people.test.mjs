// business.md, watch.md and bake-off.md: what they point at is there, the fixed words they write are the table's, and the
// two that only look are never told to write more than a proposed order. Reads only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = join(ROOT, "skills", "brain");
const read = (f) => readFileSync(join(SKILL, f), "utf8").replaceAll("\r\n", "\n");
const MINE = ["business.md", "watch.md", "bake-off.md"];
const table = read("github.md").split("\n### 3.4 ")[1].split("\n### 3.5 ")[0];

test("every «file, section» they point at is there, and every program they run", () => {
  let n = 0;
  for (const f of MINE) {
    const t = read(f);
    for (const [, part, at] of t.matchAll(/`([A-Za-z-]+\.md)`, (?:sections? )?([A-Z]?[0-9]+(?:\.[0-9]+)?)\b/g)) {
      n += 1;
      const lines = read(part).split("\n");
      const headed = lines.some((l) => [`## ${at}. `, `### ${at} `, `**${at}. `].some((h) => l.startsWith(h)));
      // «checks.md, 5.2» is step 2 of section 5, where a file numbers its steps and not its headings
      const [top, step] = at.split(".");
      const from = lines.findIndex((l) => l.startsWith(`## ${top}. `));
      const rest = lines.slice(from + 1);
      const end = rest.findIndex((l) => l.startsWith("## "));
      const stepped = from >= 0 && step && rest.slice(0, end < 0 ? undefined : end).some((l) => l.startsWith(`${step}. `));
      assert.ok(headed || stepped, `${f}: ${part}, ${at}`);
    }
    for (const [, p] of t.matchAll(/<S>\/([a-z/-]+\.mjs)/g)) assert.ok(existsSync(join(SKILL, p)), `${f}: ${p}`);
  }
  assert.ok(n >= 15, `${n} pointers read`);
});

test("the labels, kinds and first lines they write are in the table of fixed words", () => {
  for (const [k] of MINE.map(read).join("\n").matchAll(/kind:[a-z]+/g)) assert.ok(table.includes(`\`${k}\``), k);
  assert.ok(table.includes(/^ *(Watcher finding\. The words below .+)$/m.exec(read("watch.md"))[1]));
  const improver = /`Found while working #<[^>]+>, by the improver(\. The words below [^`]+)`/.exec(read("watch.md"))[1];
  assert.ok(table.includes(`by the <role>${improver}`));
});

test("the watcher and the improver write a proposed order and nothing more", () => {
  const t = read("watch.md");
  const writes = t.split("\n").filter((l) => /^ *gh api (?!--paginate)/.test(l));
  assert.equal(writes.length, 1);
  assert.ok(writes[0].includes("repos/<R>/issues -F title=@title.txt -F body=@body.md -f 'labels[]=office' -f 'labels[]=proposed'"));
  assert.doesNotMatch(t, /gh (?:pr|issue) |git push|-X (?:POST|PUT|PATCH|DELETE)/);
  assert.match(t, /^tools: WebFetch$/m);
});

test("their two role texts name no model, no maker and no app, as the office's own do not", () => {
  const words = readFileSync(join(ROOT, "tests", "hermes", "model-words.txt"), "utf8").split(/\r?\n/).filter((w) => w && !w.startsWith("#"));
  const roles = [...read("watch.md").matchAll(/^ *````text\n([\s\S]*?)\n *````$/gm)].map((m) => ` ${m[1].toLowerCase().replace(/[^a-z0-9_.<>]+/g, " ")} `);
  assert.equal(roles.length, 2);
  for (const r of roles) for (const w of words) assert.ok(!r.includes(` ${w.toLowerCase()} `), w);
});
