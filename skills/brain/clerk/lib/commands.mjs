// The clerk's commands. The order is one order across every repository of the settings,
// so a command about one of them reads them all; it writes only where it is asked to.
import { isOffice, officeLogins, order } from "../order.mjs";
import { ClerkError } from "./gh.mjs";
import { WORDS } from "./words.mjs";
import { bodyMark, brainOf, insiders, markOf, sendBacks, spentIn, stageFix, stageOf, toTask, waitsFor } from "./tasks.mjs";
import { readState, repoState, withLock, writeState } from "./settings.mjs";
import { addDays, clock, day, week } from "./dates.mjs";
import { parseCapture } from "./capture.mjs";
import * as say from "./render.mjs";

const DAY_MS = 86400000;
const FRESH_MS = WORDS.clerk.defaults.freshMinutes * 60 * 1000;
export const PINNED = { doNow: WORDS.pinned.office[0], meetings: WORDS.pinned.office[1], thisWeek: WORDS.pinned.life[1] };
const MARK = WORDS.clerk.ownMarks;
const lower = (s) => String(s || "").toLowerCase();
const same = (a, b) => String(a || "").replace(/\r\n/g, "\n").trim() === String(b || "").replace(/\r\n/g, "\n").trim();
const nodesOf = (c) => (Array.isArray(c) ? c : c && Array.isArray(c.nodes) ? c.nodes : []).filter(Boolean);
const inRepo = (id, repo) => lower(id).startsWith(`${lower(repo)}#`);
const refOf = (id) => {
  const at = id.lastIndexOf("#");
  return { repo: id.slice(0, at), number: Number(id.slice(at + 1)) };
};

// The repositories a command reads: all of the settings' when one asked for is among them.
export function scopeOf(settings, asked) {
  const known = settings.repos.map((r) => r.repo);
  const inSettings = asked.some((a) => known.some((k) => lower(k) === lower(a)));
  const all = inSettings ? [...known, ...asked] : asked;
  return all.filter((r, i) => all.findIndex((x) => lower(x) === lower(r)) === i);
}

export function productOf(settings, name) {
  const project = settings.project && lower(settings.project.repo) === lower(name) ? settings.project : null;
  return settings.repos.find((r) => lower(r.repo) === lower(name)) || project || { repo: name, test: "test", kind: "office", budgets: null, captureWords: null };
}

// An issue with more than 100 comments: the rest by REST, with the reactions of its `after` comments.
function fillComments(github, repo, node) {
  const all = github.comments(repo, node.number);
  for (const c of all) if (/^\s*after\b/i.test(c.body || "") && c.databaseId != null) c.reactions = { nodes: github.reactions(repo, c.databaseId) };
  node.comments = { totalCount: all.length, nodes: all };
}

// Everything the commands need: every repository read once, and the one order of them all.
export function look(github, settings, asked, { viewer, now, tz }) {
  const today = day(now, tz);
  const at = clock(now, tz);
  const views = [];
  const issues = [];
  const byId = new Map();
  const read = scopeOf(settings, asked).map((name) => {
    const product = productOf(settings, name);
    return { name, product, ...github.openIssues(product.repo, { life: product.kind === "life" }), collaborators: github.collaborators(product.repo) };
  });
  // Whose marks count as the office's: the settings' officeLogin; with none set, the people who work
  // the repository (its collaborators, its owner, and the login gh holds) play its roles by hand.
  const team = () => [...new Set(read.flatMap((r) => [...(r.collaborators.logins || []), r.owner, viewer]).filter(Boolean).map(lower))];
  const officeLogin = officeLogins(settings.officeLogin).length ? settings.officeLogin : team();
  for (const { name, product, owner, nodes, collaborators } of read) {
    const inside = insiders(collaborators.logins, { owner, viewer });
    const tasks = [];
    for (const n of nodes) {
      if (n.comments && n.comments.totalCount > nodesOf(n.comments).length) fillComments(github, product.repo, n);
      const t = toTask(n, product, { officeLogin, now });
      if (t.clerks) continue;
      t.stage = stageOf(t, inside);
      t.node = { ...n, repo: product.repo, stage: t.stage };
      tasks.push(t);
      issues.push(t.node);
      byId.set(lower(`${product.repo}#${n.number}`), t);
    }
    views.push({ repo: product.repo, product, owner, inside, collaboratorsWhy: collaborators.why, tasks, asked: asked.some((a) => lower(a) === lower(name)) });
  }
  const orderSettings = { ...settings, officeLogin, timezone: tz };
  let plan = order(issues, orderSettings, today, at);
  // An `after` that names an issue outside the list: is it there, and open?
  const targets = new Map();
  const unresolved = plan.links.filter((l) => l.status === "link" && !l.targetNodeId);
  if (unresolved.length) {
    for (const l of unresolved) {
      if (targets.has(lower(l.target))) continue;
      const [repo, number] = l.target.split("#");
      let i;
      try {
        i = github.issue(repo, Number(number));
      } catch {
        // a repository this session may not read (a cloud session sees its own only): not known
        targets.set(lower(l.target), { state: "UNKNOWN", id: null });
        continue;
      }
      targets.set(lower(l.target), i ? { state: i.state === "CLOSED" ? "CLOSED" : "OPEN", id: i.id } : { state: "MISSING", id: null });
    }
    for (const l of unresolved) {
      const t = byId.get(lower(l.task));
      t.node.afterChecks = { ...(t.node.afterChecks || {}), [l.target]: targets.get(lower(l.target)).state };
    }
    plan = order(issues, orderSettings, today, at);
  }
  for (const it of plan.tasks) byId.get(lower(it.id)).plan = it;
  for (const v of views) {
    for (const t of v.tasks) {
      t.brainLink = brainOf(t);
      t.waitsForWho = waitsFor(t, v.owner);
      t.waitedBy = [];
    }
  }
  for (const t of byId.values()) for (const b of t.plan.after) byId.get(lower(b)).waitedBy.push(t);
  return { views, tasks: [...byId.values()], plan, today, clock: at, now, tz, officeLogin, viewer, settings, byId, targets };
}

