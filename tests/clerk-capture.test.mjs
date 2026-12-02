// The capture grammar of `clerk add`: typed words to issues, with no AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCapture, wordsFor } from "../skills/brain/clerk/lib/capture.mjs";

const TODAY = "2026-12-07"; // a Monday
const product = { budgets: { total: { "*": 120 }, home: { "*": 45 }, health: { "*": 30 }, learn: { "*": 30 } } };
const one = (text, p = product, today = TODAY) => {
  const [t] = parseCapture(text, { today, product: p });
  return { title: t.title, labels: t.labels, lines: Object.fromEntries(t.lines), after: t.after };
};

test("one line a task: the category, the minutes, the dates, the priority, the repeat, what it waits for", () => {
  assert.deepEqual(one("home: clean the kitchen / 45m / before thu / important"), { title: "clean the kitchen", labels: ["cat:home", "prio:2"], lines: { Minutes: "45", Deadline: "2026-12-09" }, after: [] });
  assert.deepEqual(one("call the bank tomorrow urgent 15m"), { title: "call the bank", labels: ["prio:3"], lines: { Minutes: "15", Deadline: "2026-12-08" }, after: [] });
  assert.deepEqual(one("health: walk / 30m / every sun tue thu / until 12-31"), { title: "walk", labels: ["cat:health", "repeat"], lines: { Minutes: "30", Repeat: "sun tue thu", From: TODAY, Until: "2026-12-31" }, after: [] });
  assert.deepEqual(one("learn: finish the course / 40h"), { title: "finish the course / 40h", labels: ["cat:learn"], lines: {}, after: [] });
  assert.deepEqual(one("home:"), { title: "home:", labels: [], lines: {}, after: [] });
  assert.deepEqual(one("paint the hall / after #5 / whole / 2h"), { title: "paint the hall", labels: ["whole"], lines: { Minutes: "120" }, after: [{ repo: null, number: 5 }] });
});

test("the durations, the priorities (longest phrase first) and the days", () => {
  assert.equal(one("read 1h30").lines.Minutes, "90");
  assert.equal(one("read / 1.5h").lines.Minutes, "90");
  assert.equal(one("read 2 hours").lines.Minutes, "120");
  assert.equal(one("read 45 minutes").lines.Minutes, "45");
  assert.deepEqual(one("fix it important and urgent").labels, ["prio:1"]);
  assert.deepEqual(one("fix it / important and not urgent").labels, ["prio:2"]);
  assert.deepEqual(one("fix it normal").labels, ["prio:4"]);
  assert.equal(one("pay / by mon").lines.Deadline, "2026-12-07", "by a weekday counts today");
  assert.equal(one("pay / before mon").lines.Deadline, "2026-12-13", "before today's weekday means next week's");
  assert.equal(one("pay / by 01-05").lines.Deadline, "2027-01-05");
  assert.equal(one("pay / due 2026-12-24").lines.Deadline, "2026-12-24");
  assert.equal(one("read / from 12-10").lines.Start, "2026-12-10");
  assert.deepEqual(one("stretch / daily / from 12-10").lines, { Repeat: "daily", From: "2026-12-10" });
});

test("what does not read stays in the title: a past day, a bare weekday, a lone until, the second of two", () => {
  assert.equal(one("pay / by 2026-12-01").title, "pay / by 2026-12-01");
  assert.equal(one("the Thursday meeting notes").title, "the Thursday meeting notes");
  assert.equal(one("tomorrow").title, "tomorrow", "peeling never leaves an empty title");
  assert.equal(one("pack / until 12-20").title, "pack / until 12-20");
  assert.deepEqual(one("call 15m urgent 20m"), { title: "call 20m", labels: ["prio:3"], lines: { Minutes: "15" }, after: [] });
  assert.equal(one("garden: dig").title, "garden: dig", "a category not in the budgets stays in the title");
  assert.equal(parseCapture("a\n\n  \nb", { today: TODAY, product }).length, 2);
});

test("a product's other languages add their words in the settings; the rules stay the same", () => {
  const p = {
    budgets: { total: { "*": 120 }, home: { "*": 60 } },
    captureWords: { ar: { categories: { home: ["البيت"] }, minutes: ["دقيقة"], hours: ["ساعة"], by: ["بحلول"], tomorrow: ["غدا"], "prio:1": ["مهم وعاجل"], "prio:2": ["مهم", "مهم وغير عاجل"], weekdays: { thu: ["الخميس"] } } },
  };
  assert.deepEqual(one("البيت: إصلاح الباب / ٤٥ دقيقة / بحلول الخميس / مهم", p), { title: "إصلاح الباب", labels: ["cat:home", "prio:2"], lines: { Minutes: "45", Deadline: "2026-12-10" }, after: [] });
  assert.deepEqual(one("اتصل بالبنك / مهم وعاجل / غدا", p).labels, ["prio:1"]);
  // «important and not urgent» is prio 2 whole, never «important» plus words left over.
  assert.deepEqual(one("اتصل بالبنك / مهم وغير عاجل", p), { title: "اتصل بالبنك", labels: ["prio:2"], lines: {}, after: [] });
  assert.equal(one("اتصل بالبنك مهم وغير عاجل", p).title, "اتصل بالبنك", "peeled from the end, the longest phrase first");
  assert.equal(one("pay / by 12-01", p).lines.Deadline, "2027-12-01", "an MM-DD already past this year is next year's");
  assert.ok(wordsFor(p)["prio:2"].indexOf("مهم") > wordsFor(p)["prio:2"].indexOf("important not urgent"), "longer phrases come first");
});
