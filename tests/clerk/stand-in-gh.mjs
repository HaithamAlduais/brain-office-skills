#!/usr/bin/env node
// A stand-in for the `gh` program, for the clerk's tests: it answers exactly the requests the
// clerk makes, from a small world kept in <OFFICE_STANDIN>/world.json, writes what the clerk
// writes back into that world, and records every call in calls.jsonl. Anything else it is
// asked exits 97, so a request the tests did not foresee cannot pass unseen. It never talks
// to GitHub.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.OFFICE_STANDIN;
if (!dir) {
  process.stderr.write("stand-in gh: OFFICE_STANDIN is not set\n");
  process.exit(97);
}
const worldFile = join(dir, "world.json");
const world = JSON.parse(readFileSync(worldFile, "utf8"));
const args = process.argv.slice(2);

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function fail(text, code = 1) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

if (args[0] !== "api" || args[2] !== "-X") fail(`stand-in gh: no answer for: ${args.join(" ")}`, 97);
const path = args[1];
const method = args[3];
const withInput = args[4] === "--input" && args[5] === "-";
if (args.length !== (withInput ? 6 : 4)) fail(`stand-in gh: no answer for: ${args.join(" ")}`, 97);
const body = withInput ? JSON.parse(readStdin() || "null") : undefined;
appendFileSync(join(dir, "calls.jsonl"), `${JSON.stringify({ method, path, body })}\n`);

const now = world.now;
let changed = false;
const save = () => {
  if (changed) writeFileSync(worldFile, JSON.stringify(world, null, 2));
};
const answer = (value) => {
  save();
  process.stdout.write(`${JSON.stringify(value)}\n`);
  process.exit(0);
};
const refuse = (message) => {
  process.stdout.write(`${JSON.stringify({ data: null, errors: [{ message }] })}\n`);
  fail(`gh: ${message}`);
};
const lower = (s) => String(s).toLowerCase();
const hasLabel = (issue, name) => issue.labels.some((l) => lower(l) === lower(name));

function repoOf(full) {
  const r = world.repos[full];
  if (!r) {
    process.stdout.write(`${JSON.stringify({ data: { repository: null }, errors: [{ message: `Could not resolve to a Repository with the name '${full}'.` }] })}\n`);
    fail(`gh: Could not resolve to a Repository with the name '${full}'.`);
  }
  return r;
}

function issueOf(repo, number) {
  const issue = repo.issues.find((i) => i.number === Number(number));
  if (!issue) fail("gh: Not Found (HTTP 404)");
  return issue;
}

// Every comment gets a node id and a number id, the first time the world is read.
function ids(full, issue) {
  (issue.comments || []).forEach((c, i) => {
    if (!c.id) {
      c.id = `IC_${full}_${issue.number}_${i + 1}`;
      changed = true;
    }
    if (c.databaseId == null) {
      c.databaseId = Number(`${issue.number}${String(i + 1).padStart(4, "0")}`);
      changed = true;
    }
  });
}

function association(r, login) {
  if (!login) return "NONE";
  if (lower(login) === lower(r.owner)) return "OWNER";
  if ((r.collaborators || []).some((c) => lower(c) === lower(login))) return "COLLABORATOR";
  return "NONE";
}

function stateOfBlocker(b) {
  if (b.state) return b.state;
  const r = world.repos[b.repo];
  const other = r && r.issues.find((i) => i.number === b.number);
  return other ? other.state : "OPEN";
}

function history(full, issue) {
  const r = world.repos[full];
  ids(full, issue);
  const comments = issue.comments || [];
  const events = issue.events || [];
  const last = comments.slice(-(world.commentPage || 100));
  return {
    comments: {
      totalCount: comments.length,
      nodes: last.map((c) => ({
        id: c.id,
        databaseId: c.databaseId,
        author: c.author ? { login: c.author } : null,
        authorAssociation: c.association || association(r, c.author),
        body: c.body,
        createdAt: c.createdAt,
        url: c.url || `https://github.com/${full}/issues/${issue.number}#issuecomment-${c.databaseId}`,
        reactions: { nodes: (c.reactions || []).map((x) => ({ content: x.content, user: { login: x.user } })) },
      })),
    },
    timelineItems: {
      nodes: events.slice(-100).map((e) => ({
        __typename: e.type === "labeled" ? "LabeledEvent" : "UnlabeledEvent",
        createdAt: e.at,
        actor: e.actor ? { login: e.actor } : null,
        label: { name: e.label },
      })),
    },
  };
}