// The clerk writes only as the office: with any other gh login it reads only.
const theOffice = (o) => (Array.isArray(o) ? o.join(" or ") : o);
const notOffice = (settings, viewer) => officeLogins(settings.officeLogin).length > 0 && !isOffice(viewer, settings.officeLogin);
function refuseIfNotOffice(settings, viewer) {
  if (notOffice(settings, viewer)) {
    throw new ClerkError(`read only: the office writes as ${theOffice(settings.officeLogin)}, and gh is signed in as ${viewer}: what it wrote now would not be trusted. Sign gh in as the office, or put ${viewer} in officeLogin`);
  }
}

// Has the office already written this mark with this text on the task?
function written(github, task, name, text) {
  const trusted = (marks) => marks.some((m) => m.name === name && same(m.body, text));
  if (trusted(task.marks)) return true;
  if (task.commentCount <= task.comments.length) return false;
  const all = github.comments(task.repo, task.number).map((c) => ({ author: c.author ? c.author.login : null, body: c.body, at: c.createdAt }));
  return trusted(all.map((c) => ({ ...markOf(c, task.officeLogin), body: c.body })).filter((m) => m.name));
}

// The clerk's own issue («Do now», «This week», «Meetings»): by the number it keeps, else pinned,
// else among the issues the office opened; reopened if closed, opened if there is none, pinned,
// and read back by its number.
function ownIssue(github, view, v, state, markName, title, body, { dryRun, say: tell }) {
  const rs = repoState(state, v.repo);
  const mark = bodyMark(markName);
  const mine = (i) => !!i && String(i.body || "").startsWith(mark) && !!i.author && isOffice(i.author.login, view.officeLogin);
  let issue = null;
  if (rs[markName]) {
    const byNumber = github.issue(v.repo, rs[markName]);
    if (mine(byNumber)) issue = byNumber;
  }
  const pins = github.pinned(v.repo);
  if (!issue) issue = pins.find(mine) || null;
  const several = officeLogins(view.officeLogin).length > 1 && !github.overRest();
  if (!issue) issue = github.findOwn(v.repo, several ? undefined : view.viewer, mine);
  if (issue && issue.state !== "OPEN") {
    tell(`«${title}» #${issue.number} was closed: reopened`);
    if (!dryRun) github.reopen(v.repo, issue.number);
  }
  let created = false;
  if (!issue && github.overRest()) {
    tell(`«${title}»: not opened: it could not be pinned from here, nor another person's found; make a pass where GitHub allows GraphQL`);
    return null;
  }
  if (!issue) {
    tell(`«${title}»: opened`);
    if (dryRun) return { number: null, body, created: true };
    const made = github.createIssue(v.repo, title, body);
    issue = github.issue(v.repo, made.number) || made;
    created = true;
  }
  if (!pins.some((p) => p.number === issue.number)) {
    tell(`«${title}» #${issue.number}: pinned`);
    if (!dryRun) {
      try {
        github.pin(issue.id);
      } catch (e) {
        tell(`«${title}» #${issue.number} could not be pinned: ${e.message}`);
      }
    }
  }
  rs[markName] = issue.number;
  return { ...issue, created };
}

