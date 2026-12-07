// An order's own folder, kept by the dispatcher as a master keeps it (github.md, 3.5 C to E; map.md): where the order
// stands, what the person accepted and the state of each check; an accept and a build held when the product moved under the
// sketch or the sketch changed; and the fresh eyes' gaps, which go back to the sketcher. On the stand of dispatch.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checksOf, checkState } from "../../skills/brain/brain-ui/brain.mjs";
import { checkStates, countChecks } from "../../skills/brain/hermes/dispatch.mjs";
import { PICS, REPO, git, markersOf, office, stageOf } from "./stand.mjs";

const WORDS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "brain", "clerk", "words.json"), "utf8"));
const MAP = { "brain/map.json": JSON.stringify({ screens: [{ id: "books", file: "src/books.js" }, { id: "loans", file: "src/loans.js" }] }), "src/books.js": "books\n", "src/loans.js": "loans\n" };
const CHECKS = "## Checks\nWho may do it: Given a reader, when they press «Renew», then the date moves.\nWhat must be refused: Given a late book, when they press it, then it is refused.\nWhat must stay: none\n";
const sketchMd = (more = "") => `# Renew a loan\nIssue: #7\nScreens touched: books\n${more}\n## After\n1. the button\n\n${CHECKS}`;
const pass = (o) => { const r = o.pass(); assert.equal(r.status, 0, r.said); return r.said; };
const at = (o, path, ref = "test") => JSON.parse(o.onOrigin(ref, `brain/orders/7/${path}`));
const sha = (o, ref = "test") => git(o.origin, "rev-parse", ref);
const last = (o) => o.issue(7).comments.at(-1).body;
/** A round of the sketch, drawn and read by the fresh eyes; the pass after it run. */
function round(o, n, files, gaps = "no gaps") {
  const s = o.task(`[office ${REPO}#7 sketch ${n}]`);
  o.commit(o.folderOf(s), files, `round ${n}`);
  o.complete(s.id, "drawn", { branch: s.branch, kind: "change", versions: 1, pictures: PICS(7).slice(0, 1), gaps: "no gaps" });
  pass(o);
  o.complete(o.task(`[office ${REPO}#7 eyes ${n}]`).id, "looked", { gaps });
  return pass(o);
}
const start = (files = MAP) => { const o = office(); o.pushOnOrigin("test", files); o.add(7, { title: "Renew a loan" }); pass(o); return o; };

