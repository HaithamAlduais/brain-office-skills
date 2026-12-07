// What the dispatcher's tests stand on: a made-up product with a real bare git repository as its GitHub, the stand-ins of
// `gh` (fake-gh.mjs) and of `hermes kanban` (fake-hermes.mjs), the office's settings, and one pass at a time, run as its
// timer runs it. A test plays the worker by committing in the folder it was given and ending its task, and plays the
// person by changing the issue. No network, no model.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSettings } from "../../skills/brain/hermes/dispatch.mjs";
import { ROLES, entryHash } from "../../skills/brain/hermes/settings.mjs";

export const VERSION = "Hermes Agent v0.23.1 (2026.9.24) · stable";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const HERMES = join(HERE, "..", "..", "skills", "brain", "hermes");
export const DISPATCH = join(HERMES, "dispatch.mjs");
export const REPO = "o/trial";
export const STAGES = ["proposed", "not-ready", "ready", "needs-human", "accepted", "on-test"];
export const WHO = { GIT_AUTHOR_NAME: "a-test", GIT_AUTHOR_EMAIL: "a-test@example.invalid", GIT_COMMITTER_NAME: "a-test", GIT_COMMITTER_EMAIL: "a-test@example.invalid" };
export const git = (dir, ...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...WHO } }).trim();
export const PICS = (n) => [`brain/orders/${n}/list.with-data.after.390.en.png`, `brain/orders/${n}/list.with-data.after.1280.en.png`];
export const SKETCH = (n) => ({ [`brain/orders/${n}/sketch.md`]: "# The list keeps its filter\n\n## After\n1. the filter stays\n\n## Checks\n- given a member, when they come back, then the filter is still there\n- given no sign-in, when they open it, then it is refused\n\n## Open questions\n",
  [PICS(n)[0]]: "png", [PICS(n)[1]]: "png" });