function node(full, issue) {
  // A blocker the world marks `hidden` is one the reader cannot see: counted, not listed.
  const blockers = issue.blockedBy || [];
  return {
    id: issue.id,
    number: issue.number,
    title: issue.title,
    body: issue.body,
    url: `https://github.com/${full}/issues/${issue.number}`,
    createdAt: issue.createdAt,
    state: issue.state,
    author: issue.author ? { login: issue.author } : null,
    authorAssociation: issue.association || "NONE",
    assignees: { nodes: (issue.assignees || []).map((login) => ({ login })) },
    labels: { nodes: issue.labels.map((name) => ({ name })) },
    milestone: issue.milestone ? { number: 1, title: issue.milestone.title || "M", dueOn: issue.milestone.dueOn || null, description: issue.milestone.description || "" } : null,
    blockedBy: {
      nodes: blockers
        .filter((b) => !b.hidden)
        .map((b) => ({
          id: ((world.repos[b.repo] || { issues: [] }).issues.find((i) => i.number === b.number) || { id: `I_${b.repo}_${b.number}` }).id,
          number: b.number,
          state: stateOfBlocker(b),
          url: `https://github.com/${b.repo}/issues/${b.number}`,
          repository: { nameWithOwner: b.repo },
        })),
    },
    issueDependenciesSummary: { totalBlockedBy: blockers.length },
    ...history(full, issue),
  };
}

// An issue's number id, the same across the world's repositories.
const dbId = (full, issue) => (Object.keys(world.repos).indexOf(full) + 1) * 1000000 + issue.number;

function restIssue(full, issue) {
  const blockers = issue.blockedBy || [];
  return {
    id: dbId(full, issue),
    number: issue.number,
    node_id: issue.id,
    title: issue.title,
    body: issue.body,
    state: issue.state.toLowerCase(),
    user: issue.author ? { login: issue.author } : null,
    author_association: issue.association || "NONE",
    labels: issue.labels.map((name) => ({ name })),
    assignees: (issue.assignees || []).map((login) => ({ login })),
    milestone: issue.milestone ? { number: 1, title: issue.milestone.title || "M", due_on: issue.milestone.dueOn || null, description: issue.milestone.description || "" } : null,
    created_at: issue.createdAt,
    closed_at: issue.closedAt || null,
    updated_at: issue.updatedAt || issue.createdAt,
    html_url: `https://github.com/${full}/issues/${issue.number}`,
    repository_url: `https://api.github.com/repos/${full}`,
    issue_dependencies_summary: { blocked_by: blockers.filter((b) => stateOfBlocker(b) !== "CLOSED").length, total_blocked_by: blockers.length },
  };
}

function page(list, after, size) {
  const start = after ? Number(after) : 0;
  const nodes = list.slice(start, start + size);
  return { pageInfo: { hasNextPage: start + size < list.length, endCursor: String(start + size) }, nodes };
}

function byNodeId(id) {
  for (const [full, r] of Object.entries(world.repos)) {
    const issue = r.issues.find((i) => i.id === id);
    if (issue) return { full, r, issue };
  }
  return null;
}

// Does `from` wait for `to`, at any depth, by the world's «blocked by»?
function waitsFor(fromFull, from, toFull, to, seen = new Set()) {
  const key = `${lower(fromFull)}#${from.number}`;
  if (seen.has(key)) return false;
  seen.add(key);
  for (const b of from.blockedBy || []) {
    if (lower(b.repo) === lower(toFull) && b.number === to.number) return true;
    const r = world.repos[b.repo];
    const next = r && r.issues.find((i) => i.number === b.number);
    if (next && waitsFor(b.repo, next, toFull, to, seen)) return true;
  }
  return false;
}

const withLabels = (list, labels) => (labels ? list.filter((i) => labels.every((l) => hasLabel(i, l))) : list);

// A cloud session's proxy: GraphQL refused as a whole, REST answered.
if (path === "graphql" && world.graphqlRefused) fail("gh: HTTP 403: Forbidden (https://api.github.com/graphql)");
if (path === "user" && world.userRefused) fail("gh: GitHub access to this path is not enabled for this session (HTTP 403)");
if (path === "user" && method === "GET") answer({ login: world.viewer });

