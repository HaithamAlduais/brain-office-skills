// words.json holds the fixed words once. order.mjs, github.md, SKILL.md, the Hermes dispatcher and the /brain pages type
// them too, because each runs or is read alone: a word one of them says another way fails here.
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
  assert.deepEqual(words.lines, ["Deadline", "Start", "Minutes", "Per day", "Repeat", "From", "Until", "Follow-up", "Mends", "Changes"]);
  assert.equal(words.clerk.stageWithout, "not-ready");
  assert.deepEqual(words.pinned, { office: ["Do now", "Meetings"], life: ["Do now", "This week"] });
});

test("the labels are those of github.md, name, colour and meaning; a life repository uses its few", () => {
  const github = readFileSync(new URL("../skills/brain/github.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const table = [...github.matchAll(/^([a-z:0-9-]+)\t([0-9a-f]{6})\t(.+)$/gm)].map((m) => [m[1], m[2], m[3]]);
  assert.equal(table.length, 23, "github.md's table is read");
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

// ---- the rest of the skill, held to the same file: no word typed another way somewhere else -------------------------

const SKILL = new URL("../skills/brain/", import.meta.url);
const read = (f) => readFileSync(new URL(f, SKILL), "utf8").replace(/\r\n/g, "\n");
const row = (text, start) => {
  const line = text.split("\n").find((l) => l.startsWith(`| ${start}`));
  assert.ok(line, `github.md, 3.4 has no row «${start}»`);
  return line.split(/(?<!\\)\|/).slice(2).join("|");
};
const ticks = (text) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1].replaceAll("\\|", "|"));
const kinds = words.labels.map((l) => l.name).filter((n) => n.startsWith("kind:"));
const markersIn = (text) => [...new Set([...text.matchAll(/<!-- office:([a-z-]+(?: handed)?)/g)].map((m) => m[1]))];
const all = (list) => [...list].sort();

test("github.md's table of fixed words says what words.json says", () => {
  const g = read("github.md");
  assert.deepEqual(ticks(row(g, "Stage labels")), words.stages);
  assert.deepEqual(all(ticks(row(g, "Kinds")).filter((x) => /^kind:[a-z]+$/.test(x)).filter((x, i, l) => l.indexOf(x) === i)), all(kinds));
  assert.deepEqual(ticks(row(g, "Lines an issue may carry")).filter((x) => /^[A-Z]/.test(x)).map((x) => x.split(":")[0]), words.lines);
  assert.deepEqual(ticks(row(g, "A collaborator's comment")).filter((x) => !x.endsWith(".md")).map((x) => x.split(" ")[0]), words.commands);
  assert.deepEqual(ticks(row(g, "The person's word on an order that is on test")).filter((x) => !x.endsWith(".md")).map((x) => x.split(" ")[0]), words.wordsOnTest);
  assert.equal(ticks(row(g, "«Say what is wrong»"))[0], words.wrong);
  const markers = row(g, "Comment markers");
  assert.deepEqual(all(markersIn(markers)), all(words.markers.filter((m) => m !== "status")), "the markers; `status` has its own section, 3.9");
  assert.deepEqual(all([...new Set([...markers.matchAll(/office:([a-z-]+)[a-z ]* round=K/g)].map((m) => m[1]))]), all(words.markersWithRound));
  assert.deepEqual([...markers.matchAll(/office:verdict ([a-z]+)/g)].map((m) => m[1]), words.verdicts);
  assert.deepEqual(ticks(row(g, "Statuses on a pull request's head")).filter((x) => x.startsWith("office/")), words.statuses);
  assert.equal(ticks(row(g, "Picture names"))[0], words.pictures.name);
  assert.deepEqual(ticks(row(g, "Picture names")).slice(1), words.pictures.sizes);
  assert.deepEqual(ticks(row(g, "States a screen is drawn in")), words.pictures.states);
  assert.deepEqual(ticks(row(g, "The pull request's text that lets a merge happen")), [words.mergeOnYes]);
  const f = words.firstLines;
  assert.deepEqual(ticks(row(g, "The first line of an issue made from words")), [f.feedback, f.watcher]);
  assert.deepEqual(ticks(row(g, "The first line of that order")), [f.found]);
  assert.deepEqual(ticks(row(g, "The first line of a follow-up order")), [f.followUp, f.followUpFault]);
  for (const t of ticks(row(g, "A line of a worker's hand-back"))) assert.ok(t.startsWith(`${words.proposedLine} `), t);
  const branches = [...g.slice(g.indexOf("**Branch names the office uses**"), g.indexOf("### 3.2")).matchAll(/^\| [^|]+ \| `([a-z]+)\/(?:<|the-brain)/gm)].map((m) => m[1]);
  assert.deepEqual(branches, [...words.branches, words.brainBranch.split("/")[0], ...words.branchesOfTheLiveSite]);
  assert.ok(g.includes(`Decision: ${words.journeyDecisions.join(" \\| ")} · `), "a journey's decisions");
});

test("the spine names the same labels, kinds, markers and branches", () => {
  const s = read("SKILL.md");
  const part = s.slice(s.indexOf("## 8. The fixed words"), s.indexOf("## 9."));
  const line = (name) => ticks(part.split("\n").find((l) => l.startsWith(`- **${name}`)));
  assert.deepEqual(line("Stage labels"), words.stages);
  assert.deepEqual(all(line("Kinds")), all(kinds));
  assert.deepEqual(line("Branches"), [...words.branches.map((b) => `${b}/`), "<n>-<short>", words.brainBranch]);
  const markers = line("Markers").map((m) => m.split(" yes")[0]);
  for (const m of words.markers.filter((x) => x !== "circle" && x !== "conflict")) assert.ok(markers.includes(m), `${m} is not in the spine`);
});

test("the Hermes dispatcher writes and reads the same words", async () => {
  const d = await import("../skills/brain/hermes/dispatch.mjs");
  const text = read("hermes/dispatch.mjs");
  assert.deepEqual(d.STAGES, words.stages);
  const colour = Object.fromEntries(words.labels.map((l) => [l.name, l.color]));
  for (const [name, c] of Object.entries(d.LABELS)) assert.equal(c, colour[name], `the label ${name}`);
  const list = (name) => JSON.parse(text.match(new RegExp(`^const ${name} = (\\[[^\\]]*\\]);`, "m"))[1]);
  for (const k of list("KINDS")) assert.ok(kinds.includes(`kind:${k}`), `kind:${k}`);
  for (const c of list("CHECKS")) assert.ok(words.statuses.includes(`office/${c}`), `office/${c}`);
  const marker = text.match(/^const MARKER = \/\^<!-- office:\(([^)]+)\)\(\?: \(([^)]+)\)\)/m);
  for (const m of marker[1].split("|")) assert.ok(words.markers.includes(m), `the marker ${m}`);
  assert.deepEqual(marker[2].split("|"), words.verdicts);
  for (const m of text.matchAll(/["`](?:<!-- )?office:([a-z-]+(?: handed)?)(?= |"|`)/g)) assert.ok(words.markers.includes(m[1]), `it writes office:${m[1]}`);
  for (const m of text.matchAll(/`([a-z]+)\/\$\{(?:n|o\.number)\}-/g)) assert.ok(words.branches.includes(m[1]), `the branch ${m[1]}/`);
  for (const m of text.matchAll(/context: "(office\/[a-z-]+)"/g)) assert.ok(words.statuses.includes(m[1]), m[1]);
  const follow = /\/(\^Follow-up of [^\n]+?\\\.\\s\*\$)\//.exec(text);
  assert.ok(follow, "it knows a follow-up by its first line");
  for (const l of [words.firstLines.followUp, words.firstLines.followUpFault]) assert.match(l.replace("<n>", "12"), new RegExp(follow[1]));
  // the limits are one rule in two programs
  const settings = read("hermes/settings.mjs");
  const limits = words.clerk.defaults;
  assert.equal(Number(settings.match(/sketchLimit: .* : ([\d.]+),/)[1]), limits.sketchLimit);
  assert.equal(Number(settings.match(/sentBackStop: .* : ([\d.]+),/)[1]), limits.sentBackStop);
  assert.equal(Number(text.match(/stop\.stopped = shown >= (\d+) /)[1]), limits.sentBackFrom);
});

test("the clerk and the dispatcher read brain/goals.md the same way, in the form folder.md gives", async () => {
  const { parseGoals: hermes } = await import("../skills/brain/hermes/dispatch.mjs");
  const { parseGoals, goalOf } = await import("../skills/brain/clerk/lib/goals.mjs");
  const form = read("folder.md").match(/```text\n(# The goals\n[\s\S]*?)```/)[1];
  const of = (g) => ({ heading: g.heading, metWhen: g.metWhen, milestones: g.milestones });
  for (const text of [form, "# The goals\n\nnone yet\n", "# G\r\n\r\n## A\r\nMilestones:\r\n\r\n## B\r\nMilestones: M1, M2\r\n", null]) assert.deepEqual(parseGoals(text).map(of), hermes(text).map(of));
  const goals = parseGoals(form);
  const nothing = () => null;
  assert.equal(goals[0].heading, "Members borrow without a librarian");
  assert.equal(goalOf({ number: 3, milestone: "mvp 2", body: "Serves: another" }, goals, nothing), goals[0].heading);
  assert.equal(goalOf({ number: 3, milestone: null, body: "## The order\nServes: Members borrow without a librarian\r\n" }, goals, nothing), goals[0].heading);
  assert.equal(goalOf({ number: 3, milestone: "other", body: "" }, goals, (p) => (p === "brain/orders/3/v1/sketch.md" ? "Serves: members borrow without a librarian\n" : null)), goals[0].heading);
  assert.equal(goalOf({ number: 3, milestone: null, body: "Serves: none yet" }, goals, nothing), null);
});

test("an order with no prio label counts as prio:4 for the dispatcher too", { todo: "hermes/dispatch.mjs counts it as prio:3 (its prioOf); it is the Hermes office's to change" }, () => {
  const text = read("hermes/dispatch.mjs");
  const own = text.match(/\?\? "prio:(\d)"/);
  assert.ok(!own || Number(own[1]) === words.clerk.defaults.prio, `it counts as prio:${own && own[1]}`);
});

test("the /brain pages know the same stages, colours and priorities, and have a word for each stage", async () => {
  const { ORDER_STAGES } = await import("../skills/brain/brain-ui/brain.mjs");
  assert.deepEqual(ORDER_STAGES, [...words.stages, "released"]);
  const route = read("routes/next/issues.route.ts");
  assert.deepEqual(JSON.parse(route.match(/^const STAGES = (\[[^\]]+\]);/m)[1]), words.stages);
  assert.equal(Number(route.match(/Math\.min\(\.\.\.prios\) : (\d)/)[1]), words.clerk.defaults.prio);
  const colour = Object.fromEntries(words.labels.map((l) => [l.name, l.color]));
  const drawn = [...read("brain-ui/brain.js").match(/const STAGE_COLOR = \{([^}]+)\}/)[1].matchAll(/"?([a-z:0-9-]+)"?: "#([0-9a-f]{6})"/g)];
  assert.ok(drawn.length > words.stages.length);
  for (const [, name, c] of drawn) if (name !== "released") assert.equal(c, colour[name], `the colour of ${name}`);
  const said = JSON.parse(read("brain-ui/words.json"));
  for (const lang of Object.keys(said)) for (const s of ORDER_STAGES) assert.ok(said[lang][`stage_${s}`], `${lang}: stage_${s}`);
});