// Keeps one of the clerk's pinned issues: its text rewritten only when it changed.
function keepPinned(github, view, v, state, markName, title, body, opts) {
  const issue = ownIssue(github, view, v, state, markName, title, body, opts);
  if (!issue) return "not opened";
  if (issue.created) return "opened";
  if (same(issue.body, body)) return "unchanged";
  opts.say(`«${title}» #${issue.number}: rewritten`);
  if (!opts.dryRun) github.setBody(v.repo, issue.number, body);
  return "rewritten";
}

// One pass: exactly one stage label on every open `office` issue; a person's `after #n` set as
// GitHub's «blocked by», or refused; a circle and a conflict named once on each task
// concerned; «Do now» (and in a life repository «This week») rewritten when they changed. It closes
// nothing and changes no priority, date or assignee.
export function pass(github, settings, asked, { now, tz, env, dryRun = false, say: tell = () => {} }) {
  const viewer = github.viewer();
  refuseIfNotOffice(settings, viewer);
  const view = look(github, settings, asked, { viewer, now, tz });
  const state = readState(env);
  const doing = view.views.filter((v) => v.asked);
  const counts = new Map(doing.map((v) => [v.repo, { labels: 0, links: 0, refused: 0, named: 0, doNow: "unchanged", thisWeek: null }]));
  const countOf = (id) => {
    const v = doing.find((x) => inRepo(id, x.repo));
    return v ? counts.get(v.repo) : null;
  };
  for (const v of doing) {
    if (v.collaboratorsWhy) tell(`${v.repo}: GitHub did not list the collaborators (${v.collaboratorsWhy}); each issue's author association is used instead`);
    for (const t of v.tasks) {
      const fix = stageFix(t, v.inside);
      if (!fix) continue;
      counts.get(v.repo).labels += 1;
      tell(`${v.repo}#${t.number}: ${[...fix.add.map((l) => `+${l}`), ...fix.remove.map((l) => `-${l}`)].join(" ")} (${fix.why})`);
      if (!dryRun) {
        if (fix.add.length) github.addLabels(v.repo, t.number, fix.add);
        for (const s of fix.remove) github.removeLabel(v.repo, t.number, t.labels.find((l) => lower(l) === s) || s);
      }
    }
  }
  // The comment of an `after` (its node id, its number id, the task's repository) and an issue's name.
  const react = (x, content) => {
    if (dryRun || (!x.nodeId && x.commentId == null)) return;
    try {
      github.react({ id: x.nodeId, databaseId: x.commentId, repo: refOf(x.task).repo }, content);
    } catch (e) {
      tell(`a reaction could not be added: ${e.message}`);
    }
  };
  for (const l of view.plan.links) {
    const c = countOf(l.task);
    if (!c) continue;
    const t = view.byId.get(lower(l.task));
    if (l.status === "link") {
      const target = l.targetNodeId || (view.targets.get(lower(l.target)) || {}).id;
      if (!target) {
        tell(`${l.task}: "after ${say.localize(l.target, t.repo)}" not set yet: that issue cannot be read from here`);
        continue;
      }
      tell(`${l.task}: blocked by ${say.localize(l.target, t.repo)} (its "after" comment)`);
      if (!dryRun) {
        try {
          github.block({ id: l.taskNodeId, ...refOf(l.task) }, { id: target, ...refOf(l.target) });
        } catch (e) {
          c.refused += 1;
          tell(`${l.task}: "after ${say.localize(l.target, t.repo)}" refused by GitHub: ${e.message}`);
          react(l, "CONFUSED");
          continue;
        }
      }
      c.links += 1;
    }
    react(l, "THUMBS_UP");
  }
  for (const r of view.plan.refusals) {
    const c = countOf(r.task);
    if (!c) continue;
    c.refused += 1;
    tell(`${r.task}: ${r.text}`);
    react(r, "CONFUSED");
  }
  const name = (t, text, mark) => {
    if (!t || !countOf(t.plan.id) || written(github, t, mark, text)) return;
    countOf(t.plan.id).named += 1;
    tell(`${t.repo}#${t.number}: a comment naming its ${mark}`);
    if (!dryRun) github.comment(t.repo, t.number, text);
  };
  for (const c of view.plan.circles) for (const id of c.ids) name(view.byId.get(lower(id)), say.circleComment(c, id.split("#")[0]), "circle");
  for (const c of view.plan.conflicts) for (const id of c.ids) name(view.byId.get(lower(id)), say.conflictComment(c, id.split("#")[0]), "conflict");
  const opts = { dryRun, say: tell };
  for (const v of doing) {
    const c = counts.get(v.repo);
    c.doNow = keepPinned(github, view, v, state, MARK.doNow, PINNED.doNow, say.doNowBody(view, v), opts);
    if (v.product.kind === "life") c.thisWeek = keepPinned(github, view, v, state, MARK.thisWeek, PINNED.thisWeek, say.thisWeekBody(view, v), opts);
    if (!dryRun) repoState(state, v.repo).lastPass = now.toISOString();
  }
  if (!dryRun) writeState(state, env);
  for (const v of doing) {
    const c = counts.get(v.repo);
    const head =
      v.product.kind === "life"
        ? `${v.repo}: ${v.tasks.length} open tasks, ${v.tasks.filter((t) => t.plan.today > 0).length} booked today`
        : `${v.repo}: ${v.tasks.length} open office tasks, ${v.tasks.filter((t) => t.plan.class === "doable").length} can be done now`;
    const did = [`${c.labels} stage labels set`, `${c.links} «blocked by» set`, `${c.refused} "after" refused`, `${c.named} comments naming a circle or a conflict`, `«Do now» ${c.doNow}`];
    if (c.thisWeek) did.push(`«This week» ${c.thisWeek}`);
    tell(`${head}; ${did.join(", ")}${dryRun ? " (dry run: nothing written)" : ""}`);
  }
  return view;
}

