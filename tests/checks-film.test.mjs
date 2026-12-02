// The film of an order, with a stand-in for Playwright: which films are made, what a failed step leaves, and when there
// is none. No browser starts and nothing reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { main, parse } from "../skills/brain/checks/film.mjs";

// what film.mjs uses of Playwright; `served` is what the site's /brain/version.json names
const standIn = (served) => `
const { writeFileSync, appendFileSync } = require("node:fs");
const log = (s) => appendFileSync(${JSON.stringify("LOG")}, s + "\\n");
const context = (o = {}) => ({
  request: { get: async () => ({ ok: () => true, json: async () => ({ sha: ${JSON.stringify(served)} }) }) },
  addCookies: async (c) => log("cookie " + c[0].name + "=" + c[0].value),
  newPage: async () => ({
    setDefaultTimeout() {}, waitForTimeout: async () => {}, close: async () => {},
    video: () => ({ saveAs: async (f) => writeFileSync(f, "a film at " + o.recordVideo.size.width + "x" + o.recordVideo.size.height) }),
  }),
  close: async () => {},
});
module.exports = { chromium: { launch: async () => ({ newContext: async (o) => context(o), close: async () => log("closed") }) } };
`;

function product(t, { playwright = true, served = null, steps, files = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "brain-film-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const repo = join(dir, "repo");
  const put = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  for (const [path, text] of Object.entries({ "package.json": "{}", ".gitignore": "node_modules\n", ...files })) put(path, text);
  const git = (...args) => execFileSync("git", ["-c", "user.name=office", "-c", "user.email=office@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  const sha = git("rev-parse", "HEAD");
  const log = join(dir, "log.txt");
  writeFileSync(log, "");
  if (playwright) put("node_modules/playwright/index.js", standIn(served === "head" ? sha : served).replace('"LOG"', JSON.stringify(log)));
  const list = join(dir, "steps.mjs");
  writeFileSync(list, steps ?? 'export default [{ say: "A reader lends a book", do: async () => {} }, { say: "The shelf shows it", do: async () => {} }];\n');
  const out = join(dir, "films");
  const film = async (...args) => {
    const said = [];
    const code = await main(["--site", "http://library.test/", "--steps", list, "--out", out, "--name", "order-12", ...args], { cwd: repo, print: (s) => said.push(s) });
    return { code, said: said.join("\n") };
  };
  return { repo, sha, out, film, log: () => readFileSync(log, "utf8") };
}

test("film: one at each width, with each step and its time beside them, and the browser is closed", async (t) => {
  const p = product(t);
  const r = await p.film();
  assert.equal(r.code, 0, r.said);
  assert.deepEqual(readdirSync(p.out).sort(), ["order-12.1280.webm", "order-12.390.webm", "order-12.md"]);
  assert.equal(readFileSync(join(p.out, "order-12.390.webm"), "utf8"), "a film at 390x844");
  assert.equal(readFileSync(join(p.out, "order-12.1280.webm"), "utf8"), "a film at 1280x900");
  assert.match(readFileSync(join(p.out, "order-12.md"), "utf8"), /\| 0:00 \| A reader lends a book \| seen \|/);
  assert.match(p.log(), /closed/);
});

test("film: a step that fails ends it; the film is kept, and neither an address nor a sign-in's value is said", async (t) => {
  const p = product(t, {
    steps: 'export default [{ say: "Lend", do: async () => { throw new Error("no «Lend» at http://library.test/?as=reader with made-up-value"); } }, { say: "Return", do: async () => {} }];\n',
    files: { "brain/readers/signin.mjs": 'export default async () => {};\nexport const secrets = () => ["made-up-value"];\n' },
  });
  const r = await p.film("--role", "reader");
  assert.equal(r.code, 1);
  assert.ok(existsSync(join(p.out, "order-12.390.webm")) && existsSync(join(p.out, "order-12.1280.webm")));
  assert.match(r.said, /\| Lend \| FAILED: no «Lend»/);
  assert.match(r.said, /\| - \| Return \| not reached \|/);
  assert.ok(!/library\.test|made-up-value/.test(r.said), r.said);
});

test("film: none, with the reason, where the site does not serve the commit in time, or there is no Playwright", async (t) => {
  const old = product(t, { served: "0".repeat(40) });
  const late = await old.film("--commit", old.sha, "--wait", "0");
  assert.equal(late.code, 3);
  assert.match(late.said, new RegExp(`^film not made: the site did not serve ${old.sha.slice(0, 7)} in 0 minutes \\(it serves 0000000\\)`));
  assert.deepEqual(readdirSync(old.out), []);
  const there = product(t, { served: "head" });
  assert.equal((await there.film("--commit", there.sha, "--wait", "0")).code, 0);
  const kept = process.env.NODE_PATH;
  const without = product(t, { playwright: false });
  if (kept === undefined) {
    const r = await without.film();
    assert.deepEqual([r.code, r.said.slice(0, 33)], [3, "film not made: no Playwright here"]);
  }
});

test("film: a language is asked for as the product says; what it refuses", async (t) => {
  const p = product(t, { files: { "brain/office.json": '{ "langCookie": "lang" }' } });
  assert.equal((await p.film("--lang", "ar")).code, 0);
  assert.match(p.log(), /cookie lang=ar/);
  await assert.rejects(p.film("--out", join(p.repo, "films")), /never committed/);
  await assert.rejects(p.film("--role", "reader"), /signin\.mjs/);
  assert.throws(() => parse(["--site", "x"]), /--steps is needed/);
  assert.throws(() => parse(["--what", "x"]), /what is/);
});
