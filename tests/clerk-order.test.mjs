// order.mjs on its own: plain issues, settings, a day and a clock in; the
// lines and the booked days out. No gh, no files, no clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { closesCircle, isOffice, minPiece, officeLogins, order, readLine } from "../skills/brain/clerk/order.mjs";

const LIFE = "owner/life";
const OFFICE = "owner/trial";
const TODAY = "2026-12-07"; // a Monday

let made = 0;
function issue(number, f = {}) {
  made += 1;
  const repo = f.repo || LIFE;
  return {
    repo,
    id: `I_${repo}_${number}`,
    number,
    title: f.title || `Task ${number}`,
    body: f.body || "",
    url: `https://github.com/${repo}/issues/${number}`,
    createdAt: f.created || `2026-11-01T08:${String(number % 60).padStart(2, "0")}:00Z`,
    author: { login: f.author || "owner" },
    labels: f.labels || (repo === OFFICE ? ["office"] : []),
    milestone: f.milestone || null,
    assignees: (f.assignees || []).map((login) => ({ login })),
    comments: {
      totalCount: (f.comments || []).length,
      nodes: (f.comments || []).map((c, i) => ({
        id: `IC_${number}_${i}`,
        databaseId: number * 100 + i,
        author: { login: c.author || "owner" },
        authorAssociation: c.association || "OWNER",
        body: c.body,
        createdAt: c.at || `${TODAY}T07:00:00Z`,
        reactions: { nodes: (c.reactions || []).map((r) => ({ content: r.content, user: { login: r.user } })) },
      })),
    },
    blockedBy: { nodes: (f.blockedBy || []).map((b) => (typeof b === "number" ? { id: `I_${repo}_${b}`, number: b, state: "OPEN", repository: { nameWithOwner: repo } } : b)) },
    issueDependenciesSummary: { totalBlockedBy: f.total != null ? f.total : (f.blockedBy || []).length },
    timelineItems: { nodes: (f.events || []).map(([type, label, at]) => ({ __typename: type === "+" ? "LabeledEvent" : "UnlabeledEvent", label: { name: label }, createdAt: at, actor: { login: "owner" } })) },
    ...(f.stage ? { stage: f.stage } : {}),
    ...(f.afterChecks ? { afterChecks: f.afterChecks } : {}),
  };
}
const lines = (body) => Object.entries(body).map(([k, v]) => `${k}: ${v}`).join("\n");
const life = (budgets, extra = {}) => ({ timezone: "UTC", officeLogin: "office-bot", repos: [{ repo: LIFE, kind: "life", budgets }], ...extra });
const office = (extra = {}) => ({ timezone: "UTC", officeLogin: "office-bot", repos: [{ repo: OFFICE, kind: "office" }], ...extra });
const run = (issues, settings, { today = TODAY, clock = "07:00" } = {}) => order(issues, settings, today, clock);
const of = (r, n) => r.tasks.find((t) => t.number === n);
const days = (r, n) => of(r, n).days.map((d) => `${d.day.slice(5)} ${d.minutes}`).join(" · ");
const each = (budget) => life({ total: { "*": budget } });
const local = (text) => text.replace(/owner\/(life|trial)#/g, "#");

test("1. the limits: the minimum piece and the automatic day cap", () => {
  assert.deepEqual([minPiece(30), minPiece(120), minPiece(2), minPiece(60), minPiece(115)], [10, 25, 2, 15, 25]);
  const r = run([issue(1, { body: "Minutes: 30" }), issue(2, { body: "Minutes: 120" }), issue(3, { body: "Minutes: 2" })], each(1440));
  assert.equal(days(r, 1), "12-07 30");
  assert.equal(days(r, 2), "12-07 60 · 12-08 60");
  assert.equal(days(r, 3), "12-07 2");
});

test("2-3. 120 minutes with no dates split 60 · 60; 115 with Per day 40 make 40 · 40 · 35", () => {
  assert.equal(days(run([issue(1, { body: "Minutes: 120" })], each(240)), 1), "12-07 60 · 12-08 60");
  assert.equal(days(run([issue(1, { body: "Minutes: 115\nPer day: 40" })], each(240)), 1), "12-07 40 · 12-08 40 · 12-09 35");
});

test("4. urgent work beats a far-deadline important task, which is still booked by its deadline", () => {
  const r = run([issue(1, { body: "Minutes: 60\nDeadline: 2027-02-05", labels: ["prio:2"] }), issue(2, { body: "Minutes: 60", labels: ["prio:1"] })], each(60));
  assert.deepEqual(r.tasks.map((t) => [t.number, t.place]), [[2, 1], [1, 2]]);
  assert.equal(days(r, 2), "12-07 60");
  assert.equal(days(r, 1), "12-08 60");
});

test("5. a hard deadline keeps the last block before it: earlier work without a deadline does not take it", () => {
  const r = run(
    [
      issue(1, { body: "Minutes: 120\nStart: 2026-12-07\nDeadline: 2026-12-07" }),
      issue(2, { body: "Minutes: 120\nStart: 2026-12-08\nDeadline: 2026-12-08" }),
      issue(3, { body: "Minutes: 240\nDeadline: 2026-12-10" }),
      issue(4, { body: "Minutes: 240", labels: ["prio:1"] }),
    ],
    each(120),
  );
  assert.equal(days(r, 3), "12-09 120 · 12-10 120");
  assert.equal(days(r, 4), "12-11 60 · 12-12 60 · 12-13 60 · 12-14 60");
  assert.equal(of(r, 1).reason, "fixed 12-07; 120 min");
  assert.equal(of(r, 2).reason, "fixed 12-08; 120 min", "a fixed day still to come is booked on its day");
});

test("a future start, a future fixed day and a repeat that begins later all keep their place and get their days", () => {
  const r = run(
    [
      issue(1, { body: "Minutes: 60\nStart: 2026-12-10" }),
      issue(2, { body: "Minutes: 30\nStart: 2026-12-12\nDeadline: 2026-12-12" }),
      issue(3, { body: "Minutes: 20\nRepeat: mon wed\nFrom: 2026-12-09", labels: ["repeat"] }),
    ],
    each(120),
  );
  assert.deepEqual(r.lines, ["1 doable   fixed 12-12; 30 min", "2 doable   starts 12-10; 12-10 60", "3 doable   repeats mon wed; next 12-09 20"]);
  assert.equal(days(r, 3).split(" · ")[0], "12-09 20");
  assert.ok(r.tasks.every((t) => t.place && t.class === "doable"));
});

test("6, 12. three worked examples, line by line: a chain, a circle, a deadline that cannot be met", () => {
  const chain = run(
    [
      issue(11, { body: "Minutes: 60" }),
      issue(12, { body: "Minutes: 60", blockedBy: [11] }),
      issue(13, { body: "Minutes: 60\nDeadline: 2026-12-30", labels: ["prio:1"], blockedBy: [12] }),
      issue(14, { body: "Minutes: 120", labels: ["prio:2"] }),
    ],
    each(120),
  );
  assert.deepEqual(chain.lines, [
    "1 doable   prio 1 from #13; due 12-30 from #13; 12-07 60",
    "2 queued   after #11; prio 1 from #13; due 12-30 from #13; 12-07 60",
    "3 queued   after #12; prio 1; due 12-30; 12-08 60",
    "4 doable   prio 2; 12-08 60 · 12-09 60",
  ]);
  const circle = run([issue(5, { body: "Minutes: 30", blockedBy: [6] }), issue(6, { body: "Minutes: 30", blockedBy: [5] }), issue(7, { body: "Minutes: 120", blockedBy: [5] }), issue(8, { body: "Minutes: 30" })], each(120));
  // nothing is dropped: each of the circle's two tasks has its line
  assert.deepEqual(circle.lines, ["1 doable   12-07 30", "– blocked  waits for #5, which is in a circle", "– circle   #5 → #6 → #5", "– circle   #5 → #6 → #5"]);
  assert.deepEqual(circle.circles.map((c) => local(c.words)), ["#5 and #6 wait for each other: #5 → #6 → #5. Remove one of the two «blocked by» links."]);
  const late_ = [issue(20, { body: "Minutes: 300\nDeadline: 2026-12-08", labels: ["prio:2"] }), issue(21, { body: "Minutes: 60", labels: ["prio:1"] })];
  const r = run(late_, each(100));
  assert.deepEqual(r.lines, ["1 doable   prio 1; 12-07 60", "2 doable   prio 2; at risk: needs 300 min before 12-08, has 140"]);
  assert.deepEqual(of(r, 20).hold, { needed: 300, found: 200, released: true, because: null, days: [{ day: "2026-12-07", minutes: 100 }, { day: "2026-12-08", minutes: 100 }] });
  assert.equal(of(r, 20).days.length, 0);
  const late = run(late_, each(100), { clock: "18:00" });
  assert.deepEqual(late.lines, ["1 doable   prio 1; 12-07 28 · 12-08 32", "2 doable   prio 2; at risk: needs 300 min before 12-08, has 68"]);
});

test("7. a successor starts on its blocker's last booked day or later, after it in that day's list", () => {
  const r = run([issue(1, { body: "Minutes: 90" }), issue(2, { body: "Minutes: 30", blockedBy: [1] })], each(120));
  assert.equal(days(r, 1), "12-07 60 · 12-08 30");
  assert.equal(days(r, 2), "12-08 30");
  assert.deepEqual(r.pools[`life:${LIFE}`].days[1].tasks.map((x) => x.id), [`${LIFE}#1`, `${LIFE}#2`]);
});

test("8. now stays today and never rolls forward; on a later day it counts as its prio", () => {
  const set = [["+", "now", `${TODAY}T06:00:00Z`]];
  const tasks = [issue(1, { body: "Minutes: 60\nStart: 2026-12-07\nDeadline: 2026-12-07" }), issue(2, { body: "Minutes: 90", labels: ["now", "prio:2"], events: set })];
  const r = run(tasks, each(100));
  assert.equal(of(r, 2).reason, "now: needs 90 min, today has 40 free");
  assert.equal(of(r, 2).days.length, 0);
  assert.equal(of(r, 2).place, 1);
  const fits = run([issue(2, { body: "Minutes: 45", labels: ["now"], events: set })], each(100));
  assert.equal(fits.lines[0], "1 doable   now; 45 min today");
  assert.deepEqual([fits.tasks[0].due, fits.tasks[0].inputs.deadline], [TODAY, null], "now counts as due today; the issue itself names no deadline");
  const next = run(tasks, each(100), { today: "2026-12-08" });
  assert.equal(of(next, 2).reason, "now was set on 12-07; set it again; prio 2; 12-08 60 · 12-09 30");
});

test("9. an expired fixed day gives its reason and no days", () => {
  const r = run([issue(1, { body: "Minutes: 30\nStart: 2026-12-06\nDeadline: 2026-12-06" })], each(120));
  assert.equal(r.lines[0], "1 doable   the fixed day 12-06 has passed; change the date");
  assert.equal(of(r, 1).days.length, 0);
});

test("10. a repeat counts only its chosen weekdays, from From to Until, never before today", () => {
  const r = run([issue(1, { body: "Minutes: 20\nRepeat: mon wed\nFrom: 2026-12-01\nUntil: 2026-12-20", labels: ["repeat"] })], each(120));
  assert.equal(days(r, 1), "12-07 20 · 12-09 20 · 12-14 20 · 12-16 20");
  assert.equal(of(r, 1).reason, "repeats mon wed; next 12-07 20");
  assert.deepEqual(of(r, 1).missed, ["2026-12-02"]);
  const skipped = run([issue(1, { body: "Minutes: 20\nRepeat: daily\nFrom: 2026-12-01", labels: ["repeat"], comments: [{ body: "skip 12-08" }, { body: "done 2026-12-06" }] })], each(120));
  assert.ok(!of(skipped, 1).days.some((d) => d.day === "2026-12-08"));
  assert.deepEqual(of(skipped, 1).missed, ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
});

test("11. circles: a two-task circle and a self-loop, each named; whatever waits for them is blocked with «–»", () => {
  const r = run([issue(1, { blockedBy: [2] }), issue(2, { blockedBy: [1] }), issue(3, { blockedBy: [3] }), issue(4, { blockedBy: [3] }), issue(5, { blockedBy: [4] })], each(120));
  assert.deepEqual(r.circles.map((c) => local(c.words)), ["#1 and #2 wait for each other: #1 → #2 → #1. Remove one of the two «blocked by» links.", "#3 waits for itself: #3 → #3. Remove its «blocked by» link to itself."]);
  assert.deepEqual(r.lines, ["– blocked  waits for #3, which is in a circle", "– blocked  waits for #4, which is blocked", "– circle   #1 → #2 → #1", "– circle   #1 → #2 → #1", "– circle   #3 → #3"]);
  assert.equal(r.tasks.length, 5);
});

test("11. every date conflict, with its words; whatever waits for one is blocked", () => {
  const ms = (start, due) => ({ title: "MVP 1", dueOn: due ? `${due}T08:00:00Z` : null, description: start ? `The first step.\nStart: ${start}` : "" });
  const r = run(
    [
      issue(14, { body: lines({ Start: "2026-12-10", Deadline: "2026-12-08" }) }),
      issue(20, { body: lines({ Start: "2026-12-10" }) }),
      issue(21, { body: lines({ Deadline: "2026-12-08" }), blockedBy: [20] }),
      issue(22, { body: lines({ Start: "2026-11-28" }), milestone: ms("2026-12-01", "2026-12-20") }),
      issue(23, { body: lines({ Deadline: "2026-12-24" }), milestone: ms("2026-12-01", "2026-12-20") }),
      issue(24, { milestone: ms("2026-12-10", "2026-12-01") }),
      issue(30, { body: lines({ Repeat: "mon" }), labels: ["repeat"] }),
      issue(31, { body: lines({ Repeat: "often", From: "2026-12-01" }), labels: ["repeat"] }),
      issue(32, { body: lines({ Repeat: "mon", From: "2026-12-10", Until: "2026-12-01" }), labels: ["repeat"] }),
      issue(33, { body: lines({ Repeat: "sat mon wed", From: "2026-12-10", Until: "2026-12-11" }), labels: ["repeat"] }),
      issue(34, { body: lines({ Repeat: "mon", From: "2026-12-01", Deadline: "2026-12-30" }), labels: ["repeat"] }),
      issue(35, { body: lines({ Repeat: "mon", From: "2026-12-01" }), labels: ["repeat", "waiting"] }),
      issue(36, { body: lines({ Repeat: "mon", From: "2026-12-01" }), labels: ["repeat", "now"], events: [["+", "now", `${TODAY}T06:00:00Z`]] }),
      issue(37, { body: lines({ Deadline: "2026-12-09" }), labels: ["now"], events: [["+", "now", `${TODAY}T06:00:00Z`]] }),
      issue(40, { body: lines({ Repeat: "mon", From: "2026-12-01" }), labels: ["repeat"] }),
      issue(41, { blockedBy: [40] }),
      issue(42, { body: lines({ Repeat: "tue", From: "2026-12-01" }), labels: ["repeat"], blockedBy: [43] }),
      issue(43),
      issue(50, { body: lines({ Minutes: 60, "Per day": 30 }), labels: ["whole"] }),
      issue(51, { body: lines({ Minutes: 60, "Per day": 30, Start: "2026-12-09", Deadline: "2026-12-09" }) }),
      issue(52, { body: lines({ Minutes: 60, "Per day": 30, Repeat: "mon", From: "2026-12-01" }), labels: ["repeat"] }),
      issue(60, { blockedBy: [14] }),
    ],
    each(240),
  );
  const words = r.conflicts.map((c) => local(c.words));
  assert.deepEqual(words, [
    "#14 cannot start on 2026-12-10 (its Start) and be done by 2026-12-08 (its Deadline). Change one of the dates.",
    "#20 cannot start on 2026-12-10 (its Start) and still let #21 be done by 2026-12-08 (its Deadline). Change one of the dates.",
    '#22 is outside its milestone "MVP 1" (2026-12-01 to 2026-12-20): its Start is 2026-11-28. Change the date or the milestone.',
    '#23 is outside its milestone "MVP 1" (2026-12-01 to 2026-12-20): its Deadline is 2026-12-24. Change the date or the milestone.',
    'The milestone "MVP 1" starts on 2026-12-10, after its due date 2026-12-01. Change one of its dates.',
    "Repeat: needs a From: line with its first day.",
    "Repeat: needs daily, or days from sun mon tue wed thu fri sat.",
    "Repeat: From 2026-12-10 is after Until 2026-12-01. Change one of the dates.",
    "Repeat: no sat, mon or wed between 2026-12-10 and 2026-12-11. Change the days or the dates.",
    "A repeating task has no Deadline; use Until.",
    "A repeating task cannot be waiting; use skip for the days it waits.",
    "now does not work on a repeating task.",
    "now means today; remove the Start or Deadline of 2026-12-09, or remove now.",
    "#41 cannot wait for #40, which repeats. Remove the link.",
    "#42 repeats, so it cannot wait for #43. Remove the link, or set its From:.",
    "#50 cannot be split (whole), but Per day 30 is below Minutes 60. Change one of them.",
    "#51 cannot be split (one day), but Per day 30 is below Minutes 60. Change one of them.",
    "#52 cannot be split (repeats), but Per day 30 is below Minutes 60. Change one of them.",
  ]);
  assert.deepEqual(r.conflicts[1].ids, [`${LIFE}#20`, `${LIFE}#21`]);
  assert.equal(of(r, 20).reason, "starts 12-10, but #21 is due 12-08");
  assert.equal(of(r, 21).reason, "due 12-08, but #20, which it waits for, starts 12-10");
  assert.equal(of(r, 32).reason, "Repeat: From 12-10 is after Until 12-01");
  assert.equal(of(r, 60).line, "– blocked  waits for #14, which is in a date conflict");
  assert.equal(of(r, 43).class, "conflict");
  assert.ok(r.tasks.filter((t) => t.class === "conflict").every((t) => t.place === null && t.days.length === 0));
});

test("an office repository: classes by stage, one pool a person at 240 minutes, not-yet is a reason", () => {
  const r = run(
    [
      issue(1, { repo: OFFICE, stage: "proposed" }),
      issue(2, { repo: OFFICE, stage: "needs-human" }),
      issue(3, { repo: OFFICE, stage: "ready", body: "Minutes: 200" }),
      issue(4, { repo: OFFICE, stage: "accepted", body: "Minutes: 200" }),
      issue(5, { repo: OFFICE, stage: "not-ready", body: "Minutes: 60\nStart: 2026-12-09" }),
      issue(6, { repo: OFFICE, stage: "ready", body: "Minutes: 100", assignees: ["mate"] }),
      issue(7, { repo: OFFICE, labels: ["office", "prio:1"] }),
      issue(8, { repo: OFFICE, labels: ["office", "ready", "accepted"], events: [["+", "ready", "2026-12-01T08:00:00Z"], ["+", "accepted", "2026-12-02T08:00:00Z"]] }),
      issue(9, { repo: OFFICE, labels: ["ready"] }),
    ],
    office(),
  );
  const cls = Object.fromEntries(r.tasks.map((t) => [t.number, t.class]));
  assert.deepEqual(cls, { 1: "waiting-person", 2: "waiting-person", 3: "doable", 4: "building", 5: "office", 6: "doable", 7: "office", 8: "building" });
  assert.equal(of(r, 1).reason, "waits for a person (proposed)");
  assert.equal(of(r, 5).reason, "starts 12-09; 12-09 60");
  assert.equal(days(r, 3), "12-07 60 · 12-08 60 · 12-09 60 · 12-10 20");
  assert.equal(of(r, 6).pool, "person:mate");
  assert.equal(r.pools["person:"].days[0].capacity, 240);
});

test("blockers: outside the list, unreadable, closed; a waiting task is blocked and so is what waits for it", () => {
  const r = run(
    [
      issue(1, { blockedBy: [{ id: "X", number: 4, state: "OPEN", repository: { nameWithOwner: "org/other" } }] }),
      issue(2, { total: 1 }),
      issue(3, { blockedBy: [{ id: "Y", number: 5, state: "CLOSED", repository: { nameWithOwner: "org/other" } }] }),
      issue(9, { labels: ["waiting"], body: "Follow-up: 2026-12-05" }),
      issue(10, { labels: ["waiting"] }),
      issue(17, { blockedBy: [9] }),
    ],
    each(120),
  );
  assert.deepEqual(r.lines, [
    "1 doable   12-07 30",
    "– blocked  waits for org/other#4 (outside)",
    "– blocked  waits for an issue it cannot read (outside, unknown)",
    "– blocked  waiting; follow up 12-05",
    "– blocked  waiting; no follow-up date",
    "– blocked  waits for #9, which is waiting",
  ]);
  assert.equal(of(r, 9).followUpDue, true);
});

test("inheritance passes priority and deadline down a chain; overdue work is listed first, with no days", () => {
  const r = run([issue(1, { body: "Deadline: 2026-12-01" }), issue(2, { blockedBy: [1] }), issue(3, { blockedBy: [2] }), issue(4, { labels: ["prio:1"], body: "Deadline: 2026-12-20" }), issue(5, { body: "Deadline: 2026-11-20" })], each(120));
  assert.deepEqual(r.lines, ["1 doable   deadline passed 11-20", "2 doable   deadline passed 12-01", "3 doable   prio 1; due 12-20; 12-07 30", "4 queued   waiting for #1 to be booked", "5 queued   waiting for #2 to be booked"]);
});

test("13-14. a short hold is let go and its task is at risk; a hold obeys Per day", () => {
  const r = run([issue(1, { body: "Minutes: 120\nPer day: 30\nDeadline: 2026-12-09" }), issue(2, { body: "Minutes: 60", labels: ["prio:1"] })], each(240));
  assert.deepEqual(of(r, 1).hold, { needed: 120, found: 90, released: true, because: null, days: ["2026-12-07", "2026-12-08", "2026-12-09"].map((day) => ({ day, minutes: 30 })) });
  assert.equal(of(r, 1).reason, "at risk: needs 120 min before 12-09, has 90");
  assert.equal(days(r, 2), "12-07 60");
});

test("holds go as late as possible, what waits for a task first, sharing that task's first held day", () => {
  const r = run(
    [
      issue(11, { body: "Minutes: 60" }),
      issue(12, { body: "Minutes: 60", blockedBy: [11] }),
      issue(13, { body: "Minutes: 60\nDeadline: 2026-12-30", labels: ["prio:1"], blockedBy: [12] }),
      issue(14, { body: "Minutes: 120", labels: ["prio:2"] }),
    ],
    each(120),
  );
  assert.deepEqual([13, 12, 11].map((n) => of(r, n).hold.days), [[{ day: "2026-12-30", minutes: 60 }], [{ day: "2026-12-30", minutes: 60 }], [{ day: "2026-12-29", minutes: 60 }]]);
  assert.equal(of(r, 14).hold, null, "no deadline, no hold");
});

test("done N on a repeat leaves the rest of that day's occurrence; a fixed day that does not fit whole books nothing", () => {
  const r = run(
    [
      issue(1, { body: "Minutes: 20\nRepeat: daily\nFrom: 2026-12-01", labels: ["repeat"], comments: [{ body: "done 15" }] }),
      issue(2, { body: "Minutes: 100\nStart: 2026-12-08\nDeadline: 2026-12-08" }),
      issue(3, { body: "Minutes: 60\nStart: 2026-12-08\nDeadline: 2026-12-08", labels: ["prio:1"] }),
    ],
    each(120),
  );
  assert.deepEqual(of(r, 1).days.slice(0, 2).map((d) => `${d.day.slice(5)} ${d.minutes}`), ["12-07 5", "12-08 20"]);
  assert.deepEqual(of(r, 1).doneByDay, [{ day: TODAY, minutes: 15 }]);
  assert.equal(of(r, 3).reason, "prio 1; fixed 12-08; 60 min");
  assert.equal(of(r, 2).reason, "no room on 12-08: needs 100, free 60");
  assert.equal(of(r, 2).days.length, 0);
});

test("15. a whole task with no dates is booked on the first day that fits all of it", () => {
  const r = run([issue(1, { body: "Minutes: 60\nStart: 2026-12-07\nDeadline: 2026-12-07" }), issue(2, { body: "Minutes: 90", labels: ["whole"] })], each(100));
  assert.equal(days(r, 2), "12-08 90");
});

test("16. the neighbour rule: a short urgent task takes less of a day so that a long whole task still fits it", () => {
  const r = run([issue(1, { body: "Minutes: 80", labels: ["prio:1"] }), issue(2, { body: "Minutes: 90", labels: ["whole", "prio:2"] })], each(120));
  assert.equal(days(r, 1), "12-07 30 · 12-08 50");
  assert.equal(days(r, 2), "12-07 90");
  assert.equal(of(r, 1).reason, "prio 1; 12-07 30 · 12-08 50; kept room on 12-07 for #2 (whole)");
});

test("17. moving holds: booked in held room when every hold can be placed again, and not otherwise", () => {
  // #3 (whole, due 12-09) holds 12-09. #2 is a fixed day on 12-09 that waits for #1 (done), so it
  // is booked in its turn, where only held room is left: kept when #3's hold can move to 12-08.
  const tasks = (full) => [
    issue(1, { body: "Minutes: 10", comments: [{ body: "done", at: "2026-12-06T07:00:00Z" }] }),
    issue(2, { body: "Minutes: 60\nStart: 2026-12-09\nDeadline: 2026-12-09", labels: ["prio:1"], blockedBy: [1] }),
    issue(3, { body: "Minutes: 60\nDeadline: 2026-12-09", labels: ["whole"] }),
    ...(full ? [issue(4, { body: "Minutes: 60\nStart: 2026-12-07\nDeadline: 2026-12-07" }), issue(5, { body: "Minutes: 60\nStart: 2026-12-08\nDeadline: 2026-12-08" })] : []),
  ];
  const moved = run(tasks(false), each(60));
  assert.equal(of(moved, 2).reason, "after #1; prio 1; fixed 12-09; 60 min");
  assert.equal(days(moved, 3), "12-07 60");
  const stuck = run(tasks(true), each(60));
  assert.equal(of(stuck, 2).days.length, 0);
  assert.equal(of(stuck, 2).reason, "prio 1; no room on 12-09: needs 60, free 0");
  assert.equal(days(stuck, 3), "12-09 60");
});

test("18. today's capacity at 18:00 is the share of the day left, or the budget less today's done minutes", () => {
  const r = run([issue(1, { body: "Minutes: 300" })], each(100), { clock: "18:00" });
  assert.equal(r.pools[`life:${LIFE}`].days[0].capacity, 28);
  const done = run([issue(1, { body: "Minutes: 300", comments: [{ body: "done 80" }] })], each(100), { clock: "12:00" });
  assert.equal(done.pools[`life:${LIFE}`].days[0].capacity, 20);
  assert.equal(run([issue(1)], each(100), { clock: "23:00" }).pools[`life:${LIFE}`].days[0].capacity, 0);
  assert.equal(run([issue(1)], each(100), { clock: "06:00" }).pools[`life:${LIFE}`].days[0].capacity, 100);
});

test("19. done: clamped to the minutes, a future day refused, a day outside the repeat refused, a stranger not read", () => {
  const r = run(
    [
      issue(1, { body: "Minutes: 60", comments: [{ body: "done 45 2026-12-05" }, { body: "done 30" }] }),
      issue(2, { body: "Minutes: 60", comments: [{ body: "done 30 2026-12-09" }, { body: "Done abc" }, { body: "done 20", author: "visitor", association: "NONE" }] }),
      issue(3, { body: "Minutes: 20\nRepeat: mon\nFrom: 2026-11-01", labels: ["repeat"], comments: [{ body: "done 2026-12-02" }, { body: "skip" }] }),
      issue(4, { body: "Minutes: 200", comments: [{ body: "done" }] }),
      issue(5, { body: "Minutes: 2000\nPer day: lots" }),
      issue(6, { comments: [{ body: "skip" }, { body: "later" }] }),
    ],
    each(240),
  );
  assert.equal(of(r, 1).reason, "all minutes done; close it");
  assert.deepEqual(of(r, 1).doneByDay, [{ day: "2026-12-05", minutes: 45 }, { day: "2026-12-07", minutes: 15 }]);
  assert.deepEqual(of(r, 2).notRead, ["comment by visitor not read: not a collaborator", 'comment "done 30 2026-12-09" not read: 12-09 is in the future', 'comment "Done abc" not read']);
  assert.deepEqual(of(r, 3).notRead, ['comment "done 2026-12-02" not read: 12-02 is not a day of this repeat']);
  assert.ok(!of(r, 3).days.some((d) => d.day === TODAY), "today's occurrence was skipped");
  assert.equal(of(r, 4).reason, "all minutes done; close it");
  assert.deepEqual(of(r, 5).notRead, ['Minutes: "2000" not read: more than 1440; split the task', 'Per day: "lots" not read']);
  assert.equal(of(r, 5).minutes, 30);
  assert.deepEqual(of(r, 6).notRead, ['comment "skip" not read: skip works on a repeating task only']);
  assert.match(of(r, 6).reason, /^later: from tomorrow; 12-08 30/);
});

test("later: refused on a repeat, a fixed day and a now task; one from an earlier day does nothing", () => {
  const r = run(
    [
      issue(1, { body: "Repeat: mon\nFrom: 2026-12-01", labels: ["repeat"], comments: [{ body: "later" }] }),
      issue(2, { body: "Start: 2026-12-09\nDeadline: 2026-12-09", comments: [{ body: "later" }] }),
      issue(3, { labels: ["now"], events: [["+", "now", `${TODAY}T06:00:00Z`]], comments: [{ body: "later" }] }),
      issue(4, { comments: [{ body: "later", at: "2026-12-06T07:00:00Z" }] }),
    ],
    each(240),
  );
  assert.deepEqual(of(r, 1).notRead, ['comment "later" not read: later does not work on a repeating task; use skip']);
  assert.deepEqual(of(r, 2).notRead, ['comment "later" not read: later does not move a fixed day; change Start and Deadline']);
  assert.deepEqual(of(r, 3).notRead, ['comment "later" not read: later does not work on a now task; remove now']);
  assert.equal(days(r, 4), "12-07 30");
});

test("20. after #n: an edge now and a link to write; refused when it closes a circle; applied once", () => {
  const r = run(
    [
      issue(5, { blockedBy: [6] }),
      issue(6, { comments: [{ body: "after #5" }] }),
      issue(7, { comments: [{ body: "after #8" }, { body: "after #7" }, { body: "after #40" }, { body: "after #9" }] }),
      issue(8),
      issue(9, { body: "Repeat: mon\nFrom: 2026-12-01", labels: ["repeat"] }),
      issue(10, { comments: [{ body: "after #8", reactions: [{ content: "THUMBS_UP", user: "office-bot" }] }] }),
      issue(11, { comments: [{ body: "after #8" }], blockedBy: [8] }),
      issue(12, { comments: [{ body: "after org/other#3" }], afterChecks: { "org/other#3": "OPEN" } }),
    ],
    each(240),
  );
  assert.deepEqual(of(r, 6).notRead, ['comment "after #5" not read: it would close a circle #6 → #5 → #6']);
  assert.deepEqual(of(r, 7).notRead, ['comment "after #7" not read: a task cannot wait for itself', 'comment "after #9" not read: a repeating task cannot wait for another task, or be waited for']);
  assert.deepEqual(
    r.links.map((l) => [l.task, l.target, l.status]),
    [
      [`${LIFE}#7`, `${LIFE}#8`, "link"],
      [`${LIFE}#7`, `${LIFE}#40`, "link"],
      [`${LIFE}#11`, `${LIFE}#8`, "exists"],
      [`${LIFE}#12`, "org/other#3", "link"],
    ],
  );
  assert.deepEqual(r.refusals.map((x) => [x.task, x.commentId]), [[`${LIFE}#6`, 600], [`${LIFE}#7`, 701], [`${LIFE}#7`, 703]]);
  assert.equal(of(r, 7).class, "blocked", "#40 is not in the list and not checked yet: an outside wait");
  assert.equal(of(r, 12).reason, "waits for org/other#3 (outside)");
  assert.equal(of(r, 10).after.length, 0, "a handled comment is not applied again");
  const missing = run([issue(7, { comments: [{ body: "after #40" }], afterChecks: { "owner/life#40": "MISSING" } })], each(240));
  assert.deepEqual(of(missing, 7).notRead, ['comment "after #40" not read: #40 not found']);
  assert.deepEqual(closesCircle("a", "b", (k) => ({ b: ["c"], c: ["a"] })[k]), ["a", "b", "c", "a"]);
});

test("21. a task with no prio label counts as 4, the same as prio:4", () => {
  const r = run([issue(1, { labels: ["prio:4"], created: "2026-11-01T08:00:00Z" }), issue(2, { created: "2026-10-01T08:00:00Z" }), issue(3, { labels: ["prio:3"] })], each(240));
  assert.deepEqual(r.tasks.map((t) => t.number), [3, 2, 1]);
  assert.equal(of(r, 1).prio, 4);
  assert.equal(of(r, 2).reason, "12-07 30");
});

test("22. the same input gives the same output, byte for byte, in any order of the issues", () => {
  const list = [issue(1, { labels: ["prio:2"], body: "Minutes: 90" }), issue(2, { blockedBy: [1] }), issue(3, { labels: ["prio:1"], body: "Deadline: 2026-12-09" }), issue(4, { blockedBy: [5] }), issue(5, { blockedBy: [4] }), issue(6, { labels: ["whole"], body: "Minutes: 100" })];
  const a = JSON.stringify(run(list, each(120)));
  assert.equal(JSON.stringify(run(list, each(120))), a);
  assert.equal(JSON.stringify(run([...list].reverse(), each(120))), a);
});

test("budgets: a category takes from its own budget and the total; a missing day has nothing; no budgets at all books nothing", () => {
  const s = life({ total: { "*": 120 }, home: { mon: 30, "*": 60 }, work: { tue: 0, "*": 90 } });
  const r = run([issue(1, { labels: ["cat:home"], body: "Minutes: 60" }), issue(2, { labels: ["cat:work"], body: "Minutes: 150" }), issue(3, { labels: ["cat:garden"], body: "Minutes: 30" })], s);
  assert.equal(days(r, 1), "12-07 30 · 12-08 30");
  assert.equal(days(r, 2), "12-07 60 · 12-09 60 · 12-10 30");
  assert.equal(days(r, 3), "12-07 30");
  const none = run([issue(1)], life(null));
  assert.equal(none.lines[0], "1 doable   needs 30 more min in the next 90 days");
});

test("the lines are read in both shapes, outside fences only; the first counts and two are said", () => {
  const body = "### Minutes\n\n45\n\n### Deadline\n\n_No response_\n\n```\nStart: 2026-12-01\n```\nMinutes: 50";
  assert.deepEqual(readLine(body, "Minutes"), { value: "45", count: 2 });
  assert.deepEqual(readLine(body, "Deadline"), { value: null, count: 0 });
  assert.deepEqual(readLine(body, "Start"), { value: null, count: 0 });
  assert.deepEqual(readLine("**Per day:** ٤٠", "Per day"), { value: "40", count: 1 });
  // only three # make a form heading; below a chat's first ## heading nothing is a line.
  const chat = "Deadline: 2026-12-05\n\n## What the person said\n\nStart: 2026-12-01\n### Minutes\n\n45";
  assert.deepEqual([readLine(chat, "Deadline").value, readLine(chat, "Start").value, readLine(chat, "Minutes").value], ["2026-12-05", null, null]);
  assert.deepEqual(readLine("#### Minutes\n\n45", "Minutes"), { value: null, count: 0 });
  assert.deepEqual(readLine("## Minutes\n\n45", "Minutes"), { value: null, count: 0 });
  assert.deepEqual(readLine("### Minutes\n\n45\n\n### Kind\n\nscreen", "Minutes"), { value: "45", count: 1 }, "a form's own ### sections are read");
  const r = run([issue(1, { body })], each(240));
  assert.equal(of(r, 1).minutes, 45);
  assert.deepEqual(of(r, 1).notRead, ["Minutes: written 2 times; the first counts"]);
});

test("the office is one login, an App's <slug>[bot] (which GraphQL calls <slug>), or a list of logins", () => {
  assert.deepEqual(officeLogins(["Owner", "office-app[bot]"]), ["owner", "office-app"]);
  assert.equal(isOffice({ login: "office-app" }, "office-app[bot]"), true);
  assert.equal(isOffice("mate", ["owner", "mate"]), true);
  assert.equal(isOffice("stranger", ["owner", "mate"]), false);
  const app = { ...life({ total: { "*": 240 } }), officeLogin: "office-app[bot]" };
  const r = run([issue(1, { body: "<!-- office:do-now -->\nx", author: "office-app" }), issue(3), issue(4, { comments: [{ body: "after #3", reactions: [{ content: "THUMBS_UP", user: "office-app" }] }] })], app);
  assert.deepEqual(r.tasks.map((t) => t.number), [3, 4], "the App's own «Do now» is not a task");
  assert.equal(r.links.length, 0, "the App's «+1» marks the after comment applied");
  const team = { ...life({ total: { "*": 240 } }), officeLogin: ["owner", "mate"] };
  const t = run([issue(2, { comments: [{ body: "after #3", author: "mate", association: "NONE" }] }), issue(3)], team);
  assert.deepEqual(t.links.map((l) => l.status), ["link"], "a command by a login on the list counts, whatever GitHub's association says");
});

test("the clerk's own issues are never tasks, an office repository's issue needs `office`, and the input is checked", () => {
  const own = { ...issue(1, { repo: OFFICE, body: "<!-- office:do-now -->\nx", author: "office-bot" }) };
  const plain = issue(2, { repo: OFFICE, labels: [] });
  assert.equal(run([own, plain, issue(3, { repo: OFFICE })], office()).tasks.length, 1);
  assert.throws(() => order([], {}, "2026-13-01", "07:00"), /today must be a day/);
  assert.throws(() => order([], {}, TODAY, "7am"), /clock must be HH:MM/);
  assert.deepEqual(order([], {}, TODAY, "07:00").tasks, []);
});