if (path === "graphql") {
  const v = body.variables || {};
  const full = v.owner ? `${v.owner}/${v.name}` : null;
  switch (body.operationName) {
    case "ClerkViewer":
      answer({ data: { viewer: { login: world.viewer } } });
      break;
    case "ClerkOpenIssues": {
      const r = repoOf(full);
      const open = withLabels(r.issues.filter((i) => i.state === "OPEN"), v.labels).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
      const p = page(open, v.after, 40);
      answer({ data: { repository: { nameWithOwner: full, owner: { login: r.owner }, issues: { pageInfo: p.pageInfo, nodes: p.nodes.map((i) => node(full, i)) } } } });
      break;
    }
    case "ClerkClosedSince": {
      const r = repoOf(full);
      const closed = withLabels(r.issues.filter((i) => i.state === "CLOSED" && Date.parse(i.updatedAt || i.closedAt) >= Date.parse(v.since)), v.labels).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
      const p = page(closed, v.after, 40);
      answer({
        data: {
          repository: {
            issues: {
              pageInfo: p.pageInfo,
              nodes: p.nodes.map((i) => ({ number: i.number, title: i.title, body: i.body, url: `https://github.com/${full}/issues/${i.number}`, createdAt: i.createdAt, closedAt: i.closedAt, milestone: i.milestone ? { title: i.milestone.title } : null, labels: { nodes: i.labels.map((name) => ({ name })) }, ...history(full, i) })),
            },
          },
        },
      });
      break;
    }
    case "ClerkCollaborators": {
      const r = repoOf(full);
      if (!r.collaborators) {
        process.stdout.write(`${JSON.stringify({ data: { repository: { collaborators: null } }, errors: [{ message: "Must have push access to view repository collaborators." }] })}\n`);
        fail("gh: Must have push access to view repository collaborators.");
      }
      const p = page(r.collaborators, v.after, 100);
      answer({ data: { repository: { collaborators: { pageInfo: p.pageInfo, nodes: p.nodes.map((login) => ({ login })) } } } });
      break;
    }
    case "ClerkPinned": {
      const r = repoOf(full);
      const pinned = r.issues.filter((i) => i.pinned).slice(0, 3);
      answer({ data: { repository: { pinnedIssues: { nodes: pinned.map((i) => ({ issue: { id: i.id, number: i.number, title: i.title, body: i.body, url: `https://github.com/${full}/issues/${i.number}`, state: i.state, author: i.author ? { login: i.author } : null } })) } } } });
      break;
    }
    case "ClerkOwnIssues": {
      const r = repoOf(full);
      const mine = r.issues.filter((i) => !v.login || i.author === v.login).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const p = page(mine, v.after, 100);
      answer({ data: { repository: { issues: { pageInfo: p.pageInfo, nodes: p.nodes.map((i) => ({ id: i.id, number: i.number, title: i.title, body: i.body, url: `https://github.com/${full}/issues/${i.number}`, state: i.state, author: i.author ? { login: i.author } : null })) } } } });
      break;
    }
    case "ClerkPin": {
      const found = byNodeId(v.id);
      if (!found) fail("gh: Could not resolve to a node with the global id.");
      const { r, issue } = found;
      if (!issue.pinned && r.issues.filter((i) => i.pinned).length >= (world.pinLimit || 3)) refuse("You can only pin 3 issues.");
      issue.pinned = true;
      changed = true;
      answer({ data: { pinIssue: { issue: { number: issue.number, isPinned: true } } } });
      break;
    }
    case "ClerkBlock": {
      const a = byNodeId(v.issue);
      const b = byNodeId(v.blocker);
      if (!a || !b) refuse("Could not resolve to a node with the global id.");
      if (a.issue === b.issue || waitsFor(b.full, b.issue, a.full, a.issue)) refuse("this dependency would create a cycle where the target is already blocked by the source");
      a.issue.blockedBy = a.issue.blockedBy || [];
      if (!a.issue.blockedBy.some((x) => lower(x.repo) === lower(b.full) && x.number === b.issue.number)) a.issue.blockedBy.push({ repo: b.full, number: b.issue.number });
      changed = true;
      answer({ data: { addBlockedBy: { issue: { number: a.issue.number } } } });
      break;
    }
    case "ClerkRepoId": {
      const r = world.repos[full];
      answer({ data: { repository: r ? { id: `R_${full}` } : null } });
      break;
    }
    case "ClerkTransfer": {
      // Like GitHub: the issue leaves its repository and gets the next number in the other one; the
      // labels the other one does not have are dropped (here: all of them, to be sure they come back).
      const from = byNodeId(v.issue);
      const toFull = String(v.repo).replace(/^R_/, "");
      const to = world.repos[toFull];
      if (!from || !to) refuse("Could not resolve to a node with the global id.");
      if (lower(from.full.split("/")[0]) !== lower(toFull.split("/")[0])) refuse("Issues can only be transferred between repositories owned by the same user or organization.");
      from.r.issues = from.r.issues.filter((i) => i !== from.issue);
      const number = Math.max(0, ...to.issues.map((i) => i.number)) + 1;
      const moved = { ...from.issue, id: `I_${toFull}_${number}`, number, labels: [], transferredFrom: `${from.full}#${from.issue.number}` };
      to.issues.push(moved);
      changed = true;
      answer({ data: { transferIssue: { issue: { id: moved.id, number, url: `https://github.com/${toFull}/issues/${number}` } } } });
      break;
    }
    case "ClerkReact": {
      for (const r of Object.values(world.repos)) {
        for (const issue of r.issues) {
          const c = (issue.comments || []).find((x) => x.id === v.subject);
          if (!c) continue;
          c.reactions = c.reactions || [];
          if (!c.reactions.some((x) => x.content === v.content && x.user === world.viewer)) c.reactions.push({ content: v.content, user: world.viewer });
          changed = true;
          answer({ data: { addReaction: { reaction: { content: v.content } } } });
        }
      }
      refuse("Could not resolve to a node with the global id.");
      break;
    }
    default:
      fail(`stand-in gh: no answer for the GraphQL operation ${body.operationName}`, 97);
  }
}

