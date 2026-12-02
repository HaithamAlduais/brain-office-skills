// The clerk as a program, against the stand-in gh: what it prints and what it writes.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { issue, makeWorld, officeSays, REPO, stageLabels } from "./clerk/helpers.mjs";

const worlds = [];
afterEach(() => {
  while (worlds.length) worlds.pop().remove();
});
function world(spec) {
  const w = makeWorld(spec);
  worlds.push(w);
  return w;
}
const LIFE = "owner/life";
const sketchOf = (n) => `https://github.com/${REPO}/tree/sketch/${n}-x/brain/orders/${n}`;
const onTestOf = (n) => `https://github.com/${REPO}/tree/test/brain/orders/${n}`;
const ownOf = (w, mark, repo = REPO) => w.world().repos[repo].issues.find((i) => String(i.body).startsWith(`<!-- office:${mark} -->`) && i.author === "owner");
const doNowOf = (w, repo = REPO) => ownOf(w, "do-now", repo);
const meetingsOf = (w) => ownOf(w, "meetings");
const LATER = "2026-11-28T09:06:00Z";
const sectionOf = (body, name) => {
  const lines = body.split("\n");
  const at = lines.indexOf(`## ${name}`);
  const next = lines.findIndex((l, i) => i > at && l.startsWith("## "));
  return lines.slice(at + 1, next === -1 ? undefined : next).filter((l) => l && !l.startsWith("How the order") && !l.startsWith("The clerk writes") && !l.startsWith("The places"));
};

function busy() {
  return [
    issue(1, { labels: ["office", "not-ready", "prio:2"] }),
    issue(2, { labels: ["office", "ready"], comments: [officeSays("sketch round=1", `The sketch: ${sketchOf(2)}`)] }),
    issue(3, { labels: ["office", "needs-human", "prio:1"], body: "Deadline: 2026-12-02" }),
    issue(4, { labels: ["office", "ready", "prio:1"], blockedBy: [2] }),
    issue(5, { labels: ["bug"] }),
    issue(6, { labels: ["office", "on-test"], state: "CLOSED", closedAt: "2026-11-26T08:00:00Z" }),
    issue(7, { labels: ["office"] }),
    issue(8, { labels: ["office", "not-ready"], blockedBy: [9] }),
    issue(9, { labels: ["office", "not-ready"], blockedBy: [8] }),
  ];
}

// A person's own tasks (a chain, a repeat, a waiting task), on a Saturday before the day starts.
function lifeIssues() {
  const at = (n) => `2026-11-2${n}T08:00:00Z`;
  return [
    issue(11, { labels: [], title: "Book the venue", body: "Minutes: 60", createdAt: at(1) }),
    issue(12, { labels: [], title: "Send the invitations", body: "Minutes: 60", blockedBy: [{ repo: LIFE, number: 11 }], createdAt: at(2) }),
    issue(13, { labels: ["prio:1"], title: "Print the programme", body: "Minutes: 60\nDeadline: 2026-12-30", blockedBy: [{ repo: LIFE, number: 12 }], createdAt: at(3) }),
    issue(14, { labels: ["prio:2"], title: "Read the course notes", body: "Minutes: 120", createdAt: at(4) }),
    issue(9, { labels: ["waiting"], title: "Waiting for the builder's quote", body: "Follow-up: 2026-11-26", createdAt: at(5) }),
    issue(17, { labels: [], title: "Tidy the garage", blockedBy: [{ repo: LIFE, number: 9 }], createdAt: at(6) }),
    issue(30, { labels: ["repeat"], title: "Water the plants", body: "Repeat: sat tue\nFrom: 2026-11-20\nMinutes: 10", createdAt: at(7) }),
  ];
}
const lifeSettings = (extra = {}) => ({ dayStart: "10:00", repos: [{ repo: LIFE, kind: "life", budgets: { total: { "*": 120 }, home: { "*": 60 } } }], ...extra });
function lifeWorld(issues = lifeIssues(), extra = {}) {
  return world({ settings: lifeSettings(extra.settings), extraRepos: { [LIFE]: { owner: "owner", collaborators: ["owner"], issues, labelList: extra.labelList } } });
}