// With `passFirst` in the person's own settings, `now` and `why` first make a pass when none ran on
// this machine in the last five minutes, so the labels and «Do now» stay right with no timer. Without
// it they only read: asking what can be done writes nothing. A pass already running is not waited for.
export function freshen(github, settings, asked, { now, tz, env, say: tell }) {
  if (!settings.passFirst) return null;
  const state = readState(env);
  const stale = asked.filter((r) => {
    const at = state.repos[lower(r)] && Date.parse(state.repos[lower(r)].lastPass);
    return !at || now.getTime() - at > FRESH_MS || at > now.getTime();
  });
  if (!stale.length) return null;
  const viewer = github.viewer();
  if (notOffice(settings, viewer)) {
    tell(`read only: the office writes as ${theOffice(settings.officeLogin)}, and gh is signed in as ${viewer}; no pass first`);
    return null;
  }
  const r = withLock(env, () => pass(github, settings, stale, { now, tz, env, say: tell }));
  if (r.locked) {
    tell("no pass first: another pass is running on this machine");
    return null;
  }
  return { view: r.value };
}

export function inOrder(tasks) {
  const at = (t) => (t.plan.place ? t.plan.place : 1e9);
  return [...tasks].sort((a, b) => at(a) - at(b) || lower(a.repo).localeCompare(lower(b.repo)) || a.number - b.number);
}

// «For me»: every needs-human and ready task, the person's own first (the writer or an
// assignee), and for the owner the proposed ones first, since only the owner taps them.
export function waitingForMe(view, repo, login) {
  const me = lower(login || view.viewer);
  const v = view.views.find((x) => lower(x.repo) === lower(repo));
  const mine = (t) => lower(t.author) === me || t.assignees.some((a) => lower(a) === me);
  const isOwner = lower(v.owner) === me;
  const list = inOrder(v.tasks.filter((t) => ["needs-human", "ready"].includes(t.stage) || (t.stage === "proposed" && isOwner)));
  const rank = (t) => (isOwner && t.stage === "proposed" ? 0 : mine(t) ? 1 : 2);
  return list.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([t]) => t);
}

export function needingHuman(view, repo) {
  const v = view.views.find((x) => lower(x.repo) === lower(repo));
  return inOrder(v.tasks.filter((t) => t.plan.class === "waiting-person"));
}

// A sketch that waits for a person: `ready`, or `needs-human` with the office's questions as its newest mark.
function waitingSketch(t) {
  if (t.kind === "life") return false;
  if (t.stage === "ready") return true;
  if (t.stage !== "needs-human") return false;
  const last = [...t.marks].reverse().find((m) => ["questions", "sketch", "build", "verdict", "on-test", "review"].includes(m.name));
  return !!last && last.name === "questions";
}

// What the office itself can work now, the first first: the accepted orders to build, then the orders
// to sketch, each kind in the one order, with nothing in their way (a blocked or queued one, and one
// that begins on a later day, is not here). One whose branch or open pull request is there says so. No new sketch while `sketchLimit` of them wait for a person.
export function nextForOffice(github, view, repo, login) {
  const v = view.views.find((x) => lower(x.repo) === lower(repo));
  const free = inOrder(v.tasks).filter((t) => t.kind === "office" && !t.plan.repeat && t.plan.begins <= view.today && (!login || lower(t.author) === lower(login)));
  const build = free.filter((t) => t.plan.class === "building" && t.stage === "accepted");
  const sketch = free.filter((t) => t.plan.class === "office");
  const waiting = view.tasks.filter(waitingSketch).length;
  const full = waiting >= view.settings.sketchLimit;
  const jobs = [...build.map((task) => ({ job: "build", task })), ...(full ? [] : sketch.map((task) => ({ job: "sketch", task })))];
  const begun = jobs.length ? github.begun(v.repo) : [];
  const kinds = { build: "build|fix", sketch: "sketch" };
  for (const j of jobs) {
    const hit = begun.find((b) => new RegExp(`^(?:${kinds[j.job]})/${j.task.number}(?:-|$)`).test(b.branch));
    j.begun = hit ? (hit.pull ? `pull request #${hit.pull} (${hit.branch})` : `the branch ${hit.branch}`) : null;
  }
  return { jobs, held: full ? sketch.length : 0, waiting };
}

