// A stand-in of `gh` for the dispatcher's tests: GitHub as one JSON file (FAKE_WORLD) beside a real bare git repository
// per product (its «origin»), so the dispatcher's real `git fetch`, `git push`, pull request and merge are exercised.
// It answers each call in the shape the dispatcher asks for (its --jq filters are not run: the stand-in knows them).
// Every call is kept in the file («calls»). No network.
//   world: { me, now, people: [logins], fail: { edit, close, mergeBlip, merge, secondStage },
//            repos: { "<owner/repo>": { origin, next, labels: [names],
//              issues: { "<n>": { number, title, body, state, labels, author, assoc, created_at, lastEditedAt, blockedBy: [n],
//                                 comments: [{ id, author, assoc, created_at, body }], events: [{ event, label, actor, created_at }] } },
//              pulls: { "<n>": { number, state, merged, base, headRef, author, assoc, title, body, merge_commit_sha, comments: [] } },
//              statuses: { "<sha>": { "<context>": { state, description } } } } }, calls: [argv…] }
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const file = process.env.FAKE_WORLD;
const w = JSON.parse(readFileSync(file, "utf8"));
const args = process.argv.slice(2);
w.calls.push(args);
(w.tokens ??= []).push(process.env.GH_TOKEN ?? null);  // the token each call was given, in its environment
const save = () => writeFileSync(file, JSON.stringify(w, null, 1));
const out = (v) => { save(); process.stdout.write(typeof v === "string" ? v : `${JSON.stringify(v)}\n`); process.exit(0); };
const lines = (list) => out(list.map((x) => JSON.stringify(x)).join("\n") + (list.length ? "\n" : ""));
const fail = (why) => { save(); process.stderr.write(`${why}\n`); process.exit(1); };
// an App's installation token (ghs_…) cannot ask who it is, as on GitHub
if (args[0] === "api" && args[1] === "user" && /^ghs_/.test(process.env.GH_TOKEN ?? "")) fail("HTTP 403: Resource not accessible by integration");
// git's credential helper, as gh answers it: the token of its environment, for the user x-access-token
if (args[0] === "auth" && args[1] === "git-credential") {
  if (args[2] === "get" && process.env.GH_TOKEN) out(`protocol=https\nhost=github.com\nusername=x-access-token\npassword=${process.env.GH_TOKEN}\n`);
  if (args[2] === "get") fail("");
  out("");
}
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const fields = () => Object.fromEntries(args.flatMap((a, i) => (a === "-f" ? [args[i + 1].split(/=(.*)/s).slice(0, 2)] : [])));
const tick = () => new Date((w.now += 1) * 1000).toISOString();
const repo = (name = flag("--repo")) => { const r = w.repos[name] ?? fail(`HTTP 404: no repository ${name}`); r.name = name; return r; };
const git = (bare, ...a) => execFileSync("git", ["-C", bare, ...a], { encoding: "utf8" }).trim();
const headOf = (r, ref) => { try { return git(r.origin, "rev-parse", `refs/heads/${ref}`); } catch { return ""; } };
const pullView = (r, p) => {
  const mv = w.fail.moveOnView;  // a hand's push in the moment between two reads of the office: the branch moves on the next view
  if (mv && mv.pull === p.number && (mv.seen = (mv.seen ?? 0) + 1) > mv.after) { git(r.origin, "update-ref", `refs/heads/${mv.ref}`, mv.sha); delete w.fail.moveOnView; }
  if (p.state === "open" && !p.headRepo) {
    p.head = headOf(r, p.headRef) || p.head;
    if (p.head) git(r.origin, "update-ref", `refs/pull/${p.number}/head`, p.head);  // as GitHub keeps it
  }
  return { number: p.number, state: p.state, merged: !!p.merged, draft: !!p.draft, base: p.base, head: p.head, headRef: p.headRef, headRepo: p.headRepo ?? r.name, author: p.author, assoc: p.assoc, body: p.body, merge_commit_sha: p.merge_commit_sha ?? null };
};
const stdin = () => readFileSync(0, "utf8");
const comment = (list, body) => list.push({ id: (w.nextComment = (w.nextComment ?? 0) + 1), author: w.me, assoc: "OWNER", created_at: tick(), body });