const m = path.match(/^repos\/([^/]+\/[^/]+)\/(issues|contents|labels|tags|commits|collaborators|pulls|git)(?:\/(.*?))?(?:\?(.*))?$/);
if (!m) fail(`stand-in gh: no answer for: ${method} ${path}`, 97);
const full = m[1];
const r = repoOf(full);
const rest = m[3] || "";
const query = new URLSearchParams(m[4] || "");

if (m[2] === "contents" && method === "GET") {
  const text = (r.texts || {})[`${query.get("ref")}:${decodeURIComponent(rest)}`];
  if (text !== undefined) answer({ type: "file", encoding: "base64", content: Buffer.from(text, "utf8").toString("base64") });
  if ((r.files || []).includes(`${query.get("ref")}:${decodeURIComponent(rest)}`)) answer({ type: "dir", path: decodeURIComponent(rest) });
  fail("gh: Not Found (HTTP 404)");
}

// REST's own reads, for a run over REST alone.
const pageOf = (list) => {
  const size = Number(query.get("per_page") || 30);
  const n = Number(query.get("page") || 1);
  return list.slice((n - 1) * size, n * size);
};
if (m[2] === "collaborators" && method === "GET") {
  if (!r.collaborators) fail("gh: Must have push access to view repository collaborators. (HTTP 403)");
  answer(pageOf(r.collaborators.map((login) => ({ login }))));
}
if (m[2] === "pulls" && rest === "" && method === "GET") answer(pageOf((r.pulls || []).map((p) => ({ number: p.number, head: { ref: p.branch } }))));
if (m[2] === "git" && rest.startsWith("matching-refs/heads/") && method === "GET") {
  const prefix = rest.slice("matching-refs/heads/".length);
  answer(pageOf((r.branches || []).filter((b) => b.startsWith(prefix)).map((b) => ({ ref: `refs/heads/${b}` }))));
}
if (m[2] === "issues" && rest === "" && method === "GET") {
  const state = query.get("state") || "open";
  const labels = query.get("labels") ? query.get("labels").split(",") : null;
  const creator = query.get("creator");
  const since = query.get("since");
  const list = r.issues.filter(
    (i) =>
      (state === "all" || i.state === state.toUpperCase()) &&
      (!labels || labels.every((l) => hasLabel(i, l))) &&
      (!creator || i.author === creator) &&
      (!since || Date.parse(i.updatedAt || i.closedAt || i.createdAt) >= Date.parse(since)),
  );
  for (const i of list) ids(full, i);
  save();
  answer(pageOf(list.map((i) => restIssue(full, i))));
}
const timeline = rest.match(/^(\d+)\/timeline$/);
if (timeline && method === "GET") {
  const issue = issueOf(r, timeline[1]);
  answer(pageOf((issue.events || []).map((e) => ({ event: e.type, label: { name: e.label }, actor: e.actor ? { login: e.actor } : null, created_at: e.at }))));
}
const deps = rest.match(/^(\d+)\/dependencies\/blocked_by$/);
if (deps && method === "GET") {
  const issue = issueOf(r, deps[1]);
  answer(
    pageOf(
      (issue.blockedBy || [])
        .filter((b) => !b.hidden)
        .map((b) => {
          const other = world.repos[b.repo] && world.repos[b.repo].issues.find((i) => i.number === b.number);
          return { id: other ? dbId(b.repo, other) : 0, node_id: other ? other.id : `I_${b.repo}_${b.number}`, number: b.number, state: lower(stateOfBlocker(b)), html_url: `https://github.com/${b.repo}/issues/${b.number}`, repository_url: `https://api.github.com/repos/${b.repo}` };
        }),
    ),
  );
}
if (deps && method === "POST") {
  const issue = issueOf(r, deps[1]);
  let blocker = null;
  for (const [f, rr] of Object.entries(world.repos)) for (const i of rr.issues) if (dbId(f, i) === Number(body.issue_id)) blocker = { full: f, issue: i };
  if (!blocker) fail("gh: Not Found (HTTP 404)");
  if (blocker.issue === issue || waitsFor(blocker.full, blocker.issue, full, issue)) fail("gh: this dependency would create a cycle where the target is already blocked by the source (HTTP 422)");
  issue.blockedBy = issue.blockedBy || [];
  if (!issue.blockedBy.some((x) => lower(x.repo) === lower(blocker.full) && x.number === blocker.issue.number)) issue.blockedBy.push({ repo: blocker.full, number: blocker.issue.number });
  changed = true;
  answer(restIssue(blocker.full, blocker.issue));
}
const reacting = rest.match(/^comments\/(\d+)\/reactions$/);
if (reacting && method === "POST") {
  const names = { "+1": "THUMBS_UP", confused: "CONFUSED" };
  for (const issue of r.issues) {
    ids(full, issue);
    const c = (issue.comments || []).find((x) => x.databaseId === Number(reacting[1]));
    if (!c) continue;
    c.reactions = c.reactions || [];
    const content = names[body.content] || String(body.content).toUpperCase();
    if (!c.reactions.some((x) => x.content === content && x.user === world.viewer)) c.reactions.push({ content, user: world.viewer });
    changed = true;
    answer({ content: body.content, user: { login: world.viewer } });
  }
  fail("gh: Not Found (HTTP 404)");
}