export function office({ issues = [], repoExtra = {}, settingsExtra = {}, people = ["the-office", "a-person"], daily = {}, proven = [...ROLES, ...Object.keys(daily)] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "office-dispatch-"));
  const origin = join(dir, "origin.git");
  const seed = join(dir, "seed");
  git(dir, "init", "--quiet", "--bare", origin);
  git(dir, "init", "--quiet", "-b", "test", seed);
  mkdirSync(join(seed, "brain"), { recursive: true });
  writeFileSync(join(seed, "README.md"), "a made-up product\n");
  writeFileSync(join(seed, "AGENTS.md"), "the test branch's own instructions\n");
  writeFileSync(join(seed, "brain", "map.json"), "{}\n");
  git(seed, "add", "-A");
  git(seed, "commit", "--quiet", "-m", "the start");
  git(seed, "push", "--quiet", origin, "test", "test:main");
  const paths = { world: join(dir, "world.json"), board: join(dir, "board.json"), settings: join(dir, "office.json"), lock: join(dir, "dispatch.lock") };
  const world = { me: "the-office", now: 1_800_000_000, people, fail: {}, calls: [], repos: { [REPO]: { origin, next: 100, labels: [], issues: {}, pulls: {}, statuses: {} } } };
  writeFileSync(paths.world, JSON.stringify(world));
  writeFileSync(paths.board, JSON.stringify({ next: 1, tasks: [], calls: [] }));
  writeFileSync(paths.settings, JSON.stringify({ officeLogin: "the-office", sharedLogin: false, sketchLimit: 7, sentBackStop: 0.3,
    repos: [{ repo: REPO, test: "test", live: "main", checks: "npm run checks", checksFiles: ["package.json"], clone: join(dir, "clean"), workdir: join(dir, "agents"), ...repoExtra }],
    roles: Object.fromEntries(ROLES.map((r) => [r, { model: { provider: "openai-codex", model: "a-model" }, ...{ sketcher: { maxRuntime: "30m", maxRetries: 2 }, builder: { maxRuntime: "2h", maxRetries: 2 }, checker: { maxRuntime: "1h", maxRetries: 2 }, founder: { maxRuntime: "2h", maxRetries: 1 } }[r] }]).concat(Object.entries(daily).map(([r, at]) => [r, { at, model: { provider: "openai-codex", model: "a-model" } }]))),
    ...settingsExtra }));
  const read = (f) => JSON.parse(readFileSync(f, "utf8"));
  const change = (f, fn) => { const v = read(f); fn(v); writeFileSync(f, JSON.stringify(v)); };
  /** setup.sh's probes, as if they ran: a passing row for each role named, of the settings as they stand now */
  const prove = (roles, over = {}) => {
    const s = loadSettings(paths.settings);
    writeFileSync(join(dir, "model-check.json"), JSON.stringify({ rows: Object.fromEntries(roles.map((r) => [r, { role: r, hash: entryHash(s, r), hermes: VERSION, passed: true, probes: { answer: { passed: true }, tool: { passed: true } }, ...over[r] }])) }));
  };
  prove(proven);
  const tick = (w) => new Date((w.now += 1) * 1000).toISOString();
  const o = {
    dir, origin, paths, prove,
    /** One pass, as the timer runs it: its arguments, and an object last for more of its environment. */
    pass(...more) {
      const extra = typeof more.at(-1) === "object" ? more.pop() : {};
      const r = spawnSync(process.execPath, [DISPATCH, ...more], { encoding: "utf8", timeout: 900000,
        env: { ...process.env, ...WHO, ...extra, OFFICE_SETTINGS: paths.settings, OFFICE_LOCK: paths.lock, OFFICE_GH: JSON.stringify([process.execPath, join(HERE, "fake-gh.mjs")]),
          OFFICE_HERMES: JSON.stringify([process.execPath, join(HERE, "fake-hermes.mjs")]), FAKE_WORLD: paths.world, FAKE_BOARD: paths.board } });
      return { status: r.status, said: `${r.stdout}${r.stderr}${r.error ? ` (${r.error.code})` : ""}` };
    },
    world: () => read(paths.world),
    issue: (n) => read(paths.world).repos[REPO].issues[n],
    pull: (n) => read(paths.world).repos[REPO].pulls[n],
    pulls: () => Object.values(read(paths.world).repos[REPO].pulls),
    statuses: (sha) => read(paths.world).repos[REPO].statuses[o.pushed(sha)] ?? {},
    /** The head the office pushed for a builder's commit: its own last commit, where the order stands, on top of it; else the
     *  commit itself. */
    pushed(sha) {
      for (const line of git(origin, "log", "--all", "--format=%H %P").split("\n")) {
        const [own, ...parents] = line.split(" ");
        if (parents.length === 1 && parents[0] === sha && git(origin, "diff", "--name-only", sha, own).split("\n").every((f) => /^brain\/orders\/\d+\/(order|pulls)\.json$/.test(f))) return own;
      }
      return sha;
    },
    tasks: () => read(paths.board).tasks,
    /** The newest live task of a title, with the branch its body names (Hermes takes `--branch` for worktree tasks only). */
    task: (prefix) => {
      const t = read(paths.board).tasks.filter((x) => x.title.startsWith(prefix) && x.status !== "archived").at(-1);
      return t && { ...t, branch: /on the branch ([^\s,()]+)/.exec(t.body ?? "")?.[1] };
    },
    calls: () => read(paths.world).calls,
    comments: (id) => (read(paths.board).tasks.find((t) => t.id === id).comments ?? []).map((c) => c.body),
    boardCalls: () => read(paths.board).calls,
    add(n, { title = `order ${n}`, body = "", labels = ["office", "not-ready"], author = "a-person", assoc = "COLLABORATOR", blockedBy = [], lastEditedAt = null, milestone = null, due = null } = {}) {
      change(paths.world, (w) => {
        const at = tick(w);
        w.repos[REPO].issues[n] = { number: n, title, body, state: "open", labels, author, assoc, created_at: at, lastEditedAt, blockedBy, milestone, due, comments: [],
          events: labels.map((label) => ({ event: "labeled", label, actor: author, created_at: at })) };
      });
    },
    say(n, words, { author = "a-person", assoc = "COLLABORATOR" } = {}) {
      change(paths.world, (w) => { const list = (w.repos[REPO].issues[n] ?? w.repos[REPO].pulls[n]).comments; list.push({ id: list.length + 1000, author, assoc, created_at: tick(w), body: words }); });
    },
    stage(n, to, actor = "a-person") {
      change(paths.world, (w) => {
        const i = w.repos[REPO].issues[n];
        for (const l of i.labels.filter((x) => STAGES.includes(x))) i.events.push({ event: "unlabeled", label: l, actor, created_at: tick(w) });
        i.labels = [...i.labels.filter((x) => !STAGES.includes(x)), to];
        i.events.push({ event: "labeled", label: to, actor, created_at: tick(w) });
      });
    },
    tap(n, actor = "a-person") { change(paths.world, (w) => { const i = w.repos[REPO].issues[n]; i.labels = i.labels.filter((l) => l !== "proposed"); i.events.push({ event: "unlabeled", label: "proposed", actor, created_at: tick(w) }); }); },
    fail(what, v) { change(paths.world, (w) => { w.fail[what] = v; }); },
    /** The worker: commits in the folder its task names, then ends its task as kanban_complete or kanban_block leaves it. */
    commit(dir_, files, message = "the work") {
      for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(dir_, p)), { recursive: true }); writeFileSync(join(dir_, p), text); }
      git(dir_, "add", "-A");
      git(dir_, "commit", "--quiet", "-m", message);
      return git(dir_, "rev-parse", "HEAD");
    },
    complete(id, summary, metadata) {
      // a builder's text names the screens it touches, as its role asks; a test about that line writes it itself
      if (metadata?.prBody !== undefined && !/^Screens touched:/m.test(metadata.prBody) && !metadata.noScreens) metadata = { ...metadata, prBody: `${metadata.prBody}\n\nScreens touched: none` };
      // a checker names the head its task gave it: where a test says the builder's commit, the office's on top of it
      if (metadata?.verdict && metadata.head) metadata = { ...metadata, head: o.pushed(metadata.head) };
      change(paths.board, (b) => {
        const t = b.tasks.find((x) => x.id === id);
        Object.assign(t, { status: "done", latest_summary: summary });
        t.runs.push({ id: t.runs.length + 1, profile: t.assignee, outcome: "completed", status: "completed", summary, metadata });
        for (const c of b.tasks) if (c.status === "todo" && c.parents.every((p) => b.tasks.find((x) => x.id === p).status === "done")) c.status = "ready";
      });
    },
    block(id, reason) {
      change(paths.board, (b) => {
        const t = b.tasks.find((x) => x.id === id);
        Object.assign(t, { status: "blocked", latest_summary: reason });
        t.runs.push({ id: t.runs.length + 1, profile: t.assignee, outcome: "blocked", status: "blocked", summary: reason, metadata: null });
      });
    },
    folderOf: (t) => t.workspace.slice(4),
    /** A person (or a hand) pushes to a branch on GitHub's copy; onto the test branch by a pull request of theirs, unless `alone`. */
    pushOnOrigin(branch, files, { alone = false } = {}) {
      const w = join(dir, `hand-${Math.random().toString(36).slice(2)}`);
      git(dir, "clone", "--quiet", "--branch", branch, origin, w);
      const sha = o.commit(w, files, "a push by a hand");
      git(w, "push", "--quiet", "origin", branch);
      if (branch === "test" && !alone) change(paths.world, (x) => { const r = x.repos[REPO]; const n = (r.next += 1); r.pulls[n] = { number: n, state: "closed", merged: true, base: "test", headRef: `hand-${n}`, head: sha, author: "a-person", assoc: "COLLABORATOR", title: "by a hand", body: "", merge_commit_sha: sha, comments: [] }; });
      return sha;
    },
    onOrigin: (ref, path) => { try { return git(origin, "show", `${ref}:${path}`); } catch { return null; } },
    close: () => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }),  // (a git just ended may still hold a file on Windows)
  };
  for (const i of issues) o.add(i.number, i);
  return o;
}
export const stageOf = (issue) => issue.labels.filter((l) => STAGES.includes(l));
export const markersOf = (issue) => issue.comments.filter((c) => c.author === "the-office").map((c) => c.body.split("\n")[0]);
/** One order sketched and its sketch merged into test: the issue ready. */
export function sketched(o, n, env = {}) {
  o.pass(env);
  const s = o.task(`[office ${REPO}#${n} sketch 1]`);
  o.commit(o.folderOf(s), SKETCH(n), "the sketch");
  o.complete(s.id, "two screens", { branch: s.branch, kind: "change", screensTouched: ["list"], versions: 1, pictures: PICS(n), gaps: "no gaps" });
  o.pass(env);
  o.complete(o.task(`[office ${REPO}#${n} eyes 1]`).id, "looked", { gaps: "no gaps" });
  return o.pass(env);
}
