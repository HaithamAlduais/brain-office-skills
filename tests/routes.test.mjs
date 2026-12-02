// The /brain routes the skill lays down in a product: laid into a scratch product by their own program, then their
// handlers called with stand-in requests and a stand-in GitHub. Nothing reaches the network. The two pages that draw the
// product's components need a React build: here only what they and the bundle must agree on is held.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { components, LIVE_SKETCH, orders, review, sketchFaults } from "../skills/brain/brain-ui/brain.mjs";
import { fill, lay, ROUTES } from "../skills/brain/routes/lay.mjs";

const SKILL = fileURLToPath(new URL("../skills/brain/", import.meta.url));
const template = (f) => readFileSync(join(SKILL, "routes", "next", f), "utf8").replace(/\r\n/g, "\n");
const PAGE = readFileSync(join(SKILL, "brain-ui", "brain.js"), "utf8").replace(/\r\n/g, "\n");
const put = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), typeof text === "string" ? text : JSON.stringify(text));
};
// the templates are TypeScript: run as they are where Node can take the types off by itself
const strip = nodeModule.stripTypeScriptTypes;
const needs = strip ? false : "this Node cannot take types off (22.13 or later can)";

const made = [];
const ENV = ["BRAIN_ROUTE", "BRAIN_PASSWORD", "BRAIN_ISSUES_TOKEN", "BRAIN_REPO_DIR", "NODE_ENV"];
const envWas = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const fetchWas = globalThis.fetch;
after(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
  for (const k of ENV) if (envWas[k] === undefined) delete process.env[k]; else process.env[k] = envWas[k];
  globalThis.fetch = fetchWas;
});

/** A library's repository, its app in apps/web, with the routes laid down and their handlers loaded as Node runs them. */
async function product(env = {}) {
  const root = mkdtempSync(join(tmpdir(), "brain-routes-"));
  made.push(root);
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, { NODE_ENV: "production", BRAIN_ROUTE: "1", BRAIN_REPO_DIR: root, ...env });
  put(root, "brain/office.json", { repo: "someone/library", app: "apps/web", timezone: "Asia/Riyadh" });
  put(root, "apps/web/app/page.tsx", "export default function P() { return null; }\n");
  put(root, "brain-ui/index.html", "<!doctype html>THE BRAIN");
  put(root, "brain-ui/brain.js", "/* the pages */");
  put(root, "apps/web/.brain/data/version.json", { sha: "abc" });
  put(root, "apps/web/.brain/data/map.json", { screens: [] });
  const said = lay(root);
  const at = join(root, "apps/web/app/brain");
  const run = async (file) => {
    const load = (f) => {
      const code = strip(readFileSync(join(at, f), "utf8")).replace(/from "((?:\.\.\/)+shared)"/g, (_, w) => `from "${w}.mjs"`);
      writeFileSync(join(at, f.replace(/\.ts$/, ".mjs")), code);
    };
    load("shared.ts");
    load(file);
    return import(pathToFileURL(join(at, file.replace(/\.ts$/, ".mjs"))).href);
  };
  const pages = strip ? (await run("[[...slug]]/route.ts")).GET : null;
  const issues = strip ? (await run("api/issues/route.ts")).GET : null;
  const ask = (headers = {}) => new Request("http://library.test/brain", { headers });
  return { root, said, get: (path, headers) => pages(ask(headers), { params: Promise.resolve({ slug: path ? path.split("/") : undefined }) }), issues: (headers) => issues(ask(headers)) };
}