if (m[2] === "issues" && rest === "" && method === "POST") {
  const number = Math.max(0, ...r.issues.map((i) => i.number)) + 1;
  const labels = body.labels || [];
  const issue = { id: `I_${full}_${number}`, number, title: body.title, body: body.body, state: "OPEN", author: world.viewer, association: "OWNER", createdAt: now, updatedAt: now, labels, assignees: [], blockedBy: [], comments: [], events: labels.map((label) => ({ type: "labeled", label, actor: world.viewer, at: now })), pinned: false };
  r.issues.push(issue);
  changed = true;
  answer(restIssue(full, issue));
}

if (m[2] === "labels") {
  r.labelList = r.labelList || [];
  if (rest === "" && method === "GET") {
    const size = Number(query.get("per_page") || 30);
    const n = Number(query.get("page") || 1);
    answer(r.labelList.slice((n - 1) * size, n * size));
  }
  if (rest === "" && method === "POST") {
    if (r.labelList.some((l) => lower(l.name) === lower(body.name))) fail("gh: Validation Failed (HTTP 422)");
    r.labelList.push({ name: body.name, color: body.color, description: body.description || "" });
    changed = true;
    answer(r.labelList[r.labelList.length - 1]);
  }
  if (rest !== "" && method === "PATCH") {
    const l = r.labelList.find((x) => lower(x.name) === lower(decodeURIComponent(rest)));
    if (!l) fail("gh: Not Found (HTTP 404)");
    if (body.color) l.color = body.color;
    if (body.description !== undefined) l.description = body.description;
    changed = true;
    answer(l);
  }
  fail(`stand-in gh: no answer for: ${method} ${path}`, 97);
}

