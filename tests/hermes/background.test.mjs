// The texts of office-background.md that people copy into a project follow the skill's one rule: a sketch lands on the
// test branch BEFORE the person accepts it, so the link they are sent opens. Reads only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const TEXT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "brain", "office-background.md"), "utf8").replace(/\r/g, "");
/** A text to copy, by the words its block begins with. */
const block = (first) => { const m = [...TEXT.matchAll(/^ *```[a-z]*\n([\s\S]*?)\n *```$/gm)].find((x) => x[1].includes(first)); assert.ok(m, first); return m[1]; };
const at = (text, words) => { const i = text.indexOf(words); assert.ok(i >= 0, words); return i; };

describe("the texts a person copies", () => {
  it("the command: the sketch is merged, then shown, then accepted; the accept merges nothing of it", () => {
    const c = block("Run the office on issue #$ARGUMENTS of this repository");
    const steps = [...c.matchAll(/^(\d)\. ([A-Z][^.,]*)/gm)].map((m) => [Number(m[1]), m[2]]);
    assert.deepEqual(steps.map(([i]) => i), [1, 2, 3, 4, 5, 6, 7, 8]);
    const step = (n) => c.slice(at(c, `\n${n}. `), n < 8 ? at(c, `\n${n + 1}. `) : undefined);
    assert.match(step(3), /^\n3\. THE SKETCH LANDS ON <test>, BEFORE ANYONE ACCEPTS IT/);
    assert.ok(at(step(3), "gh pr merge") < at(step(3), "<!-- office:sketch round=<N> -->"), "its link is sent when it opens");
    assert.match(step(4), /^\n4\. ACCEPT\./);
    assert.doesNotMatch(step(4), /gh pr (merge|ready)/);
    for (const n of [1, 2]) assert.doesNotMatch(step(n), /gh pr|office:sketch/);
  });
  it("the table of one order: it lands in the row before the accept", () => {
    const row = (n) => TEXT.split("\n").find((l) => l.startsWith(`| ${n}. `));
    assert.match(row(3), /goes on the test branch, before the accept/);
    assert.doesNotMatch(row(4), /goes on the test branch/);
  });
  it("the routine writes no word that gives a link which does not open, and merges nothing", () => {
    const p = block("You are the background worker of <owner/repo>");
    assert.match(p, /You never write office:sketch/);
    assert.doesNotMatch(p, /<!-- office:sketch/);
    assert.match(p, /Never merge\./);
    assert.match(p, /Leave out:[^<]*kind:found/, "a founding is no sketch");
  });
});