const ISSUE = (number, labels, more = {}) => ({
  id: `I_${number}`, number, title: `Order ${number}`, url: `https://github.com/someone/library/issues/${number}`, state: "OPEN", body: "", createdAt: "2026-11-01T08:00:00Z", closedAt: null, author: { login: "reader" },
  labels: { nodes: labels.map((name) => ({ name })) }, assignees: { nodes: [] }, blockedBy: { nodes: [] }, ...more,
});
/** A GitHub that answers from two lists, and remembers what it was asked. */
function github({ open = [], closed = [], milestones = [], status = 200, wait = null } = {}) {
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const { query, variables } = JSON.parse(init.body);
    asked.push({ url: String(url), init, query, variables });
    if (wait) await wait;
    if (status !== 200) return new Response("no", { status });
    const list = variables.states[0] === "OPEN" ? open : closed;
    const stones = variables.stones ? { milestones: { nodes: milestones } } : {};
    const from = Number(variables.after ?? 0);
    const nodes = list.slice(from, from + variables.size);
    return Response.json({ data: { repository: { ...stones, issues: { pageInfo: { hasNextPage: from + nodes.length < list.length, endCursor: String(from + nodes.length) }, nodes } } } });
  };
  return asked;
}
const quiet = async (f) => {
  const was = console.warn;
  const said = [];
  console.warn = (...x) => said.push(x.join(" "));
  try {
    return [await f(), said];
  } finally {
    console.warn = was;
  }
};

// ── laying them down ─────────────────────────────────────────────────────────────────────────────────────────────────

test("lay: each route at its place, filled for where the app stands; a file the product changed is left, and said", async () => {
  const { root, said } = await product();
  const base = "apps/web/app";
  for (const [f, to] of Object.entries(ROUTES)) assert.equal(existsSync(join(root, base, to)), f !== "live.page.tsx", to);
  assert.ok(said.some((l) => /^not laid .*designsystem\/live\/page\.tsx: no kit is named/.test(l)));
  const shared = readFileSync(join(root, base, "brain/shared.ts"), "utf8");
  assert.ok(shared.includes('process.cwd(), "../.."') && shared.includes('join(repoDir(), "apps/web", ".brain", "data")'));
  assert.ok(readFileSync(join(root, base, "brain/orders/[n]/sketch/page.tsx"), "utf8").includes("import(`../../../../../../../brain/orders/${at}/sketch.tsx`)"));
  assert.ok(existsSync(join(root, "brain/orders/_form/sketch.tsx")) && existsSync(join(root, "brain/orders/_form/data.json")), "the import finds one file with no sketch yet");

  put(root, "packages/ui/index.ts", "export const Button = () => null;\n");
  put(root, "brain/design.md", "Kit index: `packages/ui/index.ts`\n");
  put(root, "brain/design.samples.json", [{ part: "button", covers: ["Button"] }]);
  put(root, `${base}/brain/shared.ts`, "// the product's own\n");
  const again = lay(root);
  const live = readFileSync(join(root, base, "brain/designsystem/live/page.tsx"), "utf8");
  assert.ok(live.includes('import * as kit from "../../../../../../packages/ui/index";') && live.includes('from "../../../../../../brain/design.samples.json"'), "from the page's own folder");
  assert.ok(again.some((l) => l.startsWith(`kept     ${base}/brain/shared.ts`)) && readFileSync(join(root, `${base}/brain/shared.ts`), "utf8") === "// the product's own\n");
  assert.equal(JSON.parse(readFileSync(join(root, "brain/design.samples.json"), "utf8")).length, 1, "the samples are the product's");
  lay(root, { again: true });
  assert.ok(readFileSync(join(root, `${base}/brain/shared.ts`), "utf8").includes("letIn"));
  for (const [f, to] of Object.entries(ROUTES)) assert.ok(!/\{\{\w+\}\}/.test(readFileSync(join(root, base, to), "utf8")), `${f} is filled whole`);
});

test("lay: an app at the root and one under src; no App Router, an app outside, and a link are refused", () => {
  assert.ok(fill(template("shared.ts"), { app: ".", at: "app/brain/shared.ts" }).includes('process.cwd(), "."'));
  const root = mkdtempSync(join(tmpdir(), "brain-lay-"));
  made.push(root);
  put(root, "brain/office.json", { app: "." });
  assert.throws(() => lay(root), /no App Router here/);
  put(root, "src/app/page.tsx", "");
  lay(root, { kit: "@/components" });
  assert.ok(readFileSync(join(root, "src/app/brain/designsystem/live/page.tsx"), "utf8").includes('import * as kit from "@/components";'));
  put(root, "brain/office.json", { app: "../elsewhere" });
  assert.throws(() => lay(root), /outside the repository/);
  const other = mkdtempSync(join(tmpdir(), "brain-lay-"));
  made.push(other);
  put(other, "brain/office.json", { app: "." });
  mkdirSync(join(other, "app"));
  mkdirSync(join(other, "elsewhere"));
  symlinkSync(join(other, "elsewhere"), join(other, "app", "brain"), "junction");
  assert.throws(() => lay(other), /app\/brain is a link/);
  assert.ok(!existsSync(join(other, "elsewhere", "shared.ts")));
});

