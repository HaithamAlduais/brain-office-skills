// The words that judge a change: what the roles point at is there, every rule id and status they name is defined once,
// and a role's text is the same in roles.md and in the Hermes plugin. Reads only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain");
const read = (f) => readFileSync(join(SKILL, f), "utf8").replaceAll("\r\n", "\n");
const ROLES = readdirSync(join(SKILL, "hermes", "roles")).filter((f) => f.endsWith(".md")).map((f) => `hermes/roles/${f}`);
const TEXTS = [...ROLES, "roles.md", "checks.md", "reviewers.md"];
const ID = /(?<![a-z-])(?:chk|q|wk|fe|ux|be|api|pg|sec|ops|tw|qa|pm)-[0-9]+(?![0-9a-z])/g;
const defined = [...read("reviewers.md").matchAll(/^[|] ([a-z]+-[0-9]+) [|]/gm)].map((m) => m[1]);

test("a role's text is the same in roles.md and in the Hermes plugin", () => {
  const all = read("roles.md");
  for (const f of ROLES) assert.ok(all.includes(read(f).trim()), `${f} is not in roles.md as it stands`);
});

test("every rule id is defined once, and every one that is named is defined", () => {
  assert.deepEqual(defined.filter((id, i) => defined.indexOf(id) !== i), []);
  for (const eye of ["fe", "ux", "be", "api", "pg", "sec", "ops", "tw", "qa"]) assert.ok(defined.filter((id) => id.startsWith(`${eye}-`)).length >= 5, eye);
  for (const f of TEXTS) for (const [id] of read(f).matchAll(ID)) assert.ok(defined.includes(id), `${f} names ${id}, which reviewers.md does not define`);
});

test("the checker's own text holds every question, every reason for a no, and the scale: it can be used alone", () => {
  const t = read("hermes/roles/checker.md");
  for (const id of defined.filter((x) => /^(?:chk|q)-/.test(x))) assert.ok(t.includes(`${id} `), id);
  for (const s of ["S0: ", "S1: ", "S2: ", "S3: "]) assert.ok(t.includes(s), s);
});

test("every «checks.md» and «reviewers.md» section pointed at is there, and every program named is beside them", () => {
  const heads = Object.fromEntries(["checks", "reviewers"].map((f) => [f, [...read(`${f}.md`).matchAll(/^## ([0-9]+)[.] /gm)].map((m) => m[1])]));
  let pointers = 0;
  for (const f of TEXTS) {
    for (const m of read(f).matchAll(/(checks|reviewers)[.]md`?, sections? ([0-9]+)(?: to ([0-9]+)| and ([0-9]+))?/g)) {
      pointers += 1;
      for (const n of [m[2], m[3], m[4]].filter(Boolean)) assert.ok(heads[m[1]].includes(n), `${f}: ${m[0]}`);
    }
    for (const m of read(f).matchAll(/checks[/]([a-z-]+)[.]mjs/g)) assert.ok(existsSync(join(SKILL, "checks", `${m[1]}.mjs`)) || existsSync(join(SKILL, "hermes", `${m[1]}.mjs`)), `${f}: ${m[0]}`);
  }
  assert.ok(pointers >= 12, `${pointers} pointers read`);
});

test("every status the skill names is in the table of checks.md", () => {
  const table = [...read("checks.md").matchAll(/^[|] `office[/]([a-z-]+)` [|]/gm)].map((m) => m[1]);
  const row = read("github.md").split("\n").find((l) => l.startsWith("| Statuses on a pull request's head"));
  const named = [...row.matchAll(/`office[/]([a-z-]+)`/g)].map((m) => m[1]);
  assert.ok(named.length >= 9);
  for (const n of named) assert.ok(table.includes(n), `office/${n}`);
});
