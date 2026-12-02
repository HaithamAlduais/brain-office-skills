// An issue as the clerk sees it beside the order: its labels, the office's trusted marks, its stage
// label and the rule for keeping exactly one, the time it spent in each stage, its Brain link. What
// the order needs (the lines, the comment commands, the booking) is read by order.mjs itself, from
// the same issue, so the two can never read it differently.
import { isOffice, isOwnIssue, readLine } from "../order.mjs";
import { WORDS } from "./words.mjs";

export const STAGES = WORDS.stages;

// When two stage labels have the same history, the one furthest along is kept.
const FURTHEST = ["on-test", "accepted", "needs-human", "ready", "not-ready", "proposed"];

const lower = (s) => String(s || "").toLowerCase();
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// «Mends: #12» or «Mends: owner/repo#12» (several may be listed).
export function mendsLine(body, repo) {
  const v = readLine(body, "Mends").value;
  if (!v) return [];
  return [...v.matchAll(/(?:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+))?#(\d+)/g)].map((m) => ({ repo: m[1] || repo, number: Number(m[2]) }));
}

// A comment's mark: its first line, «<!-- office:<name> <args> -->», trusted only from the office's
// login (or one on its list; an App's `<slug>[bot]` and `<slug>` are the same login).
export function markOf(comment, officeLogin) {
  if (!comment || !comment.author || !isOffice(comment.author, officeLogin)) return null;
  const first = String(comment.body || "").split(/\r?\n/, 1)[0];
  const m = first.match(/^\s*<!--\s*office:([a-z-]+)((?:\s+[^\s>]+)*)\s*-->\s*$/);
  return m ? { name: m[1], args: m[2].trim() } : null;
}

export function bodyMark(name) {
  return `<!-- office:${name} -->`;
}

// The newest link to the task's sketch folder, brain/orders/<number>/, written in the texts.
export function brainLinkIn(texts, repo, number) {
  const re = new RegExp(`https://github\\.com/${escapeRegex(repo)}/(?:tree|blob)/[^\\s)\\]>"'<]+?/brain/orders/${number}(?![0-9])`, "gi");
  let last = null;
  for (const text of texts) for (const m of String(text || "").matchAll(re)) last = m[0];
  return last ? last.replace(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/blob\//i, "$1/tree/") : null;
}

// Time in each stage, from the label history: { stage: milliseconds }.
export function spentIn(events, createdAt, now) {
  const on = new Map();
  const spent = {};
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const e of sorted) {
    if (!STAGES.includes(e.label)) continue;
    if (e.type === "labeled") {
      if (!on.has(e.label)) on.set(e.label, Date.parse(e.at));
    } else if (on.has(e.label)) {
      spent[e.label] = (spent[e.label] || 0) + Math.max(0, Date.parse(e.at) - on.get(e.label));
      on.delete(e.label);
    }
  }
  const end = now instanceof Date ? now.getTime() : Date.parse(now);
  for (const [label, since] of on) spent[label] = (spent[label] || 0) + Math.max(0, end - since);
  return spent;
}

// How often the task was sent back: `not-ready` put on when the stage was `ready` or `accepted` (the old
// label taken off before or after), and each trusted «office:verdict no». Each with its moment and the stage.
export function sendBacks(events, marks) {
  const out = [];
  let was = null;
  for (const e of [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (e.type !== "labeled" || !STAGES.includes(e.label)) continue;
    if (e.label === "not-ready" && (was === "ready" || was === "accepted")) out.push({ at: e.at, kind: "sketch", from: was });
    was = e.label;
  }
  for (const m of marks) if (m.name === "verdict" && /^no\b/.test(m.args)) out.push({ at: m.at, kind: "build" });
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// Its sketch was sent back twice, and nobody shaped the order again since: it was not accepted, and no
// `office:review` asked a person for it. A change of an accepted order is no send-back of its sketch.
export function shapeAgain(t) {
  const since = Math.max(0, Date.parse(lastLabelled(t, "accepted")) || 0, ...t.marks.filter((m) => m.name === "review").map((m) => Date.parse(m.at)));
  return sendBacks(t.events, t.marks).filter((b) => b.kind === "sketch" && b.from === "ready" && Date.parse(b.at) > since).length >= 2;
}

// When a label was last put on (since a moment); null when it was not.
export function lastLabelled(task, label, sinceMs = null) {
  let at = null;
  for (const e of task.events) {
    if (e.type !== "labeled" || e.label !== label) continue;
    if (sinceMs != null && Date.parse(e.at) < sinceMs) continue;
    if (!at || Date.parse(e.at) > Date.parse(at)) at = e.at;
  }
  return at;
}

const nodesOf = (c) => (Array.isArray(c) ? c : c && Array.isArray(c.nodes) ? c.nodes : []).filter(Boolean);

export function toTask(node, product, { officeLogin, now }) {
  const repo = product.repo;
  const labels = nodesOf(node.labels).map((l) => (typeof l === "string" ? l : l.name));
  const lowered = labels.map(lower);
  const body = node.body || "";
  const comments = nodesOf(node.comments).map((c) => ({
    id: c.id || null,
    databaseId: c.databaseId != null ? c.databaseId : null,
    author: c.author ? c.author.login : null,
    association: c.authorAssociation || null,
    body: c.body || "",
    at: c.createdAt,
    url: c.url,
  }));
  const events = nodesOf(node.timelineItems)
    .filter((n) => n.label && (n.__typename === "LabeledEvent" || n.__typename === "UnlabeledEvent"))
    .map((n) => ({ type: n.__typename === "LabeledEvent" ? "labeled" : "unlabeled", label: n.label.name.toLowerCase(), actor: n.actor ? n.actor.login : null, at: n.createdAt }));
  const marks = comments.map((c) => ({ ...markOf(c, officeLogin), at: c.at, url: c.url, body: c.body })).filter((m) => m.name);
  return {
    repo,
    product,
    kind: product.kind === "life" ? "life" : "office",
    officeLogin,
    id: node.id,
    number: node.number,
    title: node.title,
    url: node.url,
    body,
    createdAt: node.createdAt,
    author: node.author ? node.author.login : null,
    association: node.authorAssociation || "NONE",
    assignees: nodesOf(node.assignees).map((a) => a.login),
    labels,
    stages: STAGES.filter((s) => lowered.includes(s)),
    areas: labels.filter((l) => lower(l).startsWith(WORDS.clerk.prefixes.area)).map((l) => l.slice(WORDS.clerk.prefixes.area.length)),
    kinds: labels.filter((l) => lower(l).startsWith(WORDS.clerk.prefixes.kind)),
    comments,
    commentCount: node.comments && node.comments.totalCount != null ? node.comments.totalCount : comments.length,
    events,
    marks,
    sketched: marks.some((m) => m.name === "sketch"),
    brain: brainLinkIn([body, ...marks.map((m) => m.body)], repo, node.number),
    spent: spentIn(events, node.createdAt, now),
    mends: mendsLine(body, repo),
    clerks: isOwnIssue(node, officeLogin),
  };
}

// The Brain link: the test site's page when there is one, else a link written by the
// office, else the sketch's folder on the test branch once a sketch exists. None for a life task.
export function brainOf(t) {
  if (t.kind === "life") return null;
  const site = t.product.testSite;
  const hasSketch = t.sketched || ["ready", "accepted", "on-test"].includes(t.stage) || !!t.brain;
  if (!hasSketch) return null;
  if (site) return `${String(site).replace(/\/+$/, "")}/brain/orders/${t.number}`;
  return t.brain || `https://github.com/${t.repo}/tree/${t.product.test || "test"}/brain/orders/${t.number}`;
}

// The office's newest questions on the task (a trusted «office:questions» mark).
export function questionsOf(t) {
  for (let i = t.marks.length - 1; i >= 0; i -= 1) if (t.marks[i].name === "questions") return t.marks[i];
  return null;
}

// Who counts as inside the repository. With GitHub's list of collaborators, exactly those;
// without it, the author association GitHub gives each issue, and for the label history the
// repository's owner and the clerk's own account.
export function insiders(logins, { owner, viewer }) {
  if (logins) {
    return {
      author: (task) => !!task.author && logins.has(lower(task.author)),
      actor: (login) => !!login && logins.has(lower(login)),
    };
  }
  return {
    author: (task) => ["OWNER", "MEMBER", "COLLABORATOR"].includes(task.association),
    actor: (login) => !!login && (isOffice(login, owner) || isOffice(login, viewer)),
  };
}

// The one stage label a task must carry, and what to add and remove to get there; null when
// nothing is to change. Life tasks have no stage.
export function stageFix(task, inside) {
  if (task.kind === "life") return null;
  const has = task.stages;
  const fromOutside = !inside.author(task);
  // The owner's tap on an outside issue: a person inside took `proposed` off, or put another stage on.
  const tapped = task.events.some(
    (e) =>
      inside.actor(e.actor) &&
      ((e.type === "unlabeled" && e.label === "proposed") || (e.type === "labeled" && STAGES.includes(e.label) && e.label !== "proposed")),
  );
  let stage;
  let why;
  if (fromOutside && !tapped) {
    if (has.length === 1 && has[0] === "proposed") return null;
    stage = "proposed";
    why = `opened by ${task.author ? "@" + task.author : "someone"}, who is not a collaborator: it waits for the owner's tap`;
  } else if (has.length === 0) {
    stage = WORDS.clerk.stageWithout;
    why = "it had no stage label";
  } else if (has.length === 1) {
    return null;
  } else {
    let newest = null;
    const at = {};
    for (const s of has) {
      for (const e of task.events) if (e.type === "labeled" && e.label === s && (!at[s] || e.at > at[s])) at[s] = e.at;
      if (at[s] && (!newest || at[s] > newest)) newest = at[s];
    }
    const latest = has.filter((s) => newest && at[s] === newest);
    if (latest.length === 1) {
      stage = latest[0];
      why = `it had ${has.join(" and ")}; ${stage} was put on last`;
    } else {
      const among = latest.length ? latest : has;
      stage = FURTHEST.find((s) => among.includes(s));
      why = `it had ${has.join(" and ")}; ${stage} is the furthest along`;
    }
  }
  return { stage, add: has.includes(stage) ? [] : [stage], remove: has.filter((s) => s !== stage), why };
}

export function stageOf(task, inside) {
  if (task.kind === "life") return WORDS.clerk.lifeStage;
  const fix = stageFix(task, inside);
  return fix ? fix.stage : task.stages[0];
}

// Who the task waits for, in plain words.
export function waitsFor(t, owner) {
  if (t.kind === "life") return t.plan && t.plan.class === "blocked" ? "something outside" : "you";
  const who = t.assignees.length ? t.assignees.map((a) => "@" + a).join(", ") : null;
  switch (t.stage) {
    case "proposed":
      return `the owner's tap (@${owner})`;
    case "not-ready":
      return "the office: the sketch";
    case "ready":
      return `${who || "a person"}: accept, or say what is wrong`;
    case "needs-human":
      return `${who || "a person"}: an answer`;
    case "accepted":
      return "the office: the build";
    case "on-test":
      return "nobody: it is on test";
    default:
      return "the clerk: no stage yet";
  }
}