// ── the pages' route ─────────────────────────────────────────────────────────────────────────────────────────────────

test("the pages' route: the bundle, the data and the order's files; 404 for the rest, and everywhere where /brain is off", { skip: needs }, async () => {
  const p = await product();
  put(p.root, "brain/orders/12/books.with-data.after.390.en.png", "png");
  put(p.root, "brain/orders/12/books.after.html", "<p>saved</p>");
  put(p.root, "brain/goals.md", "# Goals");
  const says = async (path, headers) => {
    const r = await p.get(path, headers);
    return [r.status, r.headers.get("content-type"), await r.text()];
  };
  assert.deepEqual(await says(""), [200, "text/html; charset=utf-8", "<!doctype html>THE BRAIN"]);
  assert.equal((await says("orders/12"))[2], "<!doctype html>THE BRAIN");
  assert.equal((await says("ui/brain.js"))[1], "text/javascript; charset=utf-8");
  assert.equal((await says("data/map.json"))[0], 200);
  assert.equal((await says("files/orders/12/books.with-data.after.390.en.png"))[1], "image/png");
  const saved = await p.get("files/orders/12/books.after.html");
  assert.equal(saved.headers.get("content-security-policy"), "sandbox allow-scripts");
  for (const no of ["ui/brain.mjs", "data/../office.json", "files/goals.md", "files/orders/12/../../goals.md", "files/shots/none.png", "data/version.json/x"]) assert.equal((await says(no))[0], 404, no);
  for (const other of ["api/issues", "api", "designsystem/live", "orders/12/sketch"]) assert.equal((await says(other))[0], 404, `${other} is never the Brain's own page in its own frame`);
  assert.equal((await says("designsystem"))[0], 200);
  process.env.BRAIN_ROUTE = "0";
  for (const path of ["", "version.json", "data/map.json", "ui/brain.js"]) assert.equal((await says(path))[0], 404, `off: ${path}`);
  assert.equal((await p.issues()).status, 404, "off: the issues");
  process.env.NODE_ENV = "development";
  assert.equal((await says(""))[0], 200, "a developer's machine");
});

test("the pages' route: the Brain as one file for an agent is text, behind the same guard", { skip: needs }, async () => {
  const p = await product();
  put(p.root, "apps/web/.brain/data/brain.md", "GENERATED");
  const r = await p.get("data/brain.md");
  assert.deepEqual([r.status, r.headers.get("content-type"), await r.text()], [200, "text/markdown; charset=utf-8", "GENERATED"]);
  assert.equal((await p.get("data/brain.mdx")).status, 404);
});

test("the pages' route: nothing is served through a link", { skip: needs }, async () => {
  const p = await product();
  const away = mkdtempSync(join(tmpdir(), "brain-away-"));
  made.push(away);
  put(away, "a.with-data.after.390.en.png", "not the repository's");
  mkdirSync(join(p.root, "brain/orders"), { recursive: true });
  symlinkSync(away, join(p.root, "brain/orders/13"), "junction");
  assert.equal((await p.get("files/orders/13/a.with-data.after.390.en.png")).status, 404);
  put(p.root, "kept/a.with-data.after.390.en.png", "the repository's, and no order's");
  symlinkSync(join(p.root, "kept"), join(p.root, "brain/orders/14"), "junction");
  assert.equal((await p.get("files/orders/14/a.with-data.after.390.en.png")).status, 404, "nor through one that stays inside it");
});

