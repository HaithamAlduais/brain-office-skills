// Helpers for the clerk's tests: a small world for the stand-in gh, settings in a scratch office
// home, and the clerk run against them. The clerk always runs with OFFICE_GH pointing at the
// stand-in, so no test reaches GitHub.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CLERK = join(HERE, "..", "..", "skills", "brain", "clerk", "clerk.mjs");
export const STAND_IN = join(HERE, "stand-in-gh.mjs");
export const REPO = "owner/trial";
export const NOW = "2026-11-28T09:00:00Z";
export const STAGES = ["proposed", "not-ready", "ready", "needs-human", "accepted", "on-test"];

let n = 0;
// An issue of the world, with every field the stand-in answers.
export function issue(number, fields = {}) {
  n += 1;
  return {
    id: `I_${number}_${n}`,
    number,
    title: fields.title || `Task ${number}`,
    body: fields.body || "",
    state: fields.state || "OPEN",
    author: fields.author === undefined ? "owner" : fields.author,
    association: fields.association || (fields.author && fields.author !== "owner" ? "NONE" : "OWNER"),
    createdAt: fields.createdAt || `2026-11-${String(10 + (number % 15)).padStart(2, "0")}T08:00:00Z`,
    updatedAt: fields.updatedAt || fields.closedAt || fields.createdAt || "2026-11-20T08:00:00Z",
    closedAt: fields.closedAt || null,
    labels: fields.labels || ["office"],
    assignees: fields.assignees || [],
    milestone: fields.milestone || null,
    blockedBy: (fields.blockedBy || []).map((b) => (typeof b === "number" ? { repo: REPO, number: b } : b)),
    comments: fields.comments || [],
    events: fields.events || [],
    pinned: !!fields.pinned,
  };
}

export function makeWorld({
  issues = [],
  collaborators = ["owner", "mate"],
  viewer = "owner",
  now = NOW,
  files = [],
  extraRepos = {},
  settings = {},
  pinLimit = 3,
  labelList,
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "clerk-test-"));
  const home = join(dir, "home");
  mkdirSync(home);
  const world = { viewer, now, pinLimit, repos: { [REPO]: { owner: "owner", collaborators, issues, files, labelList }, ...extraRepos } };
  writeFileSync(join(dir, "world.json"), JSON.stringify(world, null, 2));
  const config = join(home, "office.json");
  writeFileSync(config, JSON.stringify({ officeLogin: "owner", timezone: "UTC", passFirst: true, repos: [{ repo: REPO, test: "test" }], ...settings }, null, 2));
  writeFileSync(join(dir, "calls.jsonl"), "");

  return {
    dir,
    home,
    config,
    run(args, { now: at = now, env: extra = {}, cwd = dir } = {}) {
      const env = { ...process.env, OFFICE_GH: STAND_IN, OFFICE_STANDIN: dir, OFFICE_HOME: home, ...extra };
      delete env.OFFICE_CONFIG;
      delete env.OFFICE_GH_REST;
      if (env.OFFICE_GH !== STAND_IN) throw new Error("the stand-in gh is not in place: refusing to run");
      const r = spawnSync(process.execPath, [CLERK, ...args, "--now", at], { env, cwd, encoding: "utf8", windowsHide: true });
      return { code: r.status, out: r.stdout, err: r.stderr };
    },
    world() {
      return JSON.parse(readFileSync(join(dir, "world.json"), "utf8"));
    },
    issue(number, repo = REPO) {
      return this.world().repos[repo].issues.find((i) => i.number === number);
    },
    calls() {
      return readFileSync(join(dir, "calls.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    },
    writes() {
      return this.calls().filter((c) => c.method !== "GET" && !(c.path === "graphql" && !String(c.body.query).startsWith("mutation")));
    },
    clearCalls() {
      writeFileSync(join(dir, "calls.jsonl"), "");
    },
    state() {
      const f = join(home, "clerk-state.json");
      return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
    },
    forgetPass() {
      rmSync(join(home, "clerk-state.json"), { force: true });
    },
    edit(fn) {
      const w = this.world();
      fn(w.repos[REPO], w);
      writeFileSync(join(dir, "world.json"), JSON.stringify(w, null, 2));
    },
    setSettings(value) {
      writeFileSync(config, typeof value === "string" ? value : JSON.stringify(value, null, 2));
    },
    // The project's own brain/office.json, with no settings of the person's.
    asProject(value) {
      rmSync(config, { force: true });
      mkdirSync(join(dir, "project", "brain"), { recursive: true });
      mkdirSync(join(dir, "project", "src"), { recursive: true });
      writeFileSync(join(dir, "project", "brain", "office.json"), JSON.stringify(value));
      return join(dir, "project", "src");
    },
    remove() {
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function stageLabels(i) {
  return i.labels.filter((l) => STAGES.includes(l.toLowerCase())).sort();
}

// A comment the office wrote (its mark on the first line), as the world keeps it.
export function officeSays(mark, text, at = "2026-11-26T08:00:00Z", author = "owner") {
  return { author, body: `<!-- office:${mark} -->\n${text}`, createdAt: at };
}