describe("an order's folder says where it stands", () => {
  it("ready with the sketch, accepted by a record of its own, on test with the build and the state of each check; every folder has origin/<test>", () => {
    const o = start();
    try {
      const s = o.task(`[office ${REPO}#7 sketch 1]`);
      const base = sha(o);
      assert.match(s.body, new RegExp(`^The test branch in your folder: origin/test, at ${base}$`, "m"));
      assert.equal(git(o.folderOf(s), "rev-parse", "origin/test"), base);
      round(o, 1, { "brain/orders/7/sketch.md": sketchMd(), [PICS(7)[0]]: "png" });
      assert.deepEqual([at(o, "order.json"), at(o, "pulls.json")], [{ stage: "ready" }, [{ n: o.pulls()[0].number === undefined ? 0 : o.pulls().find((p) => p.headRef.startsWith("sketch/7-")).number, kind: "sketch" }]]);
      assert.match(o.onOrigin("test", "brain/orders/7/sketch.md"), new RegExp(`^# Renew a loan\\nBase: ${base}\\nIssue: #7$`, "m"), "its base, which the sketcher left out");
      const seen = sha(o);
      assert.match(last(o), new RegExp(`^The sketch's commit: ${seen}$`, "m"));
      assert.match(last(o), new RegExp(`/blob/${seen}/brain/orders/7/`), "its pictures by commit");
      o.stage(7, "accepted");
      pass(o);
      assert.deepEqual(at(o, "order.json"), { stage: "accepted", accepted: { v: 1, at: seen } });
      const record = o.pulls().find((p) => p.headRef === "record/7-accepted");
      assert.deepEqual([record.merged, git(o.origin, "diff", "--name-only", `${record.merge_commit_sha}^`, record.merge_commit_sha)], [true, "brain/orders/7/order.json"]);
      const b = o.task(`[office ${REPO}#7 build 1]`);
      assert.equal(git(o.folderOf(b), "rev-parse", "HEAD"), sha(o), "cut after the record: no two hands in one file");
      const head = o.commit(o.folderOf(b), { "src/books.js": "books, renewed\n" });
      o.complete(b.id, "built", { branch: b.branch, head, prTitle: "#7", prBody: "Built.\n- the date moves: tested · a reader renews\n- not testable here · the clock of the late book is the server's\n\nScreens touched: books" });
      pass(o);
      const pr = o.pulls().find((p) => p.headRef.startsWith("build/7-"));
      assert.equal(git(o.origin, "rev-parse", `${pr.head}^`), head, "the office's one commit on top of the builder's");
      assert.deepEqual(at(o, "order.json", pr.head), { stage: "on-test", accepted: { v: 1, at: seen }, checks: ["tested · a reader renews", "not testable here · the clock of the late book is the server's"] });
      assert.ok(at(o, "order.json", pr.head).checks.every(checkState), "as the pages read them");
      assert.deepEqual(at(o, "pulls.json", pr.head).at(-1), { n: pr.number, kind: "build" });
      const c = o.task(`[office ${REPO}#7 check 1]`);
      assert.match(c.body, /says `on-test` before the merge on purpose/);
      assert.equal(git(join(o.folderOf(c), "head"), "rev-parse", "origin/test"), sha(o));
      o.complete(c.id, "yes", { head: pr.head, checks: [{ context: "office/unit", state: "passed" }], verdict: "yes", findings: "Nothing found." });
      pass(o);
      assert.deepEqual([stageOf(o.issue(7)), at(o, "order.json").stage], [["on-test"], "on-test"]);
    } finally {
      o.close();
    }
  });

  it("the checks are counted as the pages count them, and a builder's lines are read as they stand", () => {
    for (const md of [sketchMd(), "## Checks\n**Who may do it:**\n- Given a, when b,\n  then c\n- Given d\n\n**What must be refused:** none\n**What must stay:**\n1. x\n2. y\n\n## Not drawn\n- z", "## Checks\n- one\n", ""]) assert.equal(countChecks(md), checksOf(md).length, md);
    assert.deepEqual(checkStates("tested · a\n* the list — not testable here · no clock\nuntested · x\nwe tested it"), ["tested · a", "not testable here · no clock"]);
  });
});