test("with BRAIN_PASSWORD set, every page, file and answer asks for it; the served commit is read without it", { skip: needs }, async () => {
  const p = await product({ BRAIN_PASSWORD: "a made-up word: with a colon" });
  github();
  const basic = (s) => ({ authorization: `Basic ${Buffer.from(s).toString("base64")}` });
  for (const path of ["", "map", "data/map.json", "ui/brain.js", "files/shots/a.png"]) {
    const r = await p.get(path);
    assert.equal(r.status, 401, path);
    assert.match(r.headers.get("www-authenticate"), /^Basic realm=/);
  }
  assert.equal((await p.issues()).status, 401);
  assert.equal((await p.get("", basic("anyone:another word"))).status, 401);
  assert.equal((await p.get("", { authorization: "Bearer x" })).status, 401);
  assert.equal((await p.get("", basic("anyone:a made-up word: with a colon"))).status, 200);
  assert.equal((await p.issues(basic(":a made-up word: with a colon"))).status, 200);
  assert.equal((await p.get("version.json")).status, 200, "programs read the served commit");
});

// ── the issues ───────────────────────────────────────────────────────────────────────────────────────────────────────

test("issues: with no token, a refusing GitHub or no repository named, the answer has no tasks and the pages fall back", { skip: needs }, async () => {
  const bare = await product();
  let asked = github({ open: [ISSUE(1, ["office"])] });
  const r = await bare.issues();
  assert.equal(r.status, 200, "never an error page");
  const d = await r.json();
  assert.equal(d.tasks, null);
  assert.equal(d.why, "no-token");
  assert.equal(asked.length, 0, "GitHub is not asked");
  // the pages' own reading of it: null, so every page shows what order.json says
  assert.ok(PAGE.includes(".then((d) => (d && Array.isArray(d.tasks) ? d : null))"));

  const refused = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  asked = github({ status: 401 });
  const [answer, said] = await quiet(async () => (await refused.issues()).json());
  assert.deepEqual([answer.tasks, answer.why], [null, "github-401"]);
  assert.ok(!JSON.stringify([answer, said]).includes("a-stand-in"), "the value is in no answer and no line");
  await quiet(() => refused.issues());
  assert.equal(asked.length, 2, "a failure is kept too: one read of each list, not one a request");

  const lost = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  put(lost.root, "brain/office.json", { repo: "not a repository" });
  assert.equal((await (await lost.issues()).json()).why, "no-repository");
});