// A closed office issue, read for the meetings.
function closedTask(node, product, { officeLogin, now }) {
  const comments = nodesOf(node.comments).map((c) => ({ author: c.author ? c.author.login : null, body: c.body || "", at: c.createdAt, url: c.url }));
  const events = nodesOf(node.timelineItems)
    .filter((n) => n.label)
    .map((n) => ({ type: n.__typename === "LabeledEvent" ? "labeled" : "unlabeled", label: n.label.name.toLowerCase(), actor: n.actor ? n.actor.login : null, at: n.createdAt }));
  const marks = comments.map((c) => ({ ...markOf(c, officeLogin), at: c.at, url: c.url, body: c.body })).filter((m) => m.name);
  const labels = nodesOf(node.labels).map((l) => lower(l.name));
  return {
    repo: product.repo,
    product,
    number: node.number,
    title: node.title,
    url: node.url,
    createdAt: node.createdAt,
    closedAt: node.closedAt,
    onTest: labels.includes("on-test"),
    mends: /^[ \t>*_-]*\**Mends\**[ \t]*:/im.test(node.body || ""),
    comments,
    events,
    marks,
    sentBack: sendBacks(events, marks),
    spent: spentIn(events, node.createdAt, node.closedAt || now),
  };
}

function lastLabelled(task, label, sinceMs) {
  let at = null;
  for (const e of task.events) {
    if (e.type !== "labeled" || e.label !== label) continue;
    if (sinceMs != null && Date.parse(e.at) < sinceMs) continue;
    if (!at || Date.parse(e.at) > Date.parse(at)) at = e.at;
  }
  return at;
}

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// The release note: one comment on «Meetings» for the newest release tag `vYYYY.MM.DD-N`: what landed
// on test between the previous tag and this one, each with its issue and its on-test comment, and
// what was sent back, each with the person's words (`wrong: …`).
const RELEASE_TAG = /^v(\d{4})\.(\d{2})\.(\d{2})-(\d+)$/;
function releases(github, repo) {
  const key = (name) => name.match(RELEASE_TAG).slice(1).map(Number);
  return github
    .tags(repo)
    .filter((t) => RELEASE_TAG.test(t.name))
    .sort((a, b) => {
      const x = key(a.name);
      const y = key(b.name);
      for (let i = 0; i < 4; i += 1) if (x[i] !== y[i]) return y[i] - x[i];
      return 0;
    });
}

function releaseNote(github, view, v, state, { now, dryRun, say: tell }) {
  const tags = releases(github, v.repo);
  if (!tags.length) {
    tell(`${v.repo}: no release tag (vYYYY.MM.DD-N) yet`);
    return 0;
  }
  const [tag, prev] = tags;
  const tagAt = github.commitDate(v.repo, tag.sha);
  const prevAt = prev ? github.commitDate(v.repo, prev.sha) : new Date(Date.parse(tagAt) - 90 * DAY_MS).toISOString();
  const issue = ownIssue(github, view, v, state, MARK.meetings, PINNED.meetings, say.meetingsBody(), { dryRun, say: tell });
  if (!issue) return 0;
  const mark = `office:${MARK.meeting} release ${tag.name}`;
  const recent = !issue.created && issue.number ? github.comments(v.repo, issue.number, prevAt) : [];
  if (recent.some((c) => (markOf({ author: c.author ? c.author.login : null, body: c.body }, view.officeLogin) || {}).name === MARK.meeting && String(c.body).split(/\r?\n/, 1)[0].includes(mark))) {
    tell(`${v.repo}: the release note ${tag.name} is written already`);
    return 0;
  }
  const inWindow = (at) => !!at && Date.parse(at) > Date.parse(prevAt) && Date.parse(at) <= Date.parse(tagAt);
  const closed = github.closedSince(v.repo, prevAt).map((n) => closedTask(n, v.product, { officeLogin: view.officeLogin, now }));
  const landed = closed.filter((c) => c.onTest && inWindow(c.closedAt)).sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));
  for (const c of landed) {
    const onTest = [...c.marks].reverse().find((m) => m.name === "on-test");
    c.onTestUrl = onTest ? onTest.url : null;
  }
  const wrong = WORDS.clerk.sayWhatIsWrong;
  const seenNumbers = new Set();
  const back = [];
  for (const x of [...v.tasks, ...closed]) {
    if (seenNumbers.has(x.number)) continue;
    seenNumbers.add(x.number);
    const said = x.comments.filter((c) => c.author && lower(String(c.body).trim()).startsWith(wrong) && inWindow(c.at));
    for (const c of said) back.push({ number: x.number, at: c.at, who: c.author, words: String(c.body).trim().slice(wrong.length).split(/\r?\n/, 1)[0].trim() });
    if (!said.length) for (const b of sendBacks(x.events, x.marks)) if (b.kind === "sketch" && inWindow(b.at)) back.push({ number: x.number, at: b.at, who: null, words: null });
  }
  back.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.number - b.number);
  const note = say.releaseNote(tag.name, prev ? prev.name : null, { landed, back }, { tz: view.tz, repo: v.repo });
  tell(`${v.repo}: the release note ${tag.name} on «Meetings» #${issue.number || "(new)"}${dryRun ? " (dry run: nothing written)" : ""}`);
  if (!dryRun) github.comment(v.repo, issue.number, note);
  return 1;
}

