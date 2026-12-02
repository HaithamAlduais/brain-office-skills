// What two parts say of one thing is one thing: the sentence a page copies and what a session does on it, the form of a
// picture's record and the one the program writes, a state's name, what a record may hold, where a sketch's gaps go.
// Reads only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const lf = (f) => readFileSync(join(ROOT, f), "utf8").replaceAll("\r\n", "\n");
const read = (f) => lf(`skills/brain/${f}`);
const G = read("github.md");
const SETUP = read("setup-brain.md");
const agents = /^```markdown\n# <Product>, with its Brain\n[\s\S]*?^```$/m.exec(SETUP)[0];
const part = (t, from, to) => t.slice(t.indexOf(from), t.indexOf(to, t.indexOf(from) + 1));

test("«Send to chat» on /brain copies a sentence that is a talk in the commands and in the Brain's instructions, never a send-back", () => {
  const words = JSON.parse(read("brain-ui/words.json"));
  assert.equal(words.en.sayChange, words.ar.sayChange);
  const said = words.en.sayChange.replace("{n}", "12");
  assert.ok(G.split("\n").some((l) => l.startsWith("| ") && l.includes(`«${said}»`) && l.includes("3.16")), said);
  assert.ok(read("pages.md").includes(`«${said}»`));
  const lines = agents.split(/\n(?=- )/);
  assert.match(lines.find((l) => l.includes(`«${said}»`)), /no send-back[\s\S]*3\.16/);
  const wrong = lines.find((l) => l.startsWith("- «#12 is wrong"));
  assert.doesNotMatch(wrong, /to chat|change the sketch/);
});

test("a picture's record: the form in setup-brain.md has the fields the program writes, and no other", () => {
  const given = Object.keys(JSON.parse(/\{ "screen": "books", "state"[\s\S]*?\}(?=\n)/.exec(SETUP)[0]));
  const line = /const record = \{ (screen: s\.id.*) \};/.exec(read("brain-ui/brain.mjs"))[1];
  const written = [...line.replace(/\? \{ (state): [^}]*\} : \{\}/, "$1:").matchAll(/(?:^|[,(] ?|\.\.\.\(state )(\w+)(?=:|,|$)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(written)].sort(), given.sort());
});

test("a state has one name: data.json's in pages.md are those of the pictures", () => {
  const { states } = JSON.parse(read("clerk/words.json")).pictures;
  const named = Object.keys(JSON.parse(/`(\{"states": .+?"roles": \["member"\]\})`/.exec(read("pages.md"))[1].replaceAll("{…}", "{}")).states);
  assert.ok(named.length >= 5);
  for (const s of named) assert.ok(states.includes(s), s);
});

test("every file another part lands as a record is in the gate's own list of records", () => {
  const list = part(read("gates.md"), "**A record** writes down", "Look at each picture first");
  for (const f of ["brain/orders/<n>/", "brain/shots/", "brain/screens.json", "brain/memory/", "brain/missions/", "brain/releases/", "brain/found/", "brain/clean.json"]) assert.ok(list.includes(`\`${f}\``), f);
});

test("the eyes' gaps go to the sketcher, three reads at most, and then to the person: one rule and one form", () => {
  assert.match(read("SKILL.md"), /Gaps: back to the sketcher, not to the person/);
  assert.match(G, /Gaps go back to the sketcher, never to the person first:[^\n]*Three reads at most/);
  assert.match(agents, /gaps go back to the\s+sketcher, not to the person, three reads at most/);
  const form = "`<S0 to S2> · <where> · <what> · <rule>`";
  assert.ok(read("reviewers.md").includes(form) && SETUP.includes(form));
});

test("the sketcher's text names the headings sketch.md has", () => {
  const text = part(read("roles.md"), "# You are the office's sketcher", "### The fresh eyes");
  const form = part(SETUP, "`sketch.md`:", "`sketch.json`:");
  const heads = /«An order's folder» \(([^)]+)\)/.exec(text)[1].split(" · ");
  assert.ok(heads.length >= 7);
  for (const h of [...heads, /In sketch\.md keep «([^»]+)»/.exec(text)[1]]) assert.match(form, new RegExp(`^## ${h}\\b`, "m"), h);
});

test("no part offers a setting of brain/office.json for the product's feedback, which nothing reads", () => {
  for (const f of ["github.md", "setup-brain.md", "scheduling.md"]) assert.doesNotMatch(read(f), /"feedback"/, f);
});

test("who gets the test sign-in: the merger's look too, and never the builder", () => {
  assert.match(read("batch.md"), /THE LOOK\.`[^\n]*its sign-ins by the names of their variables/);
  assert.match(read("roles.md"), /A test sign-in is named by its variable, and only to [^\n]*the merger for its look \(batch\.md, 2\.7\)\. Never to the builder/);
});