describe("an accept and a build are held", () => {
  it("the product moved under the sketch: the accept waits, the sketcher looks again; the same: it stands with no word of the person's, and the build begins", () => {
    const o = start();
    try {
      const md = sketchMd(`Base: ${sha(o)}\n`);
      round(o, 1, { "brain/orders/7/sketch.md": md, [PICS(7)[0]]: "png" });
      o.pushOnOrigin("test", { "src/books.js": "books, moved\n", "src/loans.js": "not a screen of it\n" });
      o.stage(7, "accepted");
      pass(o);
      assert.match(last(o), /^<!-- office:review -->\n#7: base changed, look again: src\/books\.js\.\n/);
      assert.deepEqual([stageOf(o.issue(7)), o.task(`[office ${REPO}#7 build 1]`), at(o, "order.json").stage], [["not-ready"], undefined, "ready"]);
      pass(o);
      const s = o.task(`[office ${REPO}#7 sketch 2]`);
      assert.match(s.body, /The product moved under this sketch, and nobody sent it back/);
      const now = git(o.folderOf(s), "rev-parse", "origin/test");
      round(o, 2, { "brain/orders/7/sketch.md": md.replace(/^Base: .*$/m, `Base: ${now}`) });
      assert.match(last(o), /^<!-- office:sketch round=2 -->[\s\S]*Your accept stands, and it is built\.$/);
      assert.deepEqual(stageOf(o.issue(7)), ["accepted"]);
      pass(o);
      assert.equal(at(o, "order.json").stage, "accepted");
      assert.ok(o.task(`[office ${REPO}#7 build 1]`));
      assert.ok(!markersOf(o.issue(7)).some((m) => /verdict/.test(m)));
    } finally {
      o.close();
    }
  });

  it("the sketch changed after it was shown: nothing is built until a new accept, which is of what is there now; a line under «Changes after accept» is no change", () => {
    const o = start();
    try {
      const md = sketchMd(`Base: ${sha(o)}\n`);
      round(o, 1, { "brain/orders/7/sketch.md": md, [PICS(7)[0]]: "png" });
      o.pushOnOrigin("test", { "brain/orders/7/sketch.md": `${md}\n## Changes after accept\n1. bigger\n`, [PICS(7)[0]]: "another png" });
      o.stage(7, "accepted");
      pass(o);
      assert.match(last(o), /^<!-- office:review -->\n#7: changed after accept: list\.with-data\.after\.390\.en\.png\.\n/);
      assert.deepEqual([stageOf(o.issue(7)), o.task(`[office ${REPO}#7 build 1]`)], [["needs-human"], undefined]);
      const now = sha(o);
      pass(o);
      assert.equal(o.issue(7).comments.length, 2, "said once");
      o.stage(7, "accepted");
      pass(o);
      assert.deepEqual(at(o, "order.json").accepted, { v: 1, at: now });
      assert.ok(o.task(`[office ${REPO}#7 build 1]`));
    } finally {
      o.close();
    }
  });
});

describe("the fresh eyes' gaps", () => {
  it("go back to the sketcher with no word to the person, read anew each time; after the third read the sketch lands with what is left, for the person, who may accept it or send it back", () => {
    const o = start();
    try {
      for (const n of [1, 2]) {
        round(o, n, { "brain/orders/7/sketch.md": `${sketchMd()}\n<!-- ${n} -->\n`, [PICS(7)[0]]: `png ${n}` }, [`S2 · the phone width · read ${n} · pm-5`]);
        assert.deepEqual([o.issue(7).comments.length, stageOf(o.issue(7)), o.pulls().filter((p) => p.headRef.startsWith("sketch/")).length], [0, ["not-ready"], 0]);
        const s = o.task(`[office ${REPO}#7 sketch ${n + 1}]`);
        assert.match(s.body, new RegExp(`fresh eyes read it and found these gaps[\\s\\S]*1\\. S2 · the phone width · read ${n} · pm-5`));
        assert.doesNotMatch(o.task(`[office ${REPO}#7 eyes ${n + 1}]`).body, /the phone width/, "new eyes are not told what the last ones saw");
      }
      round(o, 3, { [PICS(7)[0]]: "png 3" }, ["S2 · the phone width · read 3 · pm-5"]);
      assert.deepEqual(markersOf(o.issue(7)), ["<!-- office:sketch round=3 -->"]);
      assert.match(last(o), /^Gaps left: 1, after three reads by fresh eyes:\n> 1\. S2 · the phone width · read 3 · pm-5$/m);
      assert.deepEqual([stageOf(o.issue(7)), at(o, "order.json").stage], [["needs-human"], "ready"]);
      o.say(7, "wrong: the phone");
      pass(o);
      assert.deepEqual(stageOf(o.issue(7)), ["not-ready"]);
      round(o, 4, { [PICS(7)[0]]: "png 4" });
      assert.deepEqual([stageOf(o.issue(7)), markersOf(o.issue(7)).at(-1)], [["ready"], "<!-- office:sketch round=4 -->"], "the next person's round has three reads of its own");
    } finally {
      o.close();
    }
  });
});

describe("the fixed words", () => {
  it("an order the office proposes begins with the line of words.json", () => {
    const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "brain", "hermes", "dispatch.mjs"), "utf8");
    const line = WORDS.firstLines.found.replace("<n>", "${n}").replace("<role>", "${t.assignee}");
    assert.equal(text.split(line).length - 1, 2, line);
  });
});