// The facts of a day or a week, as one comment on an office repository's «Meetings»; never
// the same note twice. A life repository has no «Meetings»: its week is «This week», and the weekly
// note of each office repository carries its minutes done. `release` writes the release note.
export function meeting(github, settings, asked, kind, { now, tz, env, dryRun = false, say: tell = () => {} }) {
  if (!["daily", "weekly", "release"].includes(kind)) throw new ClerkError(`a meeting is daily, weekly or release, not ${kind}`);
  const offices = asked.filter((a) => productOf(settings, a).kind !== "life");
  for (const a of asked) if (!offices.includes(a)) tell(`${a}: a life repository has no «Meetings»; its week is in «This week»`);
  if (!offices.length) throw new ClerkError("no office repository to write a meeting note on");
  const viewer = github.viewer();
  refuseIfNotOffice(settings, viewer);
  // The sketches that wait are counted across every repository of the settings.
  const view = look(github, settings, [...offices, ...settings.repos.map((r) => r.repo)], { viewer, now, tz });
  const state = readState(env);
  if (kind === "release") {
    let written = 0;
    for (const v of view.views.filter((x) => offices.some((a) => lower(a) === lower(x.repo)))) written += releaseNote(github, view, v, state, { now, dryRun, say: tell });
    if (!dryRun) writeState(state, env);
    return { notes: written };
  }
  const today = view.today;
  const key = kind === "daily" ? today : week(today);
  const sinceMs = now.getTime() - (kind === "daily" ? 1 : 7) * DAY_MS;
  const stopMs = now.getTime() - 14 * DAY_MS;
  const closed = [];
  const lifeClosed = new Map();
  for (const v of view.views) {
    const life = v.product.kind === "life";
    if (life && kind !== "weekly") continue;
    const nodes = github.closedSince(v.repo, new Date(Math.min(sinceMs, stopMs)).toISOString(), { life });
    if (life) lifeClosed.set(v.repo, nodes.filter((n) => n.closedAt && Date.parse(n.closedAt) >= now.getTime() - 7 * DAY_MS));
    else for (const n of nodes) closed.push(closedTask(n, v.product, { officeLogin: view.officeLogin, now }));
  }
  const judged = [
    ...view.tasks.filter((t) => t.kind === "office").map((t) => ({ events: t.events, marks: t.marks, sentBack: sendBacks(t.events, t.marks) })),
    ...closed.map((c) => ({ events: c.events, marks: c.marks, sentBack: c.sentBack })),
  ].filter((x) => x.events.some((e) => e.type === "labeled" && e.label === "ready" && Date.parse(e.at) >= stopMs) || x.marks.some((m) => m.name === "verdict" && Date.parse(m.at) >= stopMs));
  const backs = judged.filter((x) => x.sentBack.some((b) => Date.parse(b.at) >= stopMs)).length;
  const sketches = { waiting: view.tasks.filter(waitingSketch).length, limit: settings.sketchLimit, share: judged.length ? backs / judged.length : 0, judged: judged.length, stop: settings.sentBackStop };
  // For the weekly note: each life repository's minutes done this week, per cat: label, and the
  // guessed minutes against the minutes done of the tasks finished this week. The finished
  // tasks are read by order.mjs too, so their lines and `done` comments read the same way.
  const lives = [];
  if (kind === "weekly") {
    const weekStart = addDays(today, -6);
    for (const v of view.views.filter((x) => x.product.kind === "life")) {
      const perCat = new Map();
      const add_ = (cat, m) => perCat.set(cat || "(no cat)", (perCat.get(cat || "(no cat)") || 0) + m);
      for (const t of v.tasks) for (const d of t.plan.doneByDay) if (d.day >= weekStart && d.day <= today) add_(t.plan.cat, d.minutes);
      const finished = order((lifeClosed.get(v.repo) || []).map((n) => ({ ...n, repo: v.repo })), { ...settings, officeLogin: view.officeLogin, timezone: view.tz }, today, view.clock).tasks;
      for (const t of finished) for (const d of t.doneByDay) if (d.day >= weekStart && d.day <= today) add_(t.cat, d.minutes);
      lives.push({
        repo: v.repo,
        perCat: [...perCat.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
        finished: finished.length,
        guessed: finished.reduce((s, t) => s + t.minutes, 0),
        done: finished.reduce((s, t) => s + t.done, 0),
      });
    }
  }
  let notes = 0;
  for (const v of view.views.filter((x) => offices.some((a) => lower(a) === lower(x.repo)))) {
    const mine = (x) => lower(x.repo) === lower(v.repo);
    const landed = closed.filter((c) => mine(c) && c.onTest && Date.parse(c.closedAt) >= sinceMs).sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));
    for (const c of landed) {
      const onTest = [...c.marks].reverse().find((m) => m.name === "on-test");
      c.onTestUrl = onTest ? onTest.url : null;
    }
    const waiting = v.tasks
      .filter((t) => t.plan.class === "waiting-person")
      .map((t) => ({ task: t, since: lastLabelled(t, t.stage, null) || t.createdAt }))
      .sort((a, b) => Date.parse(a.since) - Date.parse(b.since));
    const risk = inOrder(v.tasks.filter((t) => t.plan.place && (t.plan.overdue || t.plan.atRisk || t.plan.nowShort || t.plan.noRoom.length || t.plan.unbooked)));
    const issue = ownIssue(github, view, v, state, MARK.meetings, PINNED.meetings, say.meetingsBody(), { dryRun, say: tell });
    if (!issue) continue;
    const mark = `office:${MARK.meeting} ${kind} ${key}`;
    // The notes of the last days, by the office: never the same note twice, and for the weekly note
    // the daily notes it can count (a timer or a cloud task that stopped shows here).
    const recent = !issue.created && issue.number ? github.comments(v.repo, issue.number, new Date(sinceMs - DAY_MS).toISOString()) : [];
    const meetings = recent.map((c) => ({ mark: markOf({ author: c.author ? c.author.login : null, body: c.body }, view.officeLogin), first: String(c.body).split(/\r?\n/, 1)[0] })).filter((x) => x.mark && x.mark.name === MARK.meeting);
    if (meetings.some((x) => x.first.includes(mark))) {
      tell(`${v.repo}: the ${kind} note ${key} is written already`);
      continue;
    }
    let watch = null;
    if (kind === "weekly") {
      const from = addDays(today, -6);
      const dailies = [...new Set(meetings.map((x) => x.mark.args.match(/^daily (\d{4}-\d{2}-\d{2})$/)).filter(Boolean).map((m) => m[1]).filter((d) => d >= from && d <= today))].sort();
      const last = dailies.length ? dailies[dailies.length - 1] : null;
      watch = { notes: dailies.length, last, silent: !last || last < addDays(today, -1) };
    }
    const note = say.meetingNote(
      kind,
      key,
      {
        oldest: waiting[0] || null,
        ready: v.tasks.map((t) => ({ task: t, at: lastLabelled(t, "ready", sinceMs) })).filter((x) => x.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
        waiting,
        landed,
        risk,
        circles: view.plan.circles.filter((c) => c.ids.some((id) => inRepo(id, v.repo))),
        conflicts: view.plan.conflicts.filter((c) => c.ids.some((id) => inRepo(id, v.repo))),
        outside: v.tasks.filter((t) => t.plan.outside.length),
        followUps: v.tasks.filter((t) => t.plan.followUpDue),
        sketches,
        week: kind === "weekly" ? weekNumbers(landed) : null,
        lives,
        watch,
      },
      { tz, today, repo: v.repo },
    );
    tell(`${v.repo}: the ${kind} note ${key} on «Meetings» #${issue.number || "(new)"}${dryRun ? " (dry run: nothing written)" : ""}`);
    if (!dryRun) github.comment(v.repo, issue.number, note);
    notes += 1;
  }
  if (!dryRun) writeState(state, env);
  return { notes };
}

