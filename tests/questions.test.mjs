// questions.md: its worked order keeps the form the same file gives, so a session that copies the example copies no hole.
// Reads only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain");
const read = (f) => readFileSync(join(SKILL, f), "utf8").replace(/\r\n/g, "\n");
const T = read("questions.md");
const blocks = (t) => [...t.matchAll(/^ *```[a-z]*\n([\s\S]*?)\n *```$/gm)].map((m) => m[1]);
const example = T.slice(T.indexOf("\n## 12."));
const form = blocks(T).find((b) => b.startsWith("<the person's words, as they said them>"));
const [round1, round2, , order] = blocks(example);
const heads = (t) => [...t.matchAll(/^## .+$/gm)].map((m) => m[0]);
const parts = (t) => [...t.matchAll(/^\*\*\d\. [^*]+\*\*/gm)].map((m) => m[0]);
const asked = (t) => [...t.matchAll(/^Q(\d+) · /gm)].map((m) => Number(m[1]));

test("the worked order has the form's nine parts and its sections, in order, and the person's words first and unchanged", () => {
  assert.equal(parts(form).length, 9);
  assert.deepEqual(parts(order), parts(form));
  const left = ["## Still open", "## Pieces"]; // only after «just write it», and only for a split order
  assert.deepEqual(heads(order), heads(form).filter((h) => !left.includes(h)));
  const said = /^> (Members keep calling.*)$/m.exec(example)[1];
  assert.equal(order.split("\n")[0], said);
});

test("every question of the rounds is in the worked order, with a recommendation, a full answer and what it was held against", () => {
  const numbers = [...asked(round1), ...asked(round2)];
  assert.ok(numbers.length >= 5);
  assert.deepEqual(asked(order), numbers);
  const record = order.slice(order.indexOf("## Questions and answers"), order.indexOf("## Argued"));
  for (const q of record.split(/^(?=Q\d+ · )/m).slice(1)) {
    const name = q.slice(0, 40);
    assert.match(q, /1\) .+ {2}2\) /, name);
    const answer = /^-> recommended: \d+ · answer: (.+)$/m.exec(q)?.[1];
    assert.ok(answer && answer.length > 20 && !/^\d+\b/.test(answer), `${name}: «${answer}» is no full answer`);
    assert.match(q, /^-> (checked|clash): \S+/m, name);
  }
  for (const round of [round1, round2]) assert.equal((round.match(/^-> recommended: \d+, because /gm) ?? []).length, asked(round).length);
});

test("every point argued in the rounds ends in the worked order with who convinced whom", () => {
  const points = [...round1.matchAll(/^P(\d+) · /gm)].map((m) => m[1]);
  assert.ok(points.length >= 1 && points.length <= 3);
  for (const p of points) assert.match(order, new RegExp(`^P${p} · .+ · the (person|chat) convinced the (person|chat) · `, "m"));
  assert.match(order, /^Convinced: .+/m);
});

test("no line of the worked order is read by mistake: below its first «##» nothing begins as a line the office reads", () => {
  const below = order.slice(order.indexOf("\n## "));
  assert.doesNotMatch(below, /^(Deadline|Start|Minutes|Per day|Repeat|From|Until|Follow-up|Mends|Changes):/m);
});

test("the kinds, labels and markers it names are in the table of fixed words", () => {
  const g = read("github.md");
  for (const [, k] of T.matchAll(/`kind:([a-z]+)`/g)) assert.ok(g.includes(`\`kind:${k}\``), k);
  for (const [, k] of order.matchAll(/^Kind: (\w+)$/gm)) assert.ok(g.includes(`\`kind:${k}\``), k);
  const table = /^\| Comment markers.*$/m.exec(g)[0];
  for (const [, m] of T.matchAll(/<!-- (office:[a-z]+) /g)) assert.ok(table.includes(m), m);
});

test("every «questions.md, n» a part points at is a section of it, and each «section n» inside it too", () => {
  const have = [...T.matchAll(/^## (\d+)\. /gm)].map((m) => m[1]);
  for (const f of readdirSync(SKILL).filter((x) => x.endsWith(".md")))
    for (const m of read(f).matchAll(/questions\.md`?, (?:sections? )?(\d+)/g)) assert.ok(have.includes(m[1]), `${f}: questions.md ${m[1]}`);
  for (const m of T.matchAll(/\(?\bsections? (\d+)/g)) assert.ok(have.includes(m[1]), `section ${m[1]}`);
});
