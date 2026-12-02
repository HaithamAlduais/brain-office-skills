// order.mjs and words.json must agree with each other, and the labels with github.md's table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CLASSES, CLASS_OF_STAGE, COMMANDS, DEFAULTS, LINES, PLACED, REPO_KINDS, STAGES, WEEKDAYS, WEEKDAY_NAMES, WITH_DAYS } from "../skills/brain/clerk/order.mjs";

const words = JSON.parse(readFileSync(new URL("../skills/brain/clerk/words.json", import.meta.url), "utf8"));

test("order.mjs and words.json say the same classes, stages, lines, commands, kinds and defaults", () => {
  assert.deepEqual(CLASSES, words.classes);
  assert.deepEqual(STAGES, words.stages);
  assert.deepEqual(LINES, words.lines);
  assert.deepEqual(COMMANDS, words.commands);
  assert.deepEqual(REPO_KINDS, words.repoKinds);
  assert.deepEqual(WEEKDAYS, words.weekdays);
  assert.deepEqual(CLASS_OF_STAGE, words.clerk.classOfStage);
  assert.deepEqual(WEEKDAY_NAMES, words.capture.weekdays);
  for (const k of ["prio", "minutes", "maxMinutes", "minutesPerPersonPerDay", "horizonDays", "maxHorizonDays", "undatedDayCap", "dayStart", "dayEnd", "noDeadline", "maxLinks"]) assert.equal(DEFAULTS[k], words.clerk.defaults[k], k);
});

test("the eight classes, in their order; which get a place and which get days", () => {
  assert.deepEqual(words.classes, ["circle", "conflict", "blocked", "waiting-person", "queued", "doable", "building", "office"]);
  assert.deepEqual(PLACED, ["waiting-person", "queued", "doable", "building", "office"]);
  assert.deepEqual(WITH_DAYS, ["queued", "doable", "building", "office"]);
  assert.deepEqual(words.lines, ["Deadline", "Start", "Minutes", "Per day", "Repeat", "From", "Until", "Follow-up", "Mends"]);
  assert.equal(words.clerk.stageWithout, "not-ready");
  assert.deepEqual(words.pinned, { office: ["Do now", "Meetings"], life: ["Do now", "This week"] });
});

test("the labels are those of github.md, name, colour and meaning; a life repository uses its few", () => {
  const github = readFileSync(new URL("../skills/brain/github.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const table = [...github.matchAll(/^([a-z:0-9-]+)\t([0-9a-f]{6})\t(.+)$/gm)].map((m) => [m[1], m[2], m[3]]);
  assert.equal(table.length, 22, "github.md's table is read");
  assert.deepEqual(words.labels.map((l) => [l.name, l.color, l.meaning]), table);
  assert.equal(words.categoryColor, "f9d0c4");
  const life = words.labels.filter((l) => l.for.includes("life")).map((l) => l.name);
  assert.deepEqual(life, ["prio:1", "prio:2", "prio:3", "prio:4", "now", "whole", "repeat", "waiting"]);
  for (const l of words.labels) assert.ok(l.meaning && l.meaning.length <= 100, l.name);
});

test("the clerk's own marks are plain names; the capture words are English only", () => {
  for (const v of Object.values(words.clerk.ownMarks)) assert.match(v, /^[a-z-]+$/);
  const all = JSON.stringify(words.capture);
  assert.doesNotMatch(all, /[^\x20-\x7e]/, "only English (ASCII) words are built in; other languages come from the settings");
  assert.deepEqual(words.capture["prio:2"], ["important and not urgent", "important not urgent", "important"]);
});