test("issues: the shape the pages read, from issues labelled office only; what is not known is left out", { skip: needs }, async () => {
  const p = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  const days = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const asked = github({
    open: [
      ISSUE(12, ["office", "ready", "prio:2", "kind:change"], { body: "```\nMinutes: 999\n```\nDeadline: 2026-12-20\nMinutes: 45\nthe person's own words", assignees: { nodes: [{ login: "librarian" }] }, blockedBy: { nodes: [{ number: 9, state: "OPEN", repository: { nameWithOwner: "someone/library" } }, { number: 8, state: "CLOSED", repository: { nameWithOwner: "someone/library" } }, { number: 4, state: "OPEN", repository: { nameWithOwner: "someone/other" } }] } }),
      ISSUE(13, ["office", "ready", "accepted"]),
      ISSUE(14, ["bug", "ready"]),
    ],
    closed: [ISSUE(7, ["office", "on-test"], { state: "CLOSED", closedAt: days(2) }), ISSUE(6, ["office", "on-test"], { state: "CLOSED", closedAt: days(40) }), ISSUE(5, ["on-test"], { state: "CLOSED", closedAt: days(1) })],
  });
  const d = await (await p.issues()).json();
  assert.deepEqual(d.tasks.map((x) => x.n), [12, 13, 7], "no other team's issue, and none long landed");
  assert.deepEqual(d.tasks[0], { n: 12, title: "Order 12", url: "https://github.com/someone/library/issues/12", open: true, stage: "ready", prio: 2, assignees: ["librarian"], createdAt: "2026-11-01T08:00:00Z", deadline: "2026-12-20", minutes: 45, blockedBy: [9, "someone/other#4"] });
  assert.equal(d.tasks[1].stage, null, "two stage labels at once say nothing for sure");
  assert.equal(d.tasks[1].prio, 4, "no prio label counts as normal");
  for (const k of ["deadline", "minutes", "blockedBy", "place", "class", "why", "closedAt"]) assert.ok(!(k in d.tasks[1]), `${k} is left out, not invented`);
  assert.equal(d.tasks[2].open, false);
  assert.equal(d.ordered, false, "no clerk here: the page says the order is not computed");
  assert.match(d.source, /^someone\/library · \d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
  assert.ok(!JSON.stringify(d).includes("own words"), "an issue's text never leaves the server");
  assert.ok(asked.every((x) => x.url === "https://api.github.com/graphql" && x.init.headers.authorization === "Bearer a-stand-in" && x.init.redirect === "error" && !/mutation/.test(x.query)));
  assert.deepEqual(asked[0].variables.labels, ["office"]);
  assert.equal(asked[0].variables.clerk, false, "no comments are read where nothing orders them");
  assert.deepEqual(d.milestones, []);
  // every field of a task the pages use is one the endpoint sends
  const sends = new Set([...template("issues.route.ts").match(/type Task = \{([\s\S]*?)\n\};/)[1].matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]));
  const from = PAGE.indexOf("pages.issues = async");
  const uses = new Set([...PAGE.slice(from, PAGE.indexOf("const LIVE =", from)).matchAll(/\bx\.(\w+)/g)].map((m) => m[1]));
  for (const k of uses) assert.ok(sends.has(k), `the issues page reads ${k}`);
});

test("issues: an order's milestone, areas and time in each stage, and the open milestones with their counts", { skip: needs }, async (t) => {
  const p = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-02T10:00:00Z") });
  const event = (type, name, createdAt) => ({ __typename: `${type}Event`, createdAt, label: { name } });
  const timelineItems = { nodes: [event("Labeled", "ready", "2026-12-01T10:00:00Z"), event("Labeled", "not-ready", "2026-12-01T08:00:00Z"), event("Unlabeled", "not-ready", "2026-12-01T10:00:00Z"), event("Labeled", "prio:1", "2026-12-01T08:00:00Z"), null] };
  const asked = github({
    open: [ISSUE(1, ["office", "ready", "area:Desk"], { milestone: { title: "MVP 1" }, timelineItems }), ISSUE(2, ["office", "ready"])],
    closed: [ISSUE(3, ["office", "on-test"], { state: "CLOSED", closedAt: "2026-12-01T12:00:00Z", timelineItems: { nodes: [event("Labeled", "on-test", "2026-12-01T11:30:00Z")] } })],
    milestones: [{ title: "MVP 1", url: "u", dueOn: "2026-12-20T08:00:00Z", open: { totalCount: 2 }, closed: { totalCount: 5 } }, { title: "Later", url: "v", dueOn: null, open: { totalCount: 1 }, closed: { totalCount: 0 } }],
  });
  const d = await (await p.issues()).json();
  assert.deepEqual([d.tasks[0].milestone, d.tasks[0].areas, d.tasks[0].spent], ["MVP 1", ["desk"], { "not-ready": 120, ready: 1440 }]);
  for (const k of ["milestone", "areas", "spent"]) assert.ok(!(k in d.tasks[1]), `${k} is left out, not invented`);
  assert.deepEqual(d.tasks[2].spent, { "on-test": 30 }, "time ends when the issue was closed");
  assert.deepEqual(d.milestones, [{ title: "MVP 1", url: "u", due: "2026-12-20", open: 2, closed: 5 }, { title: "Later", url: "v", open: 1, closed: 0 }]);
  assert.deepEqual(asked.map((x) => x.variables.stones).sort(), [false, true], "asked once, with the open list");
});