// The week's five numbers, from the tasks that landed on test this week.
function weekNumbers(landed) {
  const n = landed.length;
  const days = landed.map((c) => (Date.parse(c.closedAt) - Date.parse(c.createdAt)) / DAY_MS);
  const waited = landed.map((c) => ["proposed", "ready", "needs-human"].reduce((s, k) => s + (c.spent[k] || 0), 0) / 60000);
  return {
    landed: n,
    middleDays: median(days),
    sentBack: n ? landed.filter((c) => c.sentBack.length >= 1).length / n : null,
    sentBackTwice: n ? landed.filter((c) => c.sentBack.length >= 2).length / n : null,
    mends: n ? landed.filter((c) => c.mends).length / n : null,
    humanMinutes: n ? waited.reduce((a, b) => a + b, 0) / n : null,
  };
}

// The labels a repository's kind uses: the missing ones are made. One that is there with another
// colour or meaning is the team's: it is kept, and named.
export function labels(github, settings, repo, { dryRun = false, say: tell = () => {} }) {
  const product = productOf(settings, repo);
  const kind = product.kind || "office";
  const wanted = WORDS.labels.filter((l) => l.for.includes(kind)).map(({ name, color, meaning }) => ({ name, color, description: meaning }));
  if (kind === "life") {
    for (const c of Object.keys(product.budgets || {}).filter((k) => k !== "total").sort()) {
      wanted.push({ name: `${WORDS.clerk.prefixes.cat}${c}`, color: WORDS.categoryColor, description: `Category ${c}: its minutes per weekday in the settings` });
    }
  }
  const have = new Map(github.labels(repo).map((l) => [lower(l.name), l]));
  let made = 0;
  let kept = 0;
  for (const l of wanted) {
    const h = have.get(lower(l.name));
    if (!h) {
      made += 1;
      tell(`${repo}: + ${l.name}`);
      if (!dryRun) github.createLabel(repo, l);
    } else if (h.color !== l.color || h.description !== l.description) {
      kept += 1;
      const what = [h.color !== l.color ? `colour ${h.color} -> ${l.color}` : null, h.description !== l.description ? `meaning "${h.description}" -> "${l.description}"` : null].filter(Boolean).join(", ");
      tell(`${repo}: ${h.name} is there already and kept as it is (${what})`);
    }
  }
  tell(`${repo}: ${made} labels made, ${kept} kept that differ, ${wanted.length - made - kept} as they should be${dryRun ? " (dry run: nothing written)" : ""}`);
}