test("now makes a pass first, then prints «Do now», «Being built» and everything else in order; within five minutes it makes none", () => {
  const w = world({ issues: busy() });
  const r = w.run(["now", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /owner\/trial#7: \+not-ready \(it had no stage label\)/);
  assert.match(r.err, /«Do now»: opened/);
  assert.deepEqual(stageLabels(w.issue(7)), ["not-ready"]);
  assert.deepEqual(r.out.trimEnd().split("\n"), [
    "owner/trial, 2026-11-28: 1 can be done now, 7 open office tasks",
    "Do now",
    "2 doable   #2 Task 2 · prio 1 from #4; 11-28 30",
    "           stage: ready | waits for: a person: accept, or say what is wrong | spent: guess 30 min",
    `           brain: ${sketchOf(2)}`,
    `           https://github.com/${REPO}/issues/2`,
    "Everything else, in order",
    "1 waiting-person #3 Task 3 · prio 1; due 12-02; waits for a person (needs-human)",
    "3 queued   #4 Task 4 · after #2; prio 1; 11-28 30",
    "4 office   #1 Task 1 · prio 2; 11-28 30",
    "5 office   #7 Task 7 · 11-28 30",
    "– circle   #8 Task 8 · #8 → #9 → #8",
    "– circle   #9 Task 9 · #8 → #9 → #8",
  ]);
  w.clearCalls();
  const again = w.run(["now", REPO]);
  assert.equal(again.code, 0, again.err);
  assert.equal(again.err, "");
  assert.deepEqual(w.writes(), []);
  const later = w.run(["now", REPO], { now: LATER });
  assert.match(later.err, /owner\/trial: 7 open office tasks, 1 can be done now; 0 stage labels set, 0 «blocked by» set, 0 "after" refused, 0 comments naming a circle or a conflict, «Do now» unchanged/);
  assert.deepEqual(w.writes(), []);
});

test("now --no-pass only reads; --json gives the list to a program; --area filters without moving a place", () => {
  const issues = busy();
  issues[0].labels.push("area:billing");
  issues[3].labels.push("area:billing");
  const w = world({ issues });
  const r = w.run(["now", REPO, "--no-pass", "--json"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(w.writes(), []);
  const j = JSON.parse(r.out);
  assert.deepEqual(j.now.map((t) => [t.id, t.place, t.class]), [["owner/trial#2", 2, "doable"]]);
  assert.deepEqual(j.list.map((t) => [t.place, t.class, t.id]), [
    [1, "waiting-person", "owner/trial#3"],
    [2, "doable", "owner/trial#2"],
    [3, "queued", "owner/trial#4"],
    [4, "office", "owner/trial#1"],
    [5, "office", "owner/trial#7"],
    [null, "circle", "owner/trial#8"],
    [null, "circle", "owner/trial#9"],
  ]);
  assert.equal(j.list[2].reason, "after #2; prio 1; 11-28 30");
  assert.deepEqual(j.list[2].days, [{ day: "2026-11-28", minutes: 30 }]);
  const a = w.run(["now", REPO, "--no-pass", "--area", "billing"]);
  assert.deepEqual(a.out.trimEnd().split("\n"), ["owner/trial, 2026-11-28: 0 can be done now, 2 open office tasks with area:billing", "Do now", "  nothing", "Everything else, in order", "3 queued   #4 Task 4 · after #2; prio 1; 11-28 30", "4 office   #1 Task 1 · prio 2; 11-28 30"]);
});

test("pass: exactly one stage label on every open office issue; outside issues wait as proposed; it closes nothing", () => {
  const w = world({
    issues: [
      issue(1, { labels: ["office"] }),
      issue(2, { labels: ["office", "not-ready", "ready"], events: [{ type: "labeled", label: "not-ready", actor: "owner", at: "2026-11-20T08:00:00Z" }, { type: "labeled", label: "ready", actor: "mate", at: "2026-11-25T08:00:00Z" }] }),
      issue(3, { labels: ["office"], author: "stranger" }),
      issue(4, { labels: ["office", "not-ready"], author: "stranger", events: [{ type: "labeled", label: "not-ready", actor: "stranger", at: "2026-11-20T08:00:00Z" }] }),
      issue(5, { labels: ["office"], author: "stranger", events: [{ type: "labeled", label: "proposed", actor: "owner", at: "2026-11-20T08:00:00Z" }, { type: "unlabeled", label: "proposed", actor: "owner", at: "2026-11-21T08:00:00Z" }] }),
      issue(6, { labels: ["office", "accepted"] }),
      issue(7, { labels: ["bug"] }),
    ],
  });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => stageLabels(w.issue(n))), [["not-ready"], ["ready"], ["proposed"], ["proposed"], ["not-ready"], ["accepted"]]);
  assert.deepEqual(w.issue(7).labels, ["bug"]);
  assert.match(r.out, /owner\/trial#3: \+proposed \(opened by @stranger, who is not a collaborator: it waits for the owner's tap\)/);
  assert.match(r.out, /owner\/trial#2: -not-ready \(it had not-ready and ready; ready was put on last\)/);
  assert.match(r.out, /5 stage labels set, 0 «blocked by» set, 0 "after" refused, 0 comments naming a circle or a conflict, «Do now» opened/);
  assert.ok(w.world().repos[REPO].issues.every((i) => i.state === "OPEN"));
});

test("pass: «Do now» is opened, pinned, read back by its number, and holds its five sections and the tasks after another", () => {
  const w = world({ issues: busy() });
  assert.equal(w.run(["pass", REPO]).code, 0);
  const d = doNowOf(w);
  assert.equal(d.title, "Do now");
  assert.equal(d.pinned, true);
  assert.deepEqual(d.labels, []);
  assert.equal(w.state().repos["owner/trial"]["do-now"], d.number);
  assert.ok(w.calls().some((c) => c.method === "GET" && c.path === `repos/${REPO}/issues/${d.number}`), "read back by its number");
  assert.equal(d.body.split("\n")[0], "<!-- office:do-now -->");
  assert.deepEqual(sectionOf(d.body, "Do now"), [`1. #2 · prio 1 from #4 · 11-28 30 · [sketch](${sketchOf(2)})`]);
  assert.deepEqual(sectionOf(d.body, "For people"), ["1. #3 · prio 1 · due 12-02 · waits for a person (needs-human)"]);
  assert.deepEqual(sectionOf(d.body, "Being built"), ["Nothing."]);
  assert.deepEqual(sectionOf(d.body, "The office's turn"), ["1. #1 · prio 2 · 11-28 30", "2. #7 · 11-28 30"]);
  assert.deepEqual(sectionOf(d.body, "After another task"), [`1. #4 · after #2 · prio 1 · 11-28 30 · [sketch](${onTestOf(4)})`]);
  assert.deepEqual(sectionOf(d.body, "Not placed"), ["- #8 · circle #8 → #9 → #8", "- #9 · circle #8 → #9 → #8"]);
  assert.match(d.body, /from 240 minutes a person a day/);
  assert.doesNotMatch(d.body, /Task \d/, "no title after #n: GitHub shows it");
});

test("pass twice: the second writes nothing; a changed order rewrites «Do now» once", () => {
  const w = world({ issues: busy() });
  assert.equal(w.run(["pass", REPO]).code, 0);
  const before = w.world();
  w.clearCalls();
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(w.writes(), []);
  assert.deepEqual(w.world(), before);
  w.edit((repo) => repo.issues.find((i) => i.number === 7).labels.push("prio:1"));
  w.clearCalls();
  const changed = w.run(["pass", REPO]);
  assert.match(changed.out, /«Do now» #10: rewritten/);
  assert.deepEqual(w.writes().map((c) => [c.method, c.path]), [["PATCH", `repos/${REPO}/issues/10`]]);
});

test("pass: a circle is named once on each of its tasks, by the office's own mark only, also past the last hundred comments", () => {
  const words = "<!-- office:circle -->\n#10 and #11 wait for each other: #10 → #11 → #10. Remove one of the two «blocked by» links.";
  const old = Array.from({ length: 40 }, (_, i) => ({ author: "mate", body: `word ${i}`, createdAt: "2026-11-22T08:00:00Z" }));
  old.unshift({ author: "owner", body: words, createdAt: "2026-11-19T08:00:00Z" });
  const w = world({
    issues: [
      issue(10, { labels: ["office", "not-ready"], blockedBy: [11], comments: old }),
      issue(11, { labels: ["office", "not-ready"], blockedBy: [10], comments: [{ author: "stranger", body: words, createdAt: "2026-11-19T08:00:00Z" }] }),
    ],
  });
  w.edit((repo, all) => {
    all.commentPage = 30;
  });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /owner\/trial#11: a comment naming its circle/);
  assert.doesNotMatch(r.out, /owner\/trial#10: a comment/);
  assert.equal(w.issue(10).comments.length, 41, "named long ago, beyond the last thirty comments read in bulk: found");
  assert.deepEqual(w.issue(11).comments.map((c) => [c.author, c.body]), [["stranger", words], ["owner", words]]);
  w.run(["pass", REPO]);
  assert.equal(w.issue(11).comments.length, 2);
});

test("pass: a date conflict is named once on each task concerned, in plain words", () => {
  const w = world({ issues: [issue(1, { labels: ["office", "not-ready"], body: "Start: 2026-12-10" }), issue(2, { labels: ["office", "not-ready"], body: "Deadline: 2026-12-05", blockedBy: [1] })] });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  const words = "<!-- office:conflict -->\n#1 cannot start on 2026-12-10 (its Start) and still let #2 be on test by 2026-12-05 (its Deadline). Change one of the dates.";
  assert.deepEqual(w.issue(1).comments.map((c) => c.body), [words]);
  assert.deepEqual(w.issue(2).comments.map((c) => c.body), [words]);
  w.run(["pass", REPO]);
  assert.deepEqual([w.issue(1).comments.length, w.issue(2).comments.length], [1, 1]);
  assert.deepEqual(sectionOf(doNowOf(w).body, "Not placed"), ["- #1 · conflict: starts 12-10, but #2 is due 12-05", "- #2 · conflict: due 12-05, but #1, which it waits for, starts 12-10"]);
});

test("the clerk writes only as the office: another gh account gets a refusal, and now reads without a pass", () => {
  const w = world({ issues: busy(), viewer: "mate" });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 1);
  assert.match(r.err, /read only: the office writes as owner, and gh is signed in as mate: what it wrote now would not be trusted/);
  const n = w.run(["now", REPO]);
  assert.equal(n.code, 0, n.err);
  assert.match(n.err, /read only: the office writes as owner, and gh is signed in as mate; no pass first/);
  assert.match(n.out, /^owner\/trial, 2026-11-28: 1 can be done now/);
  assert.deepEqual(w.writes(), []);
});

test("where GitHub refuses GraphQL (a cloud session), the clerk reads and writes over REST, and the order is the same", () => {
  const issues = () => [...busy(), issue(12, { labels: ["office", "not-ready"], comments: [{ author: "owner", body: "after #1", createdAt: "2026-11-28T08:00:00Z" }] })];
  const a = world({ issues: issues() });
  const b = world({ issues: issues() });
  b.edit((repo, all) => {
    all.graphqlRefused = true;
  });
  const viaGraphql = a.run(["now", REPO, "--no-pass"]);
  const viaRest = b.run(["now", REPO, "--no-pass"]);
  assert.equal(viaRest.code, 0, viaRest.err);
  assert.equal(viaRest.out, viaGraphql.out, "the same order, the same reasons");
  assert.match(viaRest.err, /GitHub refuses GraphQL here \(HTTP 403\): reading and writing over REST/);
  assert.equal(b.calls().filter((c) => c.path === "graphql").length, 1, "GraphQL asked once, then never again");
  const p = b.run(["pass", REPO]);
  assert.equal(p.code, 0, p.err);
  assert.match(p.out, /«Do now»: not opened: it could not be pinned from here/);
  assert.equal(b.world().repos[REPO].issues.length, issues().length, "no second «Do now» from a place that cannot see the first");
  assert.deepEqual(b.issue(12).blockedBy, [{ repo: REPO, number: 1 }], "«blocked by» over REST");
  assert.deepEqual(b.issue(12).comments[0].reactions, [{ content: "THUMBS_UP", user: "owner" }], "the reaction over REST");
  assert.deepEqual(stageLabels(b.issue(7)), ["not-ready"]);
  b.clearCalls();
  assert.equal(b.run(["pass", REPO]).code, 0);
  assert.deepEqual(b.writes(), [], "nothing written twice");
  // a cloud session's gh may not say whose login it is: reading goes on, writing does not
  b.edit((repo, all) => {
    all.userRefused = true;
  });
  const blind = b.run(["now", REPO, "--no-pass"]);
  assert.equal(blind.code, 0, blind.err);
  assert.match(blind.out, /^owner\/trial, 2026-11-28: 1 can be done now/);
  assert.equal(b.run(["pass", REPO]).code, 1);
  assert.deepEqual(b.writes(), []);
});

test("officeLogin may be a list of the logins that play the office's roles; another login still reads only", () => {
  const team = world({ issues: busy(), viewer: "mate", settings: { officeLogin: ["owner", "mate"] } });
  const r = team.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  const made = team.world().repos[REPO].issues.find((i) => String(i.body).startsWith("<!-- office:do-now -->"));
  assert.deepEqual([made.author, made.pinned], ["mate", true], "«Do now» opened by the login on the list that gh is signed in as");
  team.clearCalls();
  assert.equal(team.run(["pass", REPO]).code, 0);
  assert.deepEqual(team.writes(), [], "found again as the office's own: never opened twice");
  const stranger = world({ issues: busy(), viewer: "stranger", settings: { officeLogin: ["owner", "mate"] } });
  assert.match(stranger.run(["pass", REPO]).err, /read only: the office writes as owner or mate, and gh is signed in as stranger/);
  team.setSettings({ officeLogin: 42, repos: [{ repo: REPO }] });
  assert.match(team.run(["now", REPO]).err, /officeLogin: 42 is not a login or a list of logins/);
});

test("pass: an outside issue stays proposed until a person inside taps it, and is not proposed again", () => {
  const w = world({ issues: [issue(3, { labels: ["office"], author: "stranger" })] });
  w.run(["pass", REPO]);
  assert.deepEqual(stageLabels(w.issue(3)), ["proposed"]);
  w.edit((repo) => {
    const i = repo.issues.find((x) => x.number === 3);
    i.labels = i.labels.filter((l) => l !== "proposed");
    i.events.push({ type: "unlabeled", label: "proposed", actor: "owner", at: "2026-11-28T08:30:00Z" });
  });
  w.run(["pass", REPO]);
  assert.deepEqual(stageLabels(w.issue(3)), ["not-ready"]);
  w.clearCalls();
  w.run(["pass", REPO]);
  assert.deepEqual(w.writes(), []);
});

test("pass: without GitHub's list of collaborators, the author association decides, and the clerk says so", () => {
  const w = world({ collaborators: null, issues: [issue(1, { labels: ["office"], author: "stranger", association: "NONE" }), issue(2, { labels: ["office"], author: "mate", association: "COLLABORATOR" })] });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /GitHub did not list the collaborators .*Must have push access.*; each issue's author association is used instead/);
  assert.deepEqual([stageLabels(w.issue(1)), stageLabels(w.issue(2))], [["proposed"], ["not-ready"]]);
});

test("pass: a closed «Do now» is reopened and pinned, whether known by its number or found; never opened twice", () => {
  const closed = () => issue(2, { labels: [], title: "Do now", body: "<!-- office:do-now -->\nold", state: "CLOSED", closedAt: "2026-11-27T08:00:00Z" });
  const w = world({ issues: [issue(1, { labels: ["office", "not-ready"] }), closed()] });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /«Do now» #2 was closed: reopened/);
  assert.equal(w.world().repos[REPO].issues.length, 2);
  assert.deepEqual([w.issue(2).state, w.issue(2).pinned], ["OPEN", true]);
  assert.equal(w.state().repos["owner/trial"]["do-now"], 2);
  w.edit((repo) => {
    repo.issues.find((i) => i.number === 2).state = "CLOSED";
    repo.issues.find((i) => i.number === 2).pinned = false;
  });
  w.run(["pass", REPO]);
  assert.equal(w.world().repos[REPO].issues.length, 2);
  assert.deepEqual([w.issue(2).state, w.issue(2).pinned], ["OPEN", true]);
  const fake = world({ issues: [issue(1, { labels: ["office", "not-ready"] }), issue(2, { labels: [], author: "stranger", body: "<!-- office:do-now -->\nnot the office's", pinned: true })] });
  fake.run(["pass", REPO]);
  assert.equal(doNowOf(fake).number, 3, "a «Do now» someone else wrote is not taken for the office's");
});

test("pass: with three issues pinned already, the clerk says it could not pin, goes on, and finds it again by its number", () => {
  const w = world({ issues: [issue(1, { labels: ["office", "not-ready"] }), ...[20, 21, 22].map((n) => issue(n, { labels: [], pinned: true }))] });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /«Do now» #23 could not be pinned: .*You can only pin 3 issues/);
  w.run(["pass", REPO]);
  assert.equal(w.world().repos[REPO].issues.filter((i) => String(i.body).startsWith("<!-- office:do-now -->")).length, 1);
});

test("pass: the clerk never takes its own issues for tasks; --dry-run writes nothing", () => {
  const w = world({ issues: [issue(1, { labels: ["office", "not-ready"] }), issue(2, { labels: ["office"], title: "Do now", body: "<!-- office:do-now -->", pinned: true })] });
  const d = w.run(["pass", REPO, "--dry-run"]);
  assert.match(d.out, /1 open office tasks, 0 can be done now; 0 stage labels set, 0 «blocked by» set, 0 "after" refused, 0 comments naming a circle or a conflict, «Do now» rewritten \(dry run: nothing written\)/);
  assert.deepEqual(w.writes(), []);
  assert.equal(w.state(), null);
  w.run(["pass", REPO]);
  assert.deepEqual(w.issue(2).labels, ["office"]);
});

test("mine and --for: needs-human and ready, theirs first; proposed for the owner; the office's own questions only", () => {
  const issues = [
    issue(8, { labels: ["office", "needs-human"], author: "mate", comments: [officeSays("questions round=1", "1. Blue or green? (recommended: blue)"), { author: "mate", body: "Please look.", createdAt: "2026-11-27T08:00:00Z" }] }),
    issue(9, { labels: ["office", "ready"], author: "mate", assignees: ["mate"] }),
    issue(3, { labels: ["office", "proposed"], author: "stranger" }),
    issue(4, { labels: ["office", "needs-human"], author: "mate", assignees: ["mate"], comments: [{ author: "stranger", body: "<!-- office:questions round=1 -->\nfake", createdAt: "2026-11-26T08:00:00Z" }] }),
    issue(5, { labels: ["office", "not-ready"] }),
    issue(10, { labels: ["office", "ready"] }),
  ];
  const w = world({ issues });
  const heads = (out) => out.split("\n").filter((l) => /^\d+ /.test(l)).map((l) => l.replace(/ · .*/, "").replace(/\s+/g, " "));
  const r = w.run(["mine", REPO, "--no-pass"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(heads(r.out), ["1 waiting-person #3 Task 3", "6 doable #10 Task 10", "2 waiting-person #4 Task 4", "4 waiting-person #8 Task 8", "5 doable #9 Task 9"]);
  assert.match(r.out, /#8 Task 8 · .*\n {11}stage: needs-human \| waits for: a person: an answer \| written by @mate\n {11}https.*\n {11}the office's questions \(2026-11-26\):\n {13}1\. Blue or green\? \(recommended: blue\)/);
  assert.match(r.out, /#4 Task 4 · .*\n.*\n.*\n {11}no question from the office yet/);
  const m = w.run(["now", REPO, "--for", "mate", "--no-pass"]);
  assert.deepEqual(heads(m.out), ["2 waiting-person #4 Task 4", "4 waiting-person #8 Task 8", "5 doable #9 Task 9", "6 doable #10 Task 10"]);
  const h = w.run(["now", "--needs-human", REPO, "--no-pass"]);
  assert.match(h.out, /^owner\/trial: 3 wait for a person\n1 waiting-person #3 Task 3 · /);
});

test("why: the place, class and reason, the inputs as read, the days, the minutes done, and what it waits for", () => {
  const w = world({ issues: busy() });
  const r = w.run(["why", `${REPO}#2`, "--no-pass"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.trim().split("\n"), [
    "owner/trial#2 Task 2",
    "place 2 · class doable · prio 1 from #4; 11-28 30",
    "inputs: prio 4 (no label) · Minutes 30",
    "booked: 11-28 30 (done about 2026-11-28)",
    "done: 0 of 30 min",
    "spent: guess 30 min",
    "stage: ready · waits for: a person: accept, or say what is wrong",
    "waited for by: #4",
    `brain: ${sketchOf(2)}`,
    `https://github.com/${REPO}/issues/2`,
  ]);
  assert.match(w.run(["why", `${REPO}#4`, "--no-pass"]).out, /\nblocked by: #2\n/);
  assert.match(w.run(["why", `${REPO}#8`, "--no-pass"]).out, /^owner\/trial#8 Task 8\nplace – · class circle · #8 → #9 → #8\n.*\nbooked: none \(no place, so no days\)\n/);
  assert.equal(w.run(["why", `${REPO}#5`, "--no-pass"]).code, 1);
  assert.equal(w.run(["why", "nonsense", "--no-pass"]).code, 2);
});

test("labels: the missing ones are made; one of the team's with another colour or meaning is kept and named; twice is the same", () => {
  const w = world({ labelList: [{ name: "office", color: "5319e7", description: "An order the office manages" }, { name: "Ready", color: "ffffff", description: "x" }, { name: "bug", color: "d73a4a", description: "" }] });
  const r = w.run(["labels", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /owner\/trial: Ready is there already and kept as it is \(colour ffffff -> 0e8a16, meaning "x" -> "The sketch exists; a person may accept"\)/);
  assert.match(r.out, /owner\/trial: 20 labels made, 1 kept that differ, 1 as they should be$/m);
  const list = w.world().repos[REPO].labelList;
  assert.equal(list.length, 23);
  assert.deepEqual(list.find((l) => l.name === "Ready"), { name: "Ready", color: "ffffff", description: "x" });
  assert.deepEqual(list.find((l) => l.name === "bug"), { name: "bug", color: "d73a4a", description: "" });
  assert.deepEqual(list.find((l) => l.name === "now"), { name: "now", color: "e11d21", description: "Today only; set again on another day" });
  assert.ok(!list.some((l) => l.name.startsWith("cat:")));
  w.clearCalls();
  assert.match(w.run(["labels", REPO]).out, /0 labels made, 1 kept that differ, 21 as they should be/);
  assert.deepEqual(w.writes(), []);
});

function meetingWorld(extra = {}) {
  const on = (label, at, actor = "owner") => ({ type: "labeled", label, actor, at });
  const off = (label, at, actor = "owner") => ({ type: "unlabeled", label, actor, at });
  return world({
    ...extra,
    issues: [
      issue(20, { labels: ["office", "ready"], events: [on("ready", "2026-11-28T06:00:00Z")] }),
      issue(21, { labels: ["office", "needs-human"], events: [on("needs-human", "2026-11-25T10:00:00Z")], comments: [officeSays("questions round=1", "1. Which?")] }),
      issue(22, {
        labels: ["office", "on-test"],
        state: "CLOSED",
        createdAt: "2026-11-20T05:00:00Z",
        closedAt: "2026-11-28T05:00:00Z",
        events: [on("not-ready", "2026-11-20T05:00:00Z"), off("not-ready", "2026-11-22T05:00:00Z"), on("ready", "2026-11-22T05:00:00Z"), on("not-ready", "2026-11-23T05:00:00Z"), off("ready", "2026-11-23T05:00:00Z"), on("accepted", "2026-11-24T05:00:00Z"), off("not-ready", "2026-11-24T05:00:00Z"), on("on-test", "2026-11-28T05:00:00Z")],
        comments: [{ ...officeSays("on-test", "The links.", "2026-11-28T05:00:00Z"), url: "https://github.com/owner/trial/issues/22#on-test" }],
      }),
      issue(23, { labels: ["office", "not-ready"], body: "Deadline: 2026-11-26" }),
      issue(24, { labels: ["office", "ready"], events: [on("ready", "2026-11-20T06:00:00Z")] }),
      issue(25, { labels: ["office", "on-test"], state: "CLOSED", body: "Mends: #22", createdAt: "2026-11-22T05:00:00Z", closedAt: "2026-11-24T05:00:00Z" }),
      issue(26, { labels: ["office", "proposed"], author: "stranger", events: [on("proposed", "2026-11-27T09:00:00Z")] }),
    ],
  });
}

test("meeting daily: the facts of the day on «Meetings», once a day, with the reasons from booking the days", () => {
  const w = meetingWorld();
  const r = w.run(["meeting", "daily", REPO]);
  assert.equal(r.code, 0, r.err);
  const m = meetingsOf(w);
  assert.deepEqual([m.title, m.pinned, m.comments.length], ["Meetings", true, 1]);
  assert.equal(
    m.comments[0].body,
    [
      "<!-- office:meeting daily 2026-11-28 -->",
      "### Daily note, 2026-11-28",
      "",
      "**The oldest task that waits for a person**",
      "",
      "- #21: since 2026-11-25 (3 days)",
      "",
      "**Became ready since yesterday**",
      "",
      `- #20 (06:00) · [sketch](${onTestOf(20)})`,
      "",
      "**Waits for a person**",
      "",
      "- #21: for a person: an answer, since 2026-11-25 (3 days)",
      "- #26: for the owner's tap (@owner), since 2026-11-27 (1 day)",
      "",
      "**Landed on test**",
      "",
      "- #22 (2026-11-28) · [on test](https://github.com/owner/trial/issues/22#on-test)",
      "",
      "**Overdue and at risk**",
      "",
      "- #23: deadline passed 11-26",
      "",
      "**Circles, conflicts, outside waits and follow-ups**",
      "",
      "- none",
      "",
      "**Sketches that wait**",
      "",
      "- 3 of 7 across the office's repositories",
      "- sent back in the last 14 days: 33% of 3; above the stop of 30%: no new sketch starts, only mending",
    ].join("\n"),
  );
  const again = w.run(["meeting", "daily", REPO]);
  assert.match(again.out, /the daily note 2026-11-28 is written already/);
  assert.equal(meetingsOf(w).comments.length, 1);
  const tomorrow = w.run(["meeting", "daily", REPO], { now: "2026-11-29T09:00:00Z" });
  assert.equal(tomorrow.code, 0, tomorrow.err);
  assert.equal(meetingsOf(w).comments.length, 2);
});

test("meeting weekly: the five numbers, and a life repository's minutes done per category", () => {
  const lifeTasks = [
    issue(1, { labels: ["cat:home"], body: "Minutes: 60", comments: [{ author: "owner", body: "done 20", createdAt: "2026-11-27T10:00:00Z" }] }),
    issue(2, { labels: ["cat:home"], body: "Minutes: 30", state: "CLOSED", closedAt: "2026-11-26T10:00:00Z", updatedAt: "2026-11-26T10:00:00Z", comments: [{ author: "owner", body: "done 25 2026-11-25", createdAt: "2026-11-25T10:00:00Z" }] }),
    issue(3, { labels: [], body: "Minutes: 15", comments: [{ author: "owner", body: "done", createdAt: "2026-11-28T08:00:00Z" }] }),
  ];
  const w = meetingWorld({ settings: { repos: [{ repo: REPO }, { repo: LIFE, kind: "life", budgets: { total: { "*": 120 }, home: { "*": 60 } } }] }, extraRepos: { [LIFE]: { owner: "owner", collaborators: ["owner"], issues: lifeTasks } } });
  assert.equal(w.run(["meeting", "daily", REPO], { now: "2026-11-27T09:00:00Z" }).code, 0);
  assert.equal(w.run(["meeting", "daily", REPO]).code, 0);
  const r = w.run(["meeting", "weekly", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.equal(
    meetingsOf(w).comments[2].body,
    [
      "<!-- office:meeting weekly 2026-W48 -->",
      "### Weekly note, 2026-W48 (the 7 days to 2026-11-28)",
      "",
      "**The five numbers**",
      "",
      "1. Days from order to test, the middle value: 5.0",
      "2. Sent back: 50%; sent back twice: 0%",
      "3. Mend an earlier task: 50%",
      "4. Landed on test: 2",
      "5. Minutes a person was waited for, per landed task: 720",
      "",
      "**The daily notes**",
      "",
      "- daily notes in these 7 days: 2, the last on 2026-11-28",
      "",
      "**Landed on test**",
      "",
      "- #25 (2026-11-24)",
      "- #22 (2026-11-28) · [on test](https://github.com/owner/trial/issues/22#on-test)",
      "",
      "**owner/life, a person's own tasks**",
      "",
      "- minutes done this week, per category: home 45 · (no cat) 15",
      "- finished this week: 1 tasks; guessed 30 min, done 25 min",
    ].join("\n"),
  );
  assert.match(w.run(["meeting", "weekly", REPO]).out, /the weekly note 2026-W48 is written already/);
  // a week with no daily note at all says nothing of them: a project may not write any
  const quiet = meetingWorld();
  assert.equal(quiet.run(["meeting", "weekly", REPO]).code, 0);
  assert.doesNotMatch(meetingsOf(quiet).comments[0].body, /daily note/);
  const lifeOnly = w.run(["meeting", "daily", LIFE]);
  assert.equal(lifeOnly.code, 1);
  assert.match(lifeOnly.out, /owner\/life: a life repository has no «Meetings»; its week is in «This week»/);
  assert.match(lifeOnly.err, /no office repository to write a meeting note on/);
});

test("the release note: what landed between two release tags, and what was sent back with the person's words; once", () => {
  const w = meetingWorld();
  w.edit((repo) => {
    repo.tags = [
      { name: "v2026.11.28-1", sha: "b2", date: "2026-11-28T06:00:00Z" },
      { name: "nightly", sha: "c3", date: "2026-11-28T07:00:00Z" },
      { name: "v2026.11.20-1", sha: "a1", date: "2026-11-20T00:00:00Z" },
    ];
    repo.issues.find((i) => i.number === 22).comments.push({ author: "mate", body: "wrong: the total should be bold", createdAt: "2026-11-23T04:00:00Z" });
  });
  const r = w.run(["meeting", "release", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.equal(
    meetingsOf(w).comments[0].body,
    [
      "<!-- office:meeting release v2026.11.28-1 -->",
      "### Release note, v2026.11.28-1 (since v2026.11.20-1)",
      "",
      "**What it holds**",
      "",
      "- #25 (landed 2026-11-24)",
      "- #22 (landed 2026-11-28) · [on test](https://github.com/owner/trial/issues/22#on-test)",
      "",
      "**Sent back since the last release**",
      "",
      "- #22 (2026-11-23, @mate): «the total should be bold»",
    ].join("\n"),
  );
  assert.match(w.run(["meeting", "release", REPO]).out, /the release note v2026\.11\.28-1 is written already/);
  w.edit((repo) => repo.tags.unshift({ name: "v2026.11.28-2", sha: "d4", date: "2026-11-28T08:00:00Z" }));
  w.run(["meeting", "release", REPO]);
  assert.match(meetingsOf(w).comments[1].body, /^<!-- office:meeting release v2026\.11\.28-2 -->\n### Release note, v2026\.11\.28-2 \(since v2026\.11\.28-1\)\n\n\*\*What it holds\*\*\n\n- nothing landed between the two tags/);
  assert.match(world({}).run(["meeting", "release", REPO]).out, /owner\/trial: no release tag \(vYYYY\.MM\.DD-N\) yet/);
});

test("one order across the settings' repositories: a blocker in another, one outside, one unreadable", () => {
  const w = world({
    settings: { repos: [{ repo: REPO, test: "test" }, { repo: "owner/other", test: "test" }] },
    extraRepos: { "owner/other": { owner: "owner", collaborators: ["owner"], issues: [issue(7, { labels: ["office", "not-ready", "prio:1"] })] } },
    issues: [
      issue(1, { labels: ["office", "ready"], blockedBy: [{ repo: "owner/other", number: 7 }] }),
      issue(2, { labels: ["office", "ready"], blockedBy: [{ repo: "elsewhere/x", number: 3, state: "OPEN" }] }),
      issue(3, { labels: ["office", "ready"], blockedBy: [{ repo: "secret/y", number: 1, hidden: true }] }),
    ],
  });
  const r = w.run(["now", "--no-pass"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.trimEnd().split("\n"), [
    "owner/trial, 2026-11-28: 0 can be done now, 3 open office tasks",
    "Do now",
    "  nothing",
    "Everything else, in order",
    "2 queued   #1 Task 1 · after owner/other#7; 11-28 30",
    "– blocked  #2 Task 2 · waits for elsewhere/x#3 (outside)",
    "– blocked  #3 Task 3 · waits for an issue it cannot read (outside, unknown)",
    "",
    "owner/other, 2026-11-28: 0 can be done now, 1 open office tasks",
    "Do now",
    "  nothing",
    "Everything else, in order",
    "1 office   #7 Task 7 · prio 1; 11-28 30",
  ]);
  w.run(["pass"]);
  assert.deepEqual(sectionOf(doNowOf(w).body, "After another task"), [`1. #1 · after owner/other#7 · 11-28 30 · [sketch](${onTestOf(1)})`]);
  assert.match(doNowOf(w).body, /The places are those of one order across owner\/trial, owner\/other\./);
  assert.deepEqual(sectionOf(doNowOf(w, "owner/other").body, "The office's turn"), ["1. #7 · prio 1 · 11-28 30"]);
});

test("a repository GitHub does not know, no repository at all, and settings that are refused with their words", () => {
  const w = world({});
  const r = w.run(["now", "nobody/nothing", "--no-pass"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /^clerk: gh api graphql failed \(exit 1\): gh: Could not resolve to a Repository/m);
  w.setSettings({ repos: [] });
  const none = w.run(["pass"]);
  assert.equal(none.code, 2);
  assert.match(none.err, /name a repository \(owner\/name\), .*or list them in .*office\.json/);
  w.setSettings("{ not json");
  assert.match(w.run(["now"]).err, /office\.json is not valid JSON/);
  const refused = (settings) => {
    w.setSettings(settings);
    const x = w.run(["now"]);
    assert.equal(x.code, 2, JSON.stringify(settings));
    return x.err;
  };
  assert.match(refused({ repos: [{ repo: "no slash" }] }), /repos\[0\] needs "repo": "owner\/name"/);
  assert.match(refused({ repos: [{ repo: REPO, kind: "home" }] }), /repos\[0\]\.kind: "home" is not office or life/);
  assert.match(refused({ minutesPerPersonPerDay: 2000, repos: [{ repo: REPO }] }), /minutesPerPersonPerDay: 2000 is not 0 to 1440/);
  assert.match(refused({ horizonDays: 400, repos: [{ repo: REPO }] }), /horizonDays: 400 is not 1 to 366/);
  assert.match(refused({ dayStart: "22:00", dayEnd: "08:00", repos: [{ repo: REPO }] }), /dayEnd must be after dayStart/);
  assert.match(refused({ repos: [{ repo: LIFE, kind: "life", budgets: { home: { monday: 30 } } }] }), /budgets\.home: "monday" is not a day; use sun mon tue wed thu fri sat or \*/);
  assert.match(refused({ repos: [{ repo: LIFE, kind: "life", budgets: { home: { thu: 2000 } } }] }), /budgets\.home\.thu: 2000 is not 0 to 1440/);
  assert.match(refused({ repos: [{ repo: LIFE, kind: "life", captureWords: { ar: { before: "قبل" } } }] }), /captureWords\.ar\.before: must be a list of words/);
});

// ---- a person's own tasks: the life repository ---------------------------------------------

test("life: pass adds no stage label, and keeps «Do now» (Today, Follow up, Not placed) and «This week»", () => {
  const w = lifeWorld();
  const r = w.run(["pass", LIFE]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /owner\/life: 7 open tasks, 3 booked today; 0 stage labels set, 0 «blocked by» set, 0 "after" refused, 0 comments naming a circle or a conflict, «Do now» opened, «This week» opened/);
  assert.ok(w.world().repos[LIFE].issues.filter((i) => !String(i.body).startsWith("<!--")).every((i) => !i.labels.some((l) => ["not-ready", "proposed", "office"].includes(l))));
  const d = doNowOf(w, LIFE);
  assert.equal(d.pinned, true);
  assert.deepEqual(d.body.split("\n").slice(0, 2), ["<!-- office:do-now -->", "Do now — Saturday 2026-11-28"]);
  assert.ok(d.body.includes("## Today · 120 of 120 min booked · 0 done"));
  assert.deepEqual(sectionOf(d.body, "Today · 120 of 120 min booked · 0 done"), ["1. #30 · 10 min · done 0 · repeats sat tue", "2. #11 · 60 min · done 0 · prio 1 from #13; due 12-30 from #13", "3. #12 · 50 min · done 0 · after #11; prio 1 from #13; due 12-30 from #13"]);
  assert.deepEqual(sectionOf(d.body, "Follow up"), ["- #9 · follow up 11-26 (2 days ago)"]);
  assert.deepEqual(sectionOf(d.body, "Not placed"), ["- #9 · waiting; follow up 11-26", "- #17 · waits for #9, which is waiting"]);
  const week = ownOf(w, "this-week", LIFE);
  assert.equal(week.title, "This week");
  assert.equal(week.pinned, true);
  assert.deepEqual(week.body.split("\n"), [
    "<!-- office:this-week -->",
    "This week — 2026-11-28 to 2026-12-04",
    "",
    "## Sat 11-28 · 120 of 120",
    "#30 10 · #11 60 · #12 50",
    "",
    "## Sun 11-29 · 120 of 120",
    "#12 10 · #13 60 · #14 50",
    "",
    "## Mon 11-30 · 60 of 120",
    "#14 60",
    "",
    "## Tue 12-01 · 20 of 120",
    "#30 10 · #14 10",
    "",
    "## Wed 12-02 · 0 of 120",
    "Nothing booked.",
    "",
    "## Thu 12-03 · 0 of 120",
    "Nothing booked.",
    "",
    "## Fri 12-04 · 0 of 120",
    "Nothing booked.",
    "",
    "## Missed",
    "",
    "- #30 · Sat 11-21",
    "- #30 · Tue 11-24",
  ]);
  w.clearCalls();
  w.run(["pass", LIFE]);
  assert.deepEqual(w.writes(), []);
});

test("life: now prints Today, the week, Follow up and Not placed; --week the seven days; why one task's lines", () => {
  const w = lifeWorld();
  const r = w.run(["now", LIFE, "--no-pass"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.trimEnd().split("\n"), [
    "owner/life: Today, Sat 11-28: 120 of 120 min booked, 0 done",
    "5 doable   #30 Water the plants · repeats sat tue; next 11-28 10",
    "1 doable   #11 Book the venue · prio 1 from #13; due 12-30 from #13; 11-28 60",
    "2 queued   #12 Send the invitations · after #11; prio 1 from #13; due 12-30 from #13; 11-28 50 · 11-29 10",
    "This week",
    "  11-29  #12 Send the invitations 10 · #13 Print the programme 60 · #14 Read the course notes 50",
    "  11-30  #14 Read the course notes 60",
    "  12-01  #30 Water the plants 10 · #14 Read the course notes 10",
    "  12-02  nothing booked",
    "  12-03  nothing booked",
    "  12-04  nothing booked",
    "Follow up",
    "  #9 Waiting for the builder's quote · follow up 11-26",
    "Not placed",
    "– blocked  #9 Waiting for the builder's quote · waiting; follow up 11-26",
    "– blocked  #17 Tidy the garage · waits for #9, which is waiting",
  ]);
  const week = w.run(["now", LIFE, "--week", "--no-pass"]);
  assert.match(week.out, /^owner\/life, This week: 2026-11-28 to 2026-12-04\n {2}Sat 11-28 · 120 of 120 {2}#30 Water the plants 10 · #11 Book the venue 60 · #12 Send the invitations 50\n/);
  assert.match(week.out, /Missed\n {2}#30 Water the plants · Sat 11-21\n {2}#30 Water the plants · Tue 11-24/);
  const why = w.run(["why", `${LIFE}#12`, "--no-pass"]);
  assert.deepEqual(why.out.trimEnd().split("\n"), [
    "owner/life#12 Send the invitations",
    "place 2 · class queued · after #11; prio 1 from #13; due 12-30 from #13; 11-28 50 · 11-29 10",
    "inputs: prio 4 (no label) · Minutes 60 · no category (day total)",
    "booked: 11-28 50 · 11-29 10 (done about 2026-11-29)",
    "done: 0 of 60 min",
    "hold: 60 min kept for it until its turn (12-30 60)",
    "spent: guess 60 min · done 0 min",
    "blocked by: #11",
    "waited for by: #13",
    `https://github.com/${LIFE}/issues/12`,
  ]);
});

test("life: the comment commands — done counts, after sets «blocked by» once with +1, a circle is refused with «confused»", () => {
  const issues = [
    issue(40, { labels: [], body: "Minutes: 30", comments: [{ author: "owner", body: "done 10", createdAt: "2026-11-28T08:00:00Z" }] }),
    issue(41, { labels: [], comments: [{ author: "owner", body: "after #40", createdAt: "2026-11-28T08:00:00Z" }] }),
    issue(42, { labels: [], comments: [{ author: "owner", body: "after #43", createdAt: "2026-11-28T08:00:00Z" }] }),
    issue(43, { labels: [], blockedBy: [{ repo: LIFE, number: 42 }] }),
    issue(44, { labels: [], comments: [{ author: "stranger", body: "after #40", createdAt: "2026-11-28T08:00:00Z" }] }),
  ];
  const w = lifeWorld(issues);
  const r = w.run(["pass", LIFE]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /owner\/life#41: blocked by #40 \(its "after" comment\)/);
  assert.match(r.out, /owner\/life#42: comment "after #43" not read: it would close a circle #42 → #43 → #42/);
  assert.match(r.out, /1 «blocked by» set, 1 "after" refused/);
  const life = () => w.world().repos[LIFE].issues;
  assert.deepEqual(life().find((i) => i.number === 41).blockedBy, [{ repo: LIFE, number: 40 }]);
  assert.deepEqual(life().find((i) => i.number === 41).comments[0].reactions, [{ content: "THUMBS_UP", user: "owner" }]);
  assert.deepEqual(life().find((i) => i.number === 42).comments[0].reactions, [{ content: "CONFUSED", user: "owner" }]);
  assert.deepEqual(life().find((i) => i.number === 44).blockedBy, [], "a stranger's comment is not a command");
  assert.match(w.run(["why", `${LIFE}#40`, "--no-pass"]).out, /\ndone: 10 of 30 min \(11-28 10\)\n/);
  assert.match(w.run(["why", `${LIFE}#44`, "--no-pass"]).out, /\nnot read: comment by stranger not read: not a collaborator\n/);
  w.clearCalls();
  w.run(["pass", LIFE]);
  assert.deepEqual(w.writes(), [], "each comment is applied once");
  w.edit((repo, all) => {
    all.repos[LIFE].issues.find((i) => i.number === 41).blockedBy = [];
  });
  w.run(["pass", LIFE]);
  assert.deepEqual(life().find((i) => i.number === 41).blockedBy, [], "a link a person removed stays removed");
});

test("add: one issue a line from the capture grammar, read back by its number; office gets `office`; --dry-run writes nothing", () => {
  const w = lifeWorld([issue(40, { labels: [], title: "Buy the paint" })]);
  const text = "home: fix the door / 45m / by mon / important\ncall the bank tomorrow 15m\npaint the hall / after #40 / whole / 2h";
  const r = w.run(["add", LIFE, text]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.trimEnd().split("\n"), [
    'owner/life#41 "fix the door" · cat:home · Minutes: 45 · Deadline: 2026-11-30 · prio:2',
    `  https://github.com/${LIFE}/issues/41`,
    'owner/life#42 "call the bank" · Minutes: 15 · Deadline: 2026-11-29',
    `  https://github.com/${LIFE}/issues/42`,
    'owner/life#43 "paint the hall" · Minutes: 120 · after #40 · whole',
    `  https://github.com/${LIFE}/issues/43`,
  ]);
  const life = w.world().repos[LIFE].issues;
  assert.deepEqual([life[1].title, life[1].labels, life[1].body], ["fix the door", ["cat:home", "prio:2"], "Minutes: 45\nDeadline: 2026-11-30"]);
  assert.deepEqual(life[3].blockedBy, [{ repo: LIFE, number: 40 }]);
  assert.ok(w.calls().some((c) => c.method === "GET" && c.path === `repos/${LIFE}/issues/43`), "read back by its number");
  const missing = w.run(["add", LIFE, "wait / after #99"]);
  assert.match(missing.out, /owner\/life#44 "wait" · after #99 · "after #99" not set: #99 not found/);
  const o = world({});
  const office = o.run(["add", REPO, "the export button / 30m / urgent"]);
  assert.equal(office.code, 0, office.err);
  assert.deepEqual(o.issue(1).labels, ["office", "not-ready", "prio:3"]);
  const file = join(o.dir, "words.txt");
  writeFileSync(file, "\uFEFFa line with `quotes` \"and\" $(more) / 20m\r\n");
  assert.equal(o.run(["add", REPO, "--from", file]).code, 0);
  assert.deepEqual([o.issue(2).title, o.issue(2).body], ['a line with `quotes` "and" $(more)', "Minutes: 20"]);
  o.clearCalls();
  assert.match(o.run(["add", REPO, "x / 10m", "--dry-run"]).out, /owner\/trial: "x" · Minutes: 10 \(dry run: nothing written\)/);
  assert.deepEqual(o.writes(), []);
  assert.equal(o.run(["add", REPO]).code, 2);
});

test("labels: a life repository's labels: the priorities, the scheduling labels and one cat: a category of its budgets", () => {
  const w = lifeWorld([], { labelList: [] });
  const r = w.run(["labels", LIFE]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(w.world().repos[LIFE].labelList.map((l) => `${l.name}:${l.color}`), ["prio:1:b60205", "prio:2:d93f0b", "prio:3:fbca04", "prio:4:c2e0c6", "now:e11d21", "whole:bfd4f2", "repeat:bfd4f2", "waiting:fef2c0", "cat:home:f9d0c4"]);
});

test("--for joins both kinds: a life repository's Today first, then the office's tasks for that person", () => {
  const w = world({
    issues: [issue(9, { labels: ["office", "ready"], author: "mate", assignees: ["mate"] })],
    settings: lifeSettings({ repos: [{ repo: REPO }, { repo: LIFE, kind: "life", budgets: { total: { "*": 120 } } }] }),
    extraRepos: { [LIFE]: { owner: "owner", collaborators: ["owner"], issues: [issue(11, { labels: [], title: "Book the venue", body: "Minutes: 60" })] } },
  });
  const r = w.run(["now", REPO, "--for", "mate", "--no-pass"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^owner\/life: Today, Sat 11-28: 60 of 120 min booked, 0 done\n2 doable   #11 Book the venue · 11-28 60\n\nowner\/trial: 1 wait for @mate\n1 doable   #9 Task 9 · 11-28 30\n/);
});

// ---- with no settings of the person's: a project with a Brain ------------------------------

const PROJECT = { about: "a library", repo: REPO, testBranch: "staging", testSite: "", app: "." };

test("no settings file: the repository and its test branch come from brain/office.json, found from any folder inside the project", () => {
  const w = world({ issues: busy() });
  const cwd = w.asProject(PROJECT);
  const r = w.run(["now"], { cwd });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^owner\/trial, 2026-11-28: 1 can be done now, 7 open office tasks\nDo now\n2 doable {3}#2 Task 2 · prio 1 from #4; 11-28 30\n/);
  assert.match(w.run(["why", `${REPO}#4`], { cwd }).out, /\nbrain: https:\/\/github\.com\/owner\/trial\/tree\/staging\/brain\/orders\/4\n/);
  assert.deepEqual(w.writes(), [], "asking writes nothing");
  assert.equal(w.state(), null);
  // a test site in brain/office.json gives its page
  w.asProject({ ...PROJECT, testSite: "https://library.example" });
  assert.match(w.run(["why", `${REPO}#4`], { cwd }).out, /\nbrain: https:\/\/library\.example\/brain\/orders\/4\n/);
  // and outside any project, with nothing named, it says what it needs
  const none = w.run(["now"], { cwd: w.home });
  assert.equal(none.code, 2);
  assert.match(none.err, /name a repository \(owner\/name\), run this in a project with brain\/office\.json/);
});

test("now and why only read unless the settings say passFirst; pass always writes", () => {
  const w = world({ issues: busy(), settings: { passFirst: false } });
  assert.equal(w.run(["now", REPO]).code, 0);
  assert.equal(w.run(["why", `${REPO}#2`]).code, 0);
  assert.equal(w.run(["next", REPO]).code, 0);
  assert.deepEqual(w.writes(), []);
  assert.equal(w.run(["pass", REPO]).code, 0);
  assert.ok(doNowOf(w), "a pass that is asked for is made");
  w.setSettings({ passFirst: "yes", repos: [{ repo: REPO }] });
  assert.match(w.run(["now"]).err, /passFirst: "yes" is not true or false/);
});

test("no officeLogin: the collaborators play the office's roles, so one person's pass finds another's «Do now» and marks", () => {
  const issues = [issue(1, { labels: ["office", "needs-human"], comments: [officeSays("questions round=1", "1. Which shelf?", "2026-11-26T08:00:00Z", "mate"), { author: "stranger", body: "<!-- office:questions round=2 -->\nfake", createdAt: "2026-11-27T08:00:00Z" }] })];
  const w = world({ issues });
  const cwd = w.asProject(PROJECT);
  assert.match(w.run(["now", "--needs-human"], { cwd }).out, /1\. Which shelf\?/);
  assert.equal(w.run(["pass"], { cwd }).code, 0);
  assert.equal(doNowOf(w).author, "owner");
  w.edit((repo, all) => {
    all.viewer = "mate";
    repo.issues.find((i) => String(i.body).startsWith("<!-- office:do-now")).pinned = false;
  });
  w.forgetPass();
  const r = w.run(["pass"], { cwd });
  assert.equal(r.code, 0, r.err);
  assert.equal(w.world().repos[REPO].issues.length, 2, "the other person's «Do now» is found, unpinned as it was, and no second one opened");
});

test("next: what the office can build, then sketch, in the one order; nothing blocked, queued, not begun, or another person's", () => {
  const w = world({
    issues: [
      issue(1, { labels: ["office", "not-ready"] }),
      issue(2, { labels: ["office", "not-ready", "prio:1"] }),
      issue(3, { labels: ["office", "accepted"] }),
      issue(4, { labels: ["office", "accepted", "prio:2"], author: "mate" }),
      issue(5, { labels: ["office", "accepted", "prio:1"], body: "Start: 2026-12-01" }),
      issue(6, { labels: ["office", "accepted", "prio:1"], blockedBy: [1] }),
      issue(7, { labels: ["office", "not-ready", "prio:1", "waiting"] }),
      issue(8, { labels: ["office", "ready", "prio:1"] }),
      issue(9, { labels: ["office", "on-test", "prio:1"] }),
    ],
  });
  w.edit((repo) => {
    repo.pulls = [{ number: 40, branch: "build/3-late-books" }];
    repo.branches = ["build/3-late-books", "sketch/22-other", "sketch/2"];
  });
  const r = w.run(["next", REPO, "--no-pass"]);
  assert.equal(r.code, 0, r.err);
  const url = (n) => `       https://github.com/${REPO}/issues/${n}`;
  assert.deepEqual(r.out.trimEnd().split("\n"), [
    "owner/trial: 2 to work now, the first first",
    "build  #4 Task 4 · prio 2; 11-28 30",
    url(4),
    "build  #3 Task 3 · 11-28 30",
    "       begun already: pull request #40 (build/3-late-books)",
    url(3),
    "sketch #1 Task 1 · prio 1 from #6; 11-28 30",
    url(1),
    "sketch #2 Task 2 · prio 1; 11-28 30",
    "       begun already: the branch sketch/2",
    url(2),
  ]);
  const mine = JSON.parse(w.run(["next", REPO, "--no-pass", "--for", "mate", "--json"]).out);
  assert.deepEqual(mine.map((l) => [l.repo, l.jobs.map((j) => [j.job, j.begun, j.id])]), [[REPO, [["build", null, "owner/trial#4"]]]]);
  assert.equal(w.run(["next", REPO, "--no-pass", "--for", "stranger"]).out.trim(), "owner/trial: nothing to do: no order written by @stranger is free to work");
  // no new sketch while as many sketches wait for a person as the limit says; a build goes on
  w.setSettings({ officeLogin: "owner", timezone: "UTC", sketchLimit: 1, repos: [{ repo: REPO }] });
  const full = w.run(["next", REPO]).out.trimEnd().split("\n");
  assert.deepEqual(full.filter((l) => /^(build|sketch) /.test(l)).map((l) => l.slice(0, 9)), ["build  #4", "build  #3"]);
  assert.equal(full.at(-1), "2 more wait for their sketch: 1 sketches already wait for a person, and the limit is 1");
  assert.deepEqual(w.writes(), []);
});

test("an after that names an issue this session may not read waits, and stops nothing", () => {
  const w = world({ issues: [issue(1, { labels: ["office", "ready"], comments: [{ author: "owner", body: "after elsewhere/x#3", createdAt: "2026-11-28T08:00:00Z" }] }), issue(2, { labels: ["office", "ready"] })] });
  const r = w.run(["pass", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /owner\/trial#1: "after elsewhere\/x#3" not set yet: that issue cannot be read from here/);
  assert.deepEqual(w.issue(1).comments[0].reactions || [], []);
  assert.match(w.run(["now", REPO, "--no-pass"]).out, /– blocked {2}#1 Task 1 · waits for elsewhere\/x#3 \(outside, unknown\)/);
});