test("issues: one read is shared and kept for a short while, then made again; too many requests are refused", { skip: needs }, async (t) => {
  const p = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-02T10:00:00Z") });
  let open;
  const asked = github({ open: [ISSUE(1, ["office", "ready"])], wait: new Promise((r) => (open = r)) });
  const many = [p.issues(), p.issues(), p.issues()];
  open();
  for (const r of await Promise.all(many)) assert.equal((await r.json()).tasks.length, 1);
  assert.equal(asked.length, 2, "one read of the open and one of the landed, for three pages");
  t.mock.timers.setTime(Date.parse("2026-12-02T10:00:59Z"));
  await p.issues();
  assert.equal(asked.length, 2);
  t.mock.timers.setTime(Date.parse("2026-12-02T10:01:01Z"));
  await p.issues();
  assert.equal(asked.length, 4, "after a minute it is read again");
  let last;
  for (let i = 0; i < 120; i += 1) last = await p.issues();
  assert.equal(last.status, 429);
  assert.equal(last.headers.get("retry-after"), "60");
  assert.equal(asked.length, 4, "a flood never reaches GitHub");
  t.mock.timers.setTime(Date.parse("2026-12-02T10:02:30Z"));
  assert.equal((await p.issues()).status, 200);
});

test("issues: a long list is read page by page, up to a limit that is said", { skip: needs }, async () => {
  const p = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  github({ open: Array.from({ length: 620 }, (_, i) => ISSUE(i + 1, ["office", "ready"])) });
  const d = await (await p.issues()).json();
  assert.equal(d.tasks.length, 500);
  assert.match(d.source, /only the 500 changed last$/);
});

