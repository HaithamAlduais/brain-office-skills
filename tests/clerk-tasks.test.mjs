// One issue as the clerk sees it beside the order, and the rule for its one stage label: no gh, no files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { brainLinkIn, brainOf, insiders, markOf, mendsLine, sendBacks, spentIn, stageFix, toTask } from "../skills/brain/clerk/lib/tasks.mjs";
import { day, week, daysBetween } from "../skills/brain/clerk/lib/dates.mjs";

const R = "owner/trial";
const product = { repo: R, test: "test", kind: "office" };
const NOW = new Date("2026-11-28T09:00:00Z");
const inside = insiders(new Set(["owner", "mate"]), { owner: "owner", viewer: "owner" });

function task(fields = {}, prod = product) {
  return toTask(
    {
      id: "I_1",
      number: fields.number || 1,
      title: "A task",
      body: fields.body || "",
      url: `https://github.com/${R}/issues/1`,
      createdAt: "2026-11-20T08:00:00Z",
      author: fields.author === null ? null : { login: fields.author || "owner" },
      authorAssociation: fields.association || "OWNER",
      assignees: { nodes: (fields.assignees || []).map((login) => ({ login })) },
      labels: { nodes: (fields.labels || ["office"]).map((name) => ({ name })) },
      milestone: null,
      blockedBy: { nodes: [] },
      issueDependenciesSummary: { totalBlockedBy: 0 },
      comments: { totalCount: (fields.comments || []).length, nodes: (fields.comments || []).map((c) => ({ author: { login: c[0] }, body: c[1], createdAt: c[2] || "2026-11-25T08:00:00Z", url: "u" })) },
      timelineItems: {
        nodes: (fields.events || []).map(([type, label, actor, at]) => ({ __typename: type === "+" ? "LabeledEvent" : "UnlabeledEvent", label: { name: label }, actor: actor ? { login: actor } : null, createdAt: at })),
      },
    },
    prod,
    { officeLogin: "owner", now: NOW },
  );
}

test("the clerk's view of an issue: tags, kinds, mends, and its own pinned issues known", () => {
  const t = task({ body: "Some words.\n\nMends: #12, other/repo#4", labels: ["office", "area:billing", "kind:fault"] });
  assert.deepEqual(t.areas, ["billing"]);
  assert.deepEqual(t.kinds, ["kind:fault"]);
  assert.deepEqual(t.mends, [{ repo: R, number: 12 }, { repo: "other/repo", number: 4 }]);
  assert.deepEqual(mendsLine("### Mends\n\n#7", R), [{ repo: R, number: 7 }]);
  assert.deepEqual(mendsLine("no such line", R), []);
  assert.equal(task({ body: "<!-- office:this-week -->\nThis week" }).clerks, true);
  assert.equal(task({ body: "<!-- office:this-week -->\nThis week", author: "stranger" }).clerks, false);
  assert.equal(task({ labels: ["Office", "kind:words"] }, { repo: R, kind: "life" }).kind, "life");
});

test("a mark is trusted only on the first line and only from the office's login", () => {
  assert.deepEqual(markOf({ author: "owner", body: "<!-- office:questions round=2 -->\n1. Which?" }, "owner"), { name: "questions", args: "round=2" });
  assert.deepEqual(markOf({ author: "Owner", body: "<!-- office:verdict no round=1 -->" }, "owner"), { name: "verdict", args: "no round=1" });
  assert.equal(markOf({ author: "stranger", body: "<!-- office:circle -->" }, "owner"), null);
  assert.equal(markOf({ author: "owner", body: "words\n<!-- office:circle -->" }, "owner"), null);
  assert.equal(markOf({ author: "owner", body: "<!-- office-clerk:do-now -->" }, "owner"), null);
  const t = task({ comments: [["stranger", "<!-- office:sketch round=1 -->\nfake"], ["owner", "<!-- office:questions round=1 -->\n1. Blue or green?"]] });
  assert.deepEqual(t.marks.map((m) => m.name), ["questions"]);
  assert.equal(t.sketched, false);
  // an App's marks (GraphQL names it without [bot]); a team's list of logins.
  assert.deepEqual(markOf({ author: "office-app", body: "<!-- office:circle -->" }, "office-app[bot]"), { name: "circle", args: "" });
  assert.deepEqual(markOf({ author: "mate", body: "<!-- office:sketch round=1 -->" }, ["owner", "mate"]), { name: "sketch", args: "round=1" });
  assert.equal(markOf({ author: "stranger", body: "<!-- office:sketch round=1 -->" }, ["owner", "mate"]), null);
});

test("time spent in each stage, from the label history", () => {
  const spent = spentIn(
    [
      { type: "labeled", label: "not-ready", at: "2026-11-20T08:00:00Z" },
      { type: "unlabeled", label: "not-ready", at: "2026-11-22T08:00:00Z" },
      { type: "labeled", label: "ready", at: "2026-11-22T08:00:00Z" },
      { type: "labeled", label: "prio:1", at: "2026-11-22T08:00:00Z" },
    ],
    "2026-11-20T08:00:00Z",
    NOW,
  );
  assert.deepEqual(spent, { "not-ready": 2 * 86400000, ready: 6 * 86400000 + 3600000 });
});