const [a, b] = args;
if (a === "api" && b === "user") out({ login: w.me });
if (a === "api" && b === "graphql") {
  const q = fields().query;
  const [, owner, name, n] = /owner:"([^"]+)",name:"([^"]+)"\)\{issue\(number:(\d+)\)/.exec(q) ?? [];
  out({ at: w.repos[`${owner}/${name}`]?.issues[n]?.lastEditedAt ?? null });
}
if (a === "api" && b === "-X" && args[2] === "POST") {
  const m = /^repos\/([^/]+\/[^/]+)\/statuses\/([0-9a-f]{40})$/.exec(args[3]);
  if (!m) fail(`the stand-in does not know POST ${args[3]}`);
  const f = fields();
  if (!["success", "failure", "error", "pending"].includes(f.state) || !f.context || (f.description ?? "").length > 140) fail("HTTP 422: Validation Failed");
  const r = repo(m[1]);
  r.statuses[m[2]] ??= {};
  r.statuses[m[2]][f.context] = { state: f.state, description: f.description ?? "" };
  out({ state: f.state, context: f.context });
}
if (a === "api") {
  const path = b === "--paginate" ? args[2] : b;
  const [route, query = ""] = path.split("?");
  const q = Object.fromEntries(query.split("&").filter(Boolean).map((x) => x.split("=").map(decodeURIComponent)));
  let m;
  if ((m = /^repos\/([^/]+\/[^/]+)\/issues$/.exec(route))) {
    const r = repo(m[1]);
    lines(Object.values(r.issues).filter((i) => (q.state === "all" || i.state === q.state) && (!q.labels || i.labels.includes(q.labels)))
      .map((i) => (q.since && !String(flag("--jq")).includes("body") ? { number: i.number } : { number: i.number, title: i.title, body: i.body, labels: i.labels, author: i.author, assoc: i.assoc, milestone: i.milestone ?? null, due: i.due ?? null, about: null, waits: (i.blockedBy ?? []).filter((x) => r.issues[x]?.state === "open").length, created_at: i.created_at, updated_at: i.created_at })));
  }
  if ((m = /^repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/comments$/.exec(route))) {
    const r = repo(m[1]);
    lines((r.issues[m[2]] ?? r.pulls[m[2]] ?? fail("HTTP 404")).comments);
  }
  if ((m = /^repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/events$/.exec(route))) lines((repo(m[1]).issues[m[2]] ?? fail("HTTP 404")).events);
  if ((m = /^repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/dependencies\/blocked_by$/.exec(route))) {
    const r = repo(m[1]);
    lines((r.issues[m[2]].blockedBy ?? []).filter((x) => r.issues[x]).map((x) => ({ number: x, state: r.issues[x].state, repo: r.name })));
  }
  if ((m = /^repos\/([^/]+\/[^/]+)\/issues\/(\d+)$/.exec(route))) {
    const it = repo(m[1]).issues[m[2]];
    if (!String(flag("--jq") ?? "").includes("comments")) out(it.labels);
    // the office's fresh read before a write; a person's word may come just then (fail.personWord: the issue's number)
    if (w.fail.personWord === Number(m[2])) { delete w.fail.personWord; it.comments.push({ id: 9000 + it.comments.length, author: "a-person", assoc: "COLLABORATOR", created_at: tick(), body: "wait, one more thing" }); }
    out({ labels: it.labels, comments: it.comments.length });
  }
  if ((m = /^repos\/([^/]+\/[^/]+)\/labels$/.exec(route))) out(repo(m[1]).labels.join("\n") + "\n");
  if ((m = /^repos\/([^/]+\/[^/]+)\/collaborators\/([^/]+)$/.exec(route))) { if (w.people.includes(m[2])) out(""); fail("gh: Not Found (HTTP 404)"); }
  // the pull request that put a commit on its base (by its merge commit alone: the stand-in knows no rebase)
  if ((m = /^repos\/([^/]+\/[^/]+)\/commits\/([0-9a-f]{40})\/pulls$/.exec(route))) lines(Object.values(repo(m[1]).pulls).filter((p) => p.merged && (p.commits ?? [p.merge_commit_sha]).includes(m[2])).map((p) => ({ base: p.base })));
  if ((m = /^repos\/([^/]+\/[^/]+)\/pulls$/.exec(route))) {
    const r = repo(m[1]);
    if (q.state === "closed") lines(Object.values(r.pulls).filter((p) => p.merged && p.base === q.base && !p.commits).map((p) => ({ sha: p.merge_commit_sha })));
    lines(Object.values(r.pulls).filter((p) => p.state === q.state && p.base === q.base).map((p) => { const v = pullView(r, p); return { number: v.number, title: p.title, body: p.body, draft: !!p.draft, head: v.head, headRef: p.headRef, headRepo: v.headRepo, author: p.author, assoc: p.assoc }; }));
  }
  if ((m = /^repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files$/.exec(route))) {
    const r = repo(m[1]);
    const p = r.pulls[m[2]];
    const v = pullView(r, p);
    out(git(r.origin, "diff", "--name-only", `${p.baseAtOpen}...${v.head}`) + "\n");
  }
  if ((m = /^repos\/([^/]+\/[^/]+)\/pulls\/(\d+)$/.exec(route))) { const r = repo(m[1]); out(pullView(r, r.pulls[m[2]] ?? fail("HTTP 404"))); }
  if ((m = /^repos\/([^/]+\/[^/]+)\/commits\/([0-9a-f]{40})\/status$/.exec(route))) {
    const all = Object.entries(repo(m[1]).statuses[m[2]] ?? {}).map(([context, s]) => ({ context, state: s.state }));
    out({ state: !all.length ? "pending" : all.every((s) => s.state === "success") ? "success" : "failure", statuses: all });
  }
  fail(`the stand-in of gh does not know: api ${path}`);
}
if (a === "repo" && b === "clone") { execFileSync("git", ["clone", "--quiet", repo(args[2]).origin, args[3]]); out(""); }
if (a === "label" && b === "create") { repo().labels.push(args[2]); out(""); }
if (a === "issue" && b === "create") {
  // as an App's own issue reads: its author is none of the repository's people
  const r = repo();
  const labels = flag("--label").split(",");
  for (const l of labels) if (!r.labels.includes(l)) fail(`could not add label: '${l}' not found`);
  const n = (r.next += 1);
  const at = tick();
  r.issues[n] = { number: n, title: flag("--title"), body: stdin(), state: "open", labels, author: w.me, assoc: "NONE", created_at: at, lastEditedAt: null, blockedBy: [], comments: [], events: labels.map((label) => ({ event: "labeled", label, actor: w.me, created_at: at })) };
  out(`https://github.com/${flag("--repo")}/issues/${n}
`);
}
if (a === "issue" && b === "comment") {
  if (flag("--body-file") !== "-") fail("the body is read from standard input");
  comment(repo().issues[args[2]].comments, stdin());
  out("");
}
if (a === "issue" && b === "edit") {
  if (w.fail.edit > 0) { w.fail.edit -= 1; fail("HTTP 502: a made failure"); }
  const it = repo().issues[args[2]];
  for (const off of (flag("--remove-label") ?? "").split(",").filter(Boolean)) {
    if (!it.labels.includes(off)) continue;
    it.labels = it.labels.filter((l) => l !== off);
    it.events.push({ event: "unlabeled", label: off, actor: w.me, created_at: tick() });
  }
  const add = flag("--add-label");
  if (add && !repo().labels.includes(add)) fail(`could not add label: '${add}' not found`);
  if (add && !it.labels.includes(add)) { it.labels.push(add); it.events.push({ event: "labeled", label: add, actor: w.me, created_at: tick() }); }
  if (w.fail.secondStage) { it.labels.push(w.fail.secondStage); delete w.fail.secondStage; }  // a person's label, set in the same moment
  out("");
}
if (a === "issue" && b === "close") {
  if (w.fail.close > 0) { w.fail.close -= 1; fail("HTTP 502: a made failure"); }
  const it = repo().issues[args[2]];
  if (it.state !== "closed") { it.state = "closed"; it.events.push({ event: "closed", actor: w.me, created_at: tick() }); }
  out("");
}
if (a === "pr" && b === "list") {
  const r = repo();
  out(Object.values(r.pulls).filter((p) => p.state === flag("--state") && p.headRef === flag("--head")).map((p) => ({ number: p.number, isCrossRepository: !!p.headRepo && p.headRepo !== r.name, author: { login: p.author } })));
}
if (a === "pr" && b === "close") {
  const p = repo().pulls[args[2]];
  p.state = "closed";
  p.comments.push({ id: (w.nextComment = (w.nextComment ?? 0) + 1), author: w.me, assoc: "OWNER", created_at: tick(), body: flag("--comment") ?? "" });
  out("");
}
if (a === "pr" && b === "create") {
  const r = repo();
  const head = headOf(r, flag("--head"));
  if (!head) fail(`pull request create failed: the branch ${flag("--head")} is not on GitHub`);
  const n = (r.next += 1);
  r.pulls[n] = { number: n, state: "open", merged: false, base: flag("--base"), headRef: flag("--head"), head, baseAtOpen: headOf(r, flag("--base")), author: w.me, assoc: "OWNER", title: flag("--title"), body: stdin(), comments: [] };
  git(r.origin, "update-ref", `refs/pull/${n}/head`, head);
  out(`https://github.com/${flag("--repo")}/pull/${n}\n`);
}
if (a === "pr" && b === "comment") { comment(repo().pulls[args[2]].comments, stdin()); out(""); }
if (a === "pr" && b === "merge") {
  const r = repo();
  const p = r.pulls[args[2]];
  if (w.fail.mergeBlip > 0) { w.fail.mergeBlip -= 1; fail("HTTP 502: Bad Gateway"); }
  if (w.fail.merge) fail(String(w.fail.merge).replace("$GH_TOKEN", process.env.GH_TOKEN ?? ""));  // (a refusal may say the token)
  const v = pullView(r, p);
  if (flag("--match-head-commit") !== v.head) fail("Head branch was modified. Review and try the merge again.");
  if (p.state !== "open") fail(`Pull request #${p.number} is not open`);
  const base = headOf(r, p.base);
  // always a merge commit of its own, as «--merge» makes it
  const tree = git(r.origin, "merge-tree", "--write-tree", base, v.head);
  const merged = git(r.origin, "commit-tree", tree.split("\n")[0], "-p", base, "-p", v.head, "-m", `Merge #${p.number}`);
  git(r.origin, "update-ref", `refs/heads/${p.base}`, merged, base);
  if (args.includes("--delete-branch")) git(r.origin, "update-ref", "-d", `refs/heads/${p.headRef}`);
  Object.assign(p, { state: "closed", merged: true, head: v.head, merge_commit_sha: merged });
  out("");
}
fail(`the stand-in of gh does not know: ${args.join(" ")}`);
