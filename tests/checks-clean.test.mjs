// The cleaning of a text before it is written to an issue or a pull request: what is taken out, what stays, and that a
// cleaned text passes the scan. Keys are made from pieces at run time, so no line here has a key's look.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { clean, isSigned } from "../skills/brain/checks/clean.mjs";
import { scanText } from "../skills/brain/checks/scan.mjs";

const PROGRAM = fileURLToPath(new URL("../skills/brain/checks/clean.mjs", import.meta.url));
const j = (...parts) => parts.join("");
const github = j("gh", "p_", "a1B2".repeat(9));
const jwt = j("ey", "JhbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiIxIn0", ".", "c2lnbmF0dXJlX2hlcmU");

test("clean: an address with a sign-in or a token becomes <address>; a plain one and the words around stay", () => {
  const signed = [
    j("https://someone:", "pa55word", "@db.library.test/books"),
    j("https://library.test/cb?to", "ken=abc123def456"),
    j("https://library.test/#access_to", "ken=abc123&x=1"),
    j("https://library.test/reset", "-password/", "a1b2c3d4e5f6a7b8"),
    `https://library.test/x/${github}`,
    `https://library.test/x/${jwt}`,
  ];
  for (const a of signed) {
    assert.ok(isSigned(a), "not seen as signed");
    assert.deepEqual(clean(`The member opened (${a}), then left.`), { text: "The member opened (<address>), then left.", values: 0, addresses: 1 });
  }
  for (const a of [j("https://library.test/books/12?page=2&des", "ign=blue&auth", "or=ali"), "https://github.com/o/r/commit/0123456789abcdef0123456789abcdef01234567", "http://localhost:3000/loans"]) {
    assert.equal(clean(`See ${a}.`).text, `See ${a}.`);
  }
});

test("clean: a secret's value becomes <value>, its name stays", () => {
  const rows = [
    [`it said ${github} twice ${github}`, "it said <value> twice <value>"],
    [j("API_TO", "KEN=abc123def"), j("API_TO", "KEN=<value>")],
    [j("Authorization: Bas", "ic ", "c29tZW9uZTpwYXNz"), "Authorization: <value>"],
    [j("set-coo", "kie: sid=abc123; Path=/"), j("set-coo", "kie: <value>")],
    [j('pass', 'word: "', "hunter2".repeat(3), '"'), j("pass", 'word: "<value>"')],
    [j("-----BEGIN ", "PRIVATE", " KEY-----\nMIIabc\n-----END ", "PRIVATE", " KEY-----\nafter"), "<value>\nafter"],
    [j("a cut one: -----BEGIN ", "PRIVATE", " KEY-----\nMIIEvQIBADANBgkqhkiG\nafter it"), "a cut one: <value>\nafter it"],
  ];
  for (const [before, after] of rows) assert.equal(clean(before).text, after);
});

test("clean: a value known by its variable's name is taken out everywhere, in an address too", () => {
  const held = "the-sign-in-we-hold";
  const r = clean(`it failed with ${held}\nat https://library.test/${held}/x`, { values: [held, "short"] });
  assert.deepEqual(r, { text: "it failed with <value>\nat <address>", values: 1, addresses: 1 });
});

test("clean: a name, a reference, a placeholder and plain words stay as they were", () => {
  const text = ["The variable LIBRARY_TOKEN is missing.", "LIBRARY_TOKEN=$LIBRARY_TOKEN", "password: <your password here>", "a token is a short word; the key idea: lend books", "exit code=1", "«كلمة السر» تُكتب هنا"].join("\n");
  assert.deepEqual(clean(text), { text, values: 0, addresses: 0 });
});

test("clean --error: every address, e-mail and machine address goes, but the ones kept; a signed one is never kept", () => {
  const text = j("GET https://api.library.test/v1/members failed at 10.1.2.3:5432 for sara", "@library.test; see https://github.com/o/r/pull/3 and https://github.com/o/r/x?to", "ken=abc123def456");
  const r = clean(text, { error: true, keep: ["https://github.com/o/r/"] });
  assert.equal(r.text, "GET <address> failed at <address> for <address>; see https://github.com/o/r/pull/3 and <address>");
});

test("clean: a cleaned text passes the scan, and cleaning it again changes nothing", () => {
  const text = [github, jwt, j("see https://a:", "b1c2d3e4", "@h.test/"), j("export SESSION_SEC", "RET=0123456789abcdef"), j("client_sec", "ret: ", "q1".repeat(10)), j("Bear", "er ", "abcdefghijklmnopqrstuvwxyz0123"), j("x;sig", "nature=abc123def")].join("\n");
  assert.ok(scanText(text).length >= 7);
  const once = clean(text).text;
  assert.deepEqual(scanText(once), []);
  assert.equal(clean(once).text, once);
});

test("clean: the command rewrites the file in place, counts, and prints no value", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "brain-clean-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const file = join(dir, "body.md");
  writeFileSync(file, `The key is ${github}.\nFine words.\n`);
  const out = execFileSync(process.execPath, [PROGRAM, file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.equal(out, "");
  assert.equal(readFileSync(file, "utf8"), "The key is <value>.\nFine words.\n");
  const piped = execFileSync(process.execPath, [PROGRAM, "-"], { input: `x ${github} y`, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  assert.equal(piped, "x <value> y");
});