// Tags, and the date of a tag's commit: the world keeps `tags: [{ name, sha, date }]` per repository.
if (m[2] === "tags" && rest === "" && method === "GET") {
  const size = Number(query.get("per_page") || 30);
  const n = Number(query.get("page") || 1);
  answer((r.tags || []).slice((n - 1) * size, n * size).map((t) => ({ name: t.name, commit: { sha: t.sha } })));
}
if (m[2] === "commits" && method === "GET") {
  const t = (r.tags || []).find((x) => x.sha === rest);
  if (!t) fail("gh: Not Found (HTTP 404)");
  answer({ sha: t.sha, commit: { committer: { date: t.date } } });
}

// The reactions on one comment, by its number id.
const reactions = rest.match(/^comments\/(\d+)\/reactions$/);
if (reactions && method === "GET") {
  const names = { THUMBS_UP: "+1", CONFUSED: "confused" };
  for (const issue of r.issues) {
    ids(full, issue);
    const c = (issue.comments || []).find((x) => x.databaseId === Number(reactions[1]));
    if (c) answer((c.reactions || []).map((x) => ({ content: names[x.content] || lower(x.content), user: { login: x.user } })));
  }
  fail("gh: Not Found (HTTP 404)");
}

const parts = rest.split("/");
const issue = issueOf(r, parts[0]);

if (parts.length === 1 && method === "GET") answer(restIssue(full, issue));

if (parts.length === 1 && method === "PATCH") {
  if (body.body !== undefined) issue.body = body.body;
  if (body.state) issue.state = body.state === "open" ? "OPEN" : "CLOSED";
  issue.updatedAt = now;
  changed = true;
  answer({ number: issue.number });
}

if (parts[1] === "labels" && parts.length === 2 && method === "POST") {
  for (const name of body.labels) {
    if (hasLabel(issue, name)) continue;
    issue.labels.push(name);
    (issue.events = issue.events || []).push({ type: "labeled", label: name, actor: world.viewer, at: now });
  }
  issue.updatedAt = now;
  changed = true;
  answer(issue.labels.map((name) => ({ name })));
}

if (parts[1] === "labels" && parts.length === 3 && method === "DELETE") {
  const name = decodeURIComponent(parts[2]);
  if (!hasLabel(issue, name)) fail("gh: Label does not exist (HTTP 404)");
  issue.labels = issue.labels.filter((l) => lower(l) !== lower(name));
  (issue.events = issue.events || []).push({ type: "unlabeled", label: name, actor: world.viewer, at: now });
  issue.updatedAt = now;
  changed = true;
  answer(issue.labels.map((n) => ({ name: n })));
}

if (parts[1] === "comments" && parts.length === 2 && method === "POST") {
  (issue.comments = issue.comments || []).push({ author: world.viewer, body: body.body, createdAt: now });
  ids(full, issue);
  issue.updatedAt = now;
  changed = true;
  answer({ id: issue.comments[issue.comments.length - 1].databaseId });
}

if (parts[1] === "comments" && parts.length === 2 && method === "GET") {
  ids(full, issue);
  const since = query.get("since");
  const all = (issue.comments || []).filter((c) => !since || Date.parse(c.createdAt) >= Date.parse(since));
  const size = Number(query.get("per_page") || 30);
  const n = Number(query.get("page") || 1);
  save();
  answer(all.slice((n - 1) * size, n * size).map((c) => ({ id: c.databaseId, node_id: c.id, author_association: c.association || association(r, c.author), body: c.body, created_at: c.createdAt, html_url: `https://github.com/${full}/issues/${issue.number}#issuecomment-${c.databaseId}`, user: c.author ? { login: c.author } : null })));
}

fail(`stand-in gh: no answer for: ${method} ${path}`, 97);