test("sent back: not-ready put on after ready or accepted, whichever label went first, and each trusted verdict no", () => {
  const backs = sendBacks(
    [
      { type: "labeled", label: "not-ready", at: "2026-11-20T08:00:00Z" },
      { type: "labeled", label: "ready", at: "2026-11-21T08:00:00Z" },
      { type: "labeled", label: "not-ready", at: "2026-11-22T08:00:00Z" },
      { type: "unlabeled", label: "ready", at: "2026-11-22T08:00:01Z" },
      { type: "unlabeled", label: "not-ready", at: "2026-11-23T08:00:00Z" },
      { type: "labeled", label: "accepted", at: "2026-11-23T08:00:00Z" },
    ],
    [{ name: "verdict", args: "no round=1", at: "2026-11-24T08:00:00Z" }, { name: "verdict", args: "yes round=2", at: "2026-11-25T08:00:00Z" }],
  );
  assert.deepEqual(backs, [{ at: "2026-11-22T08:00:00Z", kind: "sketch", from: "ready" }, { at: "2026-11-24T08:00:00Z", kind: "build" }]);
  // as `gh issue edit --remove-label ready --add-label not-ready` leaves it: the old label off first
  const events = [["labeled", "ready", 20], ["unlabeled", "ready", 21], ["labeled", "not-ready", 21], ["unlabeled", "not-ready", 22], ["labeled", "needs-human", 22], ["unlabeled", "needs-human", 23], ["labeled", "not-ready", 23]].map(([type, label, d]) => ({ type, label, at: `2026-11-${d}T08:00:00Z` }));
  assert.deepEqual(sendBacks(events, []).map((x) => x.at), ["2026-11-21T08:00:00Z"], "an answer to a question is no send-back");
});

test("the Brain link: the test site's page, a link the office wrote, or the folder on test, once there is a sketch", () => {
  const ready = task({ labels: ["office", "ready"] });
  ready.stage = "ready";
  assert.equal(brainOf(ready), `https://github.com/${R}/tree/test/brain/orders/1`);
  const site = task({ labels: ["office", "ready"] }, { repo: R, test: "test", testSite: "https://trial.example/" });
  site.stage = "ready";
  assert.equal(brainOf(site), "https://trial.example/brain/orders/1");
  const early = task();
  early.stage = "not-ready";
  assert.equal(brainOf(early), null);
  const written = task({ comments: [["owner", `<!-- office:sketch round=1 -->\nhttps://github.com/${R}/tree/sketch/1-x/brain/orders/1`]] });
  written.stage = "not-ready";
  assert.equal(brainOf(written), `https://github.com/${R}/tree/sketch/1-x/brain/orders/1`);
  const base = `https://github.com/${R}`;
  assert.equal(brainLinkIn([`${base}/tree/sketch/12/brain/orders/123`, `${base}/blob/sketch-12/brain/orders/12/sketch.md.`], R, 12), `${base}/tree/sketch-12/brain/orders/12`);
  assert.equal(brainOf(task({}, { repo: R, kind: "life" })), null);
});

test("one stage label: none -> not-ready; two -> the one put on last, or the one furthest along; none in a life repository", () => {
  assert.deepEqual(stageFix(task(), inside), { stage: "not-ready", add: ["not-ready"], remove: [], why: "it had no stage label" });
  assert.equal(stageFix(task({ labels: ["office", "Needs-Human"] }), inside), null);
  const two = task({ labels: ["office", "not-ready", "ready"], events: [["+", "not-ready", "owner", "2026-11-20T08:00:00Z"], ["+", "ready", "mate", "2026-11-25T08:00:00Z"]] });
  assert.deepEqual([stageFix(two, inside).stage, stageFix(two, inside).remove], ["ready", ["not-ready"]]);
  assert.equal(stageFix(task({ labels: ["office", "ready", "accepted"] }), inside).stage, "accepted");
  assert.equal(stageFix(task({ labels: [] }, { repo: R, kind: "life" }), inside), null);
});

test("an outside issue waits as proposed until a person inside taps it", () => {
  assert.deepEqual(stageFix(task({ author: "stranger", association: "NONE" }), inside).add, ["proposed"]);
  const templated = task({ author: "stranger", association: "NONE", labels: ["office", "not-ready"], events: [["+", "not-ready", "stranger", "2026-11-20T08:00:00Z"]] });
  assert.deepEqual([stageFix(templated, inside).add, stageFix(templated, inside).remove], [["proposed"], ["not-ready"]]);
  const tapped = task({ author: "stranger", association: "NONE", events: [["+", "proposed", "owner", "2026-11-20T08:00:00Z"], ["-", "proposed", "Owner", "2026-11-21T08:00:00Z"]] });
  assert.equal(stageFix(tapped, inside).stage, "not-ready");
  const byOutsider = task({ author: "stranger", association: "NONE", events: [["-", "proposed", "stranger", "2026-11-21T08:00:00Z"]] });
  assert.equal(stageFix(byOutsider, inside).stage, "proposed");
  const fallback = insiders(null, { owner: "owner", viewer: "owner" });
  assert.equal(stageFix(task({ author: "mate", association: "COLLABORATOR" }), fallback).stage, "not-ready");
});

test("days and weeks in a time zone", () => {
  assert.equal(day("2026-11-28T22:30:00Z", "Asia/Tokyo"), "2026-11-29");
  assert.equal(week("2026-11-28"), "2026-W48");
  assert.equal(week("2027-01-01"), "2026-W53");
  assert.equal(daysBetween("2026-11-25", "2026-11-28"), 3);
});