// `clerk add owner/repo "<text>"`: one issue a line, from the capture grammar, with no
// AI. In an office repository each also gets the labels `office` and `not-ready`.
export function add(github, settings, repo, text, { now, tz, dryRun = false, say: tell = () => {} }) {
  const product = productOf(settings, repo);
  const today = day(now, tz);
  const items = parseCapture(text, { today, product });
  if (!items.length) throw new ClerkError("nothing to add: give one task a line");
  const made = [];
  for (const it of items) {
    const labels_ = [...it.labels];
    if (product.kind !== "life" && !labels_.includes(WORDS.clerk.office)) labels_.unshift(WORDS.clerk.office, WORDS.clerk.stageWithout);
    const body = it.lines.map(([k, v]) => `${k}: ${v}`).join("\n");
    if (dryRun) {
      tell(`${repo}: "${it.title}"${it.read.length ? ` · ${it.read.join(" · ")}` : ""} (dry run: nothing written)`);
      continue;
    }
    const created = github.createIssue(repo, it.title, body, labels_);
    const back = github.issue(repo, created.number) || created;
    const notes = [];
    for (const a of it.after) {
      const targetRepo = a.repo || repo;
      const ref = `${lower(targetRepo) === lower(repo) ? "" : targetRepo}#${a.number}`;
      const target = github.issue(targetRepo, a.number);
      if (!target) notes.push(`"after ${ref}" not set: ${ref} not found`);
      else if (labels_.includes("repeat") || (target.labels || []).some((l) => lower(l) === "repeat")) notes.push(`"after ${ref}" not set: a repeating task cannot wait for another task, or be waited for`);
      else {
        try {
          github.block({ id: back.id, repo, number: back.number }, { id: target.id, repo: targetRepo, number: a.number });
        } catch (e) {
          notes.push(`"after ${ref}" not set: ${e.message}`);
        }
      }
    }
    made.push(back);
    tell(`${repo}#${back.number} "${back.title}"${it.read.length ? ` · ${it.read.join(" · ")}` : ""}${notes.length ? ` · ${notes.join(" · ")}` : ""}`);
    tell(`  ${back.url}`);
  }
  return made;
}