test("issues: where the clerk's order.mjs is in the product, each task has its place, its class and its reason", { skip: needs }, async () => {
  const p = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  put(
    p.root,
    "brain/clerk/order.mjs",
    `export function order(issues, settings, today, clock) {
  if (!/^\\d{4}-\\d\\d-\\d\\d$/.test(today) || !/^\\d\\d:\\d\\d$/.test(clock) || settings.timezone !== "Asia/Riyadh" || settings.repos[0].repo !== "someone/library" || issues[0].repo !== "someone/library") throw new Error("asked wrongly");
  return { tasks: issues.slice().reverse().map((i, k) => ({ number: i.number, stage: i.number === 2 ? "accepted" : "ready", place: i.number === 1 ? null : k + 1, class: i.number === 1 ? "blocked" : "doable", reason: "prio 1 from #" + i.number })) };
}\n`,
  );
  const asked = github({ open: [ISSUE(1, ["office", "ready"]), ISSUE(2, ["office", "ready", "accepted"])] });
  const d = await (await p.issues()).json();
  assert.equal(d.ordered, true);
  assert.deepEqual(d.tasks.map((x) => [x.n, x.stage, x.place ?? null, x.class, x.why]), [[1, "ready", null, "blocked", "prio 1 from #1"], [2, "accepted", 1, "doable", "prio 1 from #2"]]);
  assert.equal(asked[0].variables.clerk, true, "the clerk reads the comments and the labels' history");

  const broken = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  put(broken.root, "brain/clerk/order.mjs", "export const order = () => { throw new Error('no'); };\n");
  github({ open: [ISSUE(1, ["office", "ready"])] });
  const [b, said] = await quiet(async () => (await broken.issues()).json());
  assert.deepEqual([b.ordered, b.tasks.length, "place" in b.tasks[0]], [false, 1, false], "a clerk that fails takes the order away, never the list");
  assert.match(said[0], /the clerk's order\.mjs could not order the tasks: no/);

  // the skill's own file, where the clerk itself runs from, comes before a copy that may be older
  const both = await product({ BRAIN_ISSUES_TOKEN: "a-stand-in" });
  for (const [at, why] of [["brain", "a copy"], [".agents/skills/brain", "the skill's own"]]) put(both.root, `${at}/clerk/order.mjs`, `export const order = (issues) => ({ tasks: issues.map((i) => ({ number: i.number, place: 1, class: "doable", reason: "${why}" })) });\n`);
  github({ open: [ISSUE(1, ["office", "ready"])] });
  assert.equal((await (await both.issues()).json()).tasks[0].why, "the skill's own");
});

test("no route writes: only GET is served, and no template asks GitHub to change anything", () => {
  for (const f of Object.keys(ROUTES)) {
    const t = template(f);
    assert.ok(!/export\s+(?:async\s+)?(?:function|const)\s+(POST|PUT|PATCH|DELETE)\b/.test(t), f);
    assert.ok(!/\bmutation\b/.test(t), f);
  }
});

// ── the pages of the product's own components ────────────────────────────────────────────────────────────────────────

test("the live route and the Brain's page agree: what is asked in the address, where a part stands, and none of it unguarded", () => {
  const live = template("live.page.tsx");
  const sent = /new URLSearchParams\(\{ part, (.+?) \}\)/.exec(PAGE)[1].split(",").map((x) => x.trim().split(":")[0]);
  assert.deepEqual(sent, ["lang", "dir", "width"]);
  for (const k of ["part", "lang", "dir"]) assert.ok(live.includes(`one("${k}")`), k);
  assert.ok(PAGE.includes('doc?.querySelector("[data-kit-part]")') && live.includes("data-kit-part={p.part}"));
  assert.ok(PAGE.includes("?part=none") && live.includes('data-kit-part="none"'));
  for (const f of ["live.page.tsx", "sketch.page.tsx"]) assert.match(template(f), /export default async function [^\n]+\n {2}if \(!on\(\) \|\| !letIn\(await headers\(\)\)\) notFound\(\);/, `${f}: the guard is its first line`);
  // nothing is exchanged by messages: the page reads its frame directly, on the same origin
  assert.ok(!/postMessage|addEventListener\("message"/.test(PAGE + live + template("sketch.page.tsx")));
});

test("the sketch route is left out of a build without the Brain by a condition the build itself reads", () => {
  const s = template("sketch.page.tsx");
  const cond = s.indexOf('if (process.env.BRAIN_ROUTE === "1" || process.env.NODE_ENV !== "production") {');
  assert.ok(cond > 0 && s.indexOf("import(`") > cond);
  assert.ok(s.includes("connect-src 'none'"));
});

test("a sketch from the product's components: each version's with its states, and no back end in it", async () => {
  const root = mkdtempSync(join(tmpdir(), "brain-sketch-"));
  made.push(root);
  execFileSync("git", ["-c", "init.defaultBranch=test", "init", "-q"], { cwd: root });
  put(root, "brain/office.json", { repo: "someone/library", app: "." });
  put(root, "app/page.tsx", "export default function P() { return null; }\n");
  const own = { states: { "with-data": { books: [] }, empty: {} } };
  put(root, "brain/orders/_form/sketch.tsx", template("form/sketch.tsx"));
  put(root, "brain/orders/_form/data.json", template("form/data.json"));
  put(root, "brain/orders/5/order.json", { stage: "proposed" });
  put(root, "brain/orders/5/sketch.tsx", template("form/sketch.tsx"));
  put(root, "brain/orders/5/data.json", own);
  put(root, "brain/orders/5/v2/sketch.tsx", "export default () => null;");
  put(root, "brain/orders/5/v2/data.json", { states: { empty: {} } });
  const files = ["sketch.tsx", "data.json", "v2/sketch.tsx", "v2/data.json", "order.json"].map((f) => `brain/orders/5/${f}`);
  const list = orders(root, [...files, "brain/orders/_form/sketch.tsx"]);
  assert.deepEqual(list.map((o) => [o.n, o.live]), [[5, [{ v: 1, file: "brain/orders/5/sketch.tsx", states: ["with-data", "empty"] }, { v: 2, file: "brain/orders/5/v2/sketch.tsx", states: ["empty"] }]]], "the form's folder is no order");
  assert.deepEqual((await review(root)).failed, []);
  put(root, "brain/orders/5/v2/sketch.tsx", 'import { cookies } from "next/headers";\nexport default async () => { await fetch("/api/books"); return null; };');
  rmSync(join(root, "brain/orders/5/data.json"));
  const { failed } = await review(root);
  assert.ok(failed.some((l) => l.startsWith("brain/orders/5/sketch.tsx: no data.json")));
  assert.ok(failed.some((l) => /v2\/sketch\.tsx: it calls out/.test(l)) && failed.some((l) => /v2\/sketch\.tsx: it imports a way to the back end/.test(l)));
  assert.deepEqual(sketchFaults(template("form/sketch.tsx")), []);
  for (const no of ["deep/er/sketch.tsx", "sketch.ts", "xsketch.tsx", "v2/pictures/sketch.tsx"]) assert.ok(!LIVE_SKETCH.test(no), no);
});

test("the kit of an app at the repository's root: found at its usual place, and each component's users named", () => {
  const root = mkdtempSync(join(tmpdir(), "brain-kit-"));
  made.push(root);
  put(root, "brain/office.json", { app: "." });
  put(root, "components/index.ts", 'export { Button } from "./button";\n');
  put(root, "brain/design.samples.json", [{ part: "button", covers: ["Button"], journey: "Lend", samples: [] }]);
  put(root, "app/page.tsx", "export default () => <Button>Lend</Button>;\n");
  put(root, "brain/orders/5/sketch.tsx", "export default () => <Button>Lend</Button>;\n");
  const k = components(root, ["components/index.ts", "app/page.tsx", "brain/orders/5/sketch.tsx"]);
  assert.equal(k.index, "components/index.ts");
  assert.deepEqual(k.list.map((c) => [c.name, c.part, c.files]), [["Button", "button", ["app/page.tsx"]]], "a sketch is no user of the kit");
});

test("the order's page asks the sketch route for the version, the state and the language it draws, only where there is one", () => {
  const at = PAGE.indexOf("const liveSketch = ");
  const code = PAGE.slice(at, PAGE.indexOf("\n  };\n", at) + 5);
  const liveSketch = new Function("BASE", "lang", `${code}; return liveSketch;`)("/brain", "ar");
  const o = { n: 5, live: [{ v: 2, file: "x", states: ["empty"] }] };
  assert.equal(liveSketch(o, { v: 2, screen: "shelf", state: "empty", l: "en" }), "/brain/orders/5/sketch?v=2&lang=en&screen=shelf&state=empty");
  assert.equal(liveSketch(o, { v: 1 }), null);
  assert.equal(liveSketch(o, { v: 2, state: "failed" }), null);
  assert.equal(liveSketch({ n: 6 }, {}), null, "data made by an older bundle");
  const asks = ["v", "screen", "state", "lang", "role"];
  for (const k of asks) assert.ok(template("sketch.page.tsx").includes(`one("${k}"`), k);
});

test("the issues page: by the clerk's classes and places where the order is computed, by stage alone where it is not", () => {
  const at = PAGE.indexOf("const issueGroups = ");
  const code = PAGE.slice(at, PAGE.indexOf("\n  };\n", at) + 5);
  const groups = new Function(`${code}; return issueGroups;`)();
  const tasks = [{ n: 1, stage: "ready", class: "doable", place: 2 }, { n: 2, stage: "ready", class: "doable", place: 1 }, { n: 3, stage: "accepted", class: "blocked" }, { n: 4, stage: "needs-human", class: "waiting-person", place: 3 }];
  const of = (g) => Object.fromEntries(g.map(([k, l]) => [k, l.map((x) => x.n)]));
  assert.deepEqual(of(groups(tasks, true)), { needsPerson: [4], doNow: [2, 1], waitingTurn: [], beingBuilt: [], officeTurn: [], noPlace: [3] });
  assert.deepEqual(of(groups(tasks, false)), { needsPerson: [1, 2, 4], beingBuilt: [3], officeTurn: [], noPlace: [] });
  const words = JSON.parse(readFileSync(join(SKILL, "brain-ui", "words.json"), "utf8"));
  for (const l of ["en", "ar"]) for (const k of ["doNow", "waitingTurn", "notOrdered", "ownComponents", "gLook"]) assert.ok(words[l][k], `${l} ${k}`);
  assert.ok(PAGE.includes('iss.ordered === true ? "" : ` · ${esc(t("notOrdered"))}`'));
});
