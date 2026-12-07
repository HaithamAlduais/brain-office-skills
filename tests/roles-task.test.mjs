// roles.mjs: a worker's task file holds the role's text as roles.md gives it, word for word, and a placeholder for every
// part the master fills in. Reads only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ROLES, task } from "../skills/brain/roles.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "brain");
const own = (f) => readFileSync(join(SKILL, "hermes", "roles", `${f}.md`), "utf8").replace(/\r/g, "").trimEnd();

test("each role's task: the preamble, the note, the role's own text, then THE TASK with its placeholders", () => {
  for (const role of Object.keys(ROLES)) {
    const { text, holes } = task(role);
    const at = (s) => text.indexOf(s);
    assert.ok(at(own("preamble")) === 0, `${role}: the preamble first`);
    assert.ok(at("In this tool there is no dispatcher process") > 0, `${role}: the note`);
    assert.ok(at(own(role)) > at("In this tool there is no dispatcher process"), `${role}: its own text, after the note`);
    assert.ok(at("THE TASK:") > at(own(role)), `${role}: THE TASK last`);
    for (const r of Object.keys(ROLES).filter((x) => x !== role)) assert.ok(at(own(r)) < 0, `${role} holds ${r}'s text`);
    assert.match(text, new RegExp(`^Skill folder: .+$`, "m"));
    assert.ok(holes.length >= 4 && holes.every((h) => text.includes(h)), role);
  }
  assert.ok(!task("builder", { note: false }).text.includes("no dispatcher process"));
  assert.ok(task("sketcher").holes.some((h) => h.includes("Together: #a, #b")), "the sketcher may be told what is sketched together");
});

test("the command: the task on stdout, the placeholders on stderr; an unknown role is refused", () => {
  const run = (...a) => spawnSync(process.execPath, [join(SKILL, "roles.mjs"), ...a], { encoding: "utf8" });
  const r = run("checker");
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(own("checker")));
  assert.match(r.stderr, /<<its place: the folder that holds head\/ and base\/>>/);
  assert.equal(run("painter").status, 2);
  assert.equal(run("checker", "--app").status, 2);
});

test("roles.md names the program, and the sketcher reads «Together:»", () => {
  const roles = readFileSync(join(SKILL, "roles.md"), "utf8");
  assert.match(roles, /node <S>\/roles\.mjs <role>/);
  assert.match(own("sketcher"), /«Together: #a, #b»/);
});
