// A stand-in of `hermes kanban` for the dispatcher's tests: a board in one JSON file (FAKE_BOARD), with the answers'
// shapes of Hermes 0.23.1 (`create --json`, `list --json`, `show --json`, `runs --json`, as tried on its scratch copy),
// and words printed around the JSON as Hermes sometimes does. An idempotency key of a task not archived returns that
// task; a child waits in todo while a parent is not done. Every call is kept («calls»), with its standard input.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.env.FAKE_BOARD;
const b = JSON.parse(readFileSync(file, "utf8"));
const args = process.argv.slice(2);
const save = () => writeFileSync(file, JSON.stringify(b, null, 1));
const json = (v) => { save(); process.stdout.write(`(a word of Hermes's own)\n${JSON.stringify(v, null, 2)}\n`); process.exit(0); };
const fail = (why) => { save(); process.stderr.write(`${why}\n`); process.exit(1); };
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const row = ({ runs, key, parents, workspace, branch, maxRuntime, maxRetries, comments, ...t }) => t;
const call = { args };
b.calls.push(call);
if (args[0] === "--version") { save(); process.stdout.write(`${b.version ?? "Hermes Agent v0.23.1 (2026.9.24) · stable"}\n`); process.exit(0); }
if (args[0] === "usage") json(b.usage ?? {});
if (args[0] !== "kanban" || args[1] !== "--board") fail(`the stand-in of hermes knows «kanban --board <slug> …» alone: ${args.join(" ")}`);
if (args[2] !== "office") fail(`no board ${args[2]}`);
const [sub, ...rest] = args.slice(3);
const task = (id) => b.tasks.find((t) => t.id === id) ?? fail(`no task ${id}`);

if (sub === "list") json(b.tasks.filter((t) => rest.includes("--archived") || t.status !== "archived").map(row));
if (sub === "create") {
  const title = rest[0];
  if (title.startsWith("-")) fail(`a title that reads as an option: ${title}`);
  const key = flag("--idempotency-key");
  const same = key && b.tasks.find((t) => t.key === key && t.status !== "archived");
  if (same) json(row(same));
  const body = flag("--body-file") === "-" ? readFileSync(0, "utf8") : flag("--body") ?? "";
  call.stdin = body;
  const parents = [];
  for (let i = 0; i < rest.length; i++) if (rest[i] === "--parent") parents.push(rest[i + 1]);
  const ws = flag("--workspace");
  if (ws && !/^dir:\//.test(ws) && !/^dir:[A-Za-z]:\\/.test(ws)) fail("a dir: workspace must be absolute");
  if (flag("--branch") && !/^worktree/.test(ws ?? "")) fail("kanban: --branch is only valid with --workspace worktree");  // as Hermes 0.23.1 (kanban.py:353)
  const t = { id: `t_${String(b.next++).padStart(8, "0")}`, title, body, assignee: flag("--assignee"), created_by: flag("--created-by") ?? "user", comments: [], status: parents.every((p) => task(p).status === "done") ? "ready" : "todo",
    key, parents, workspace: ws, branch: flag("--branch"), maxRuntime: flag("--max-runtime"), maxRetries: flag("--max-retries"), runs: [], latest_summary: null, last_failure_error: null, created_at: b.next };
  b.tasks.push(t);
  json(row(t));
}
if (sub === "show") { const t = task(rest[0]); json({ task: row(t), latest_summary: t.latest_summary, parents: t.parents, children: [], comments: t.comments ?? [], events: [], runs: t.runs }); }
if (sub === "comment") { const t = task(rest[0]); (t.comments ??= []).push({ author: "user", body: rest[1] }); save(); process.stdout.write("Commented\n"); process.exit(0); }
if (sub === "runs") json(task(rest[0]).runs);
if (sub === "archive") { task(rest[0]).status = "archived"; save(); process.stdout.write("Archived\n"); process.exit(0); }
fail(`the stand-in of hermes does not know: ${args.join(" ")}`);
