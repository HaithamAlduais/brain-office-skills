// The meetings: the facts of a day, a week or a release, counted with no AI and written as one comment on an
// office repository's pinned «Meetings», never the same note twice (in words: meetings.md). A life repository has
// no «Meetings»: its week is «This week», and the weekly note of each office repository carries its minutes done.
import { order, readLine } from "../order.mjs";
import { ClerkError } from "./gh.mjs";
import { WORDS } from "./words.mjs";
import { lastLabelled, markOf, sendBacks } from "./tasks.mjs";
import { readState, repoState, withLock, writeState } from "./settings.mjs";
import { addDays, day, daysBetween, week } from "./dates.mjs";
import { closedLately, closedTask, DAY_MS, findOwnIssue, inOrder, inRepo, look, MARK, ownIssue, PINNED, productOf, refuseIfNotOffice, sentBackLately, waitingSketch } from "./commands.mjs";
import { goalOf, parseGoals } from "./goals.mjs";
import * as notes from "./notes.mjs";

export const MEETINGS = ["daily", "weekly", "release", "due"];
const lower = (s) => String(s || "").toLowerCase();

// daily, weekly, release: that note, and «Meetings» opened the first time. With `dryRun` the note is printed for a
// chat and nothing is written: anybody who can read the repository may ask for it, as often as they like.
// due: each note that is missing, and only where «Meetings» is open already (a person asked for the notes once; a
// closed one is their «stop»). So a timer or a session may run it at any hour, and twice writes nothing new.
export function meeting(github, settings, asked, kind, { now, tz, env, dryRun = false, say: tell = () => {} }) {
  if (!MEETINGS.includes(kind)) throw new ClerkError(`a meeting is daily, weekly, release or due, not ${kind}`);
  const offices = asked.filter((a) => productOf(settings, a).kind !== "life");
  for (const a of asked) if (!offices.includes(a)) tell(`${a}: a life repository has no «Meetings»; its week is in «This week»`);
  if (!offices.length) throw new ClerkError("no office repository to write a meeting note on");
  const run = () => hold(github, settings, offices, kind, { now, tz, env, dryRun, say: tell });
  if (dryRun) return run();
  const r = withLock(env, run);
  if (!r.locked) return r.value;
  tell("no note: the clerk is already writing on this machine");
  return { notes: 0 };
}

function hold(github, settings, offices, kind, { now, tz, env, dryRun, say: tell }) {
  const state = readState(env);
  const today = day(now, tz);
  const keys = { daily: today, weekly: week(today) };
  const known = (repo) => repoState(state, repo).notes || {};
  if (kind === "due") {
    // What this machine wrote already needs no request; the release needs one, for the tags.
    const missing = (repo) => ["daily", "weekly"].some((k) => known(repo)[k] !== keys[k]);
    offices = offices.filter((repo) => missing(repo) || newestRelease(github, repo, known(repo)));
    if (!offices.length) {
      tell("every note is written already");
      return { notes: 0 };
    }
  }
  const viewer = dryRun ? reader(github) : github.viewer();
  if (!dryRun) refuseIfNotOffice(settings, viewer);
  // The sketches that wait are counted across every repository of the settings.
  const view = look(github, settings, [...offices, ...settings.repos.map((r) => r.repo)], { viewer, now, tz });
  const once = new Map();
  const facts = (k) => {
    if (!once.has(k)) once.set(k, gather(github, settings, view, k));
    return once.get(k);
  };
  let count = 0;
  for (const v of view.views.filter((x) => offices.some((a) => lower(a) === lower(x.repo)))) {
    let issue = null;
    if (dryRun || kind === "due") {
      try {
        issue = findOwnIssue(github, view, v, state, MARK.meetings).issue;
      } catch (e) {
        if (!dryRun) throw e; // a chat's note needs no «Meetings»
      }
      if (kind === "due" && (!issue || issue.state !== "OPEN")) {
        tell(`${v.repo}: no open «Meetings», so nobody asked for notes here: nothing written (meeting daily opens it)`);
        continue;
      }
    }
    for (const k of kind === "due" ? ["daily", "weekly", "release"] : [kind]) {
      let release = null;
      if (k === "release") {
        release = newestRelease(github, v.repo);
        if (!release) {
          if (kind === "release") tell(`${v.repo}: no release tag (vYYYY.MM.DD-N) yet`);
          continue;
        }
      }
      const key = release ? release.tag.name : keys[k];
      if (kind === "due" && known(v.repo)[k] === key) continue;
      if (!dryRun && kind !== "due") {
        if (!issue) issue = ownIssue(github, view, v, state, MARK.meetings, PINNED.meetings, notes.meetingsBody(), { dryRun, say: tell });
        if (!issue) continue;
      }
      if (release) dated(github, v.repo, release);
      const sinceMs = release ? Date.parse(release.prevAt) : now.getTime() - (k === "daily" ? 2 : 8) * DAY_MS;
      const there = issue && !issue.created ? notesOn(github, view, v.repo, issue.number, new Date(sinceMs).toISOString()) : [];
      const already = there.some((x) => x.args === `${k} ${key}`);
      if (!dryRun && already) {
        tell(`${v.repo}: the ${k} note ${key} is written already`);
        remember(state, v.repo, k, key);
        continue;
      }
      const say = { tz, today, repo: v.repo, chat: dryRun };
      const text = release ? releaseNote(github, view, v, release, say) : notes.meetingNote(k, key, { ...mine(github, view, v, facts(k), k, tell), watch: k === "weekly" ? watchOf(there, today) : null }, say);
      if (dryRun) tell(`${v.repo}${already ? " (this note is on «Meetings» already; these are the facts now)" : ""}\n\n${text}\n`);
      else {
        github.comment(v.repo, issue.number, text);
        remember(state, v.repo, k, key);
        tell(`${v.repo}: the ${k} note ${key} on «Meetings» #${issue.number}`);
      }
      count += 1;
    }
  }
  if (!dryRun) writeState(state, env);
  return { notes: count };
}

const reader = (github) => {
  try {
    return github.viewer();
  } catch {
    return null;
  }
};

function remember(state, repo, kind, key) {
  const rs = repoState(state, repo);
  rs.notes = { ...(rs.notes || {}), [kind]: key };
}

// The clerk's own notes on «Meetings» since a moment, by the office's login: [{ args: "daily 2026-12-02" }].
function notesOn(github, view, repo, number, sinceIso) {
  return github
    .comments(repo, number, sinceIso)
    .map((c) => markOf({ author: c.author ? c.author.login : null, body: c.body }, view.officeLogin))
    .filter((m) => m && m.name === MARK.meeting);
}

// How many daily notes the last seven days have: what writes them each day may have stopped.
function watchOf(there, today) {
  const from = addDays(today, -6);
  const dailies = [...new Set(there.map((m) => (m.args.match(/^daily (\d{4}-\d{2}-\d{2})$/) || [])[1]).filter((d) => d && d >= from && d <= today))].sort();
  const last = dailies[dailies.length - 1] || null;
  return { notes: dailies.length, last, silent: !last || last < addDays(today, -1) };
}

// What the notes of every repository are made from, read once.
function gather(github, settings, view, kind) {
  const now = view.now.getTime();
  const closed = closedLately(github, view, now - 14 * DAY_MS);
  return {
    closed,
    sinceMs: now - (kind === "daily" ? 1 : 7) * DAY_MS,
    sketches: { waiting: view.tasks.filter(waitingSketch).length, limit: settings.sketchLimit, stop: settings.sentBackStop, ...sentBackLately(view, closed) },
    lives: kind === "weekly" ? lives(github, settings, view) : [],
  };
}

const PERSON = ["ready", "needs-human"];

// One repository's facts.
function mine(github, view, v, all, kind, tell) {
  const here = all.closed.filter((c) => lower(c.repo) === lower(v.repo) && Date.parse(c.closedAt) >= all.sinceMs).sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));
  const landed = here.filter((c) => c.onTest).map(withLink);
  const oldestFirst = (a, b) => Date.parse(a.since) - Date.parse(b.since) || a.number - b.number;
  const lastTrace = (t) => Math.max(Date.parse(t.createdAt), ...t.events.map((e) => Date.parse(e.at)), ...t.comments.map((c) => Date.parse(c.at)));
  const facts = {
    waiting: v.tasks.filter((t) => PERSON.includes(t.stage)).sort(oldestFirst),
    proposed: v.tasks.filter((t) => t.stage === "proposed").sort(oldestFirst),
    newSince: view.now.getTime() - DAY_MS,
    open: v.tasks,
    landed,
    ended: here.filter((c) => !c.onTest),
    risk: inOrder(v.tasks.filter((t) => t.plan.place && (t.plan.overdue || t.plan.atRisk || t.plan.nowShort || t.plan.noRoom.length || t.plan.unbooked))),
    still: v.tasks
      .filter((t) => t.stage === "accepted" && t.plan.class === "building" && t.plan.begins <= view.today)
      .map((t) => ({ task: t, days: daysBetween(day(new Date(lastTrace(t)), view.tz), view.today) }))
      .filter((x) => x.days >= WORDS.clerk.defaults.standsStillDays)
      .sort((a, b) => b.days - a.days),
    circles: view.plan.circles.filter((c) => c.ids.some((id) => inRepo(id, v.repo))),
    conflicts: view.plan.conflicts.filter((c) => c.ids.some((id) => inRepo(id, v.repo))),
    outside: v.tasks.filter((t) => t.plan.outside.length),
    followUps: v.tasks.filter((t) => t.plan.followUpDue),
    sketches: all.sketches,
  };
  if (kind !== "weekly") return facts;
  return { ...facts, week: weekNumbers(landed), times: times(landed), goals: byGoal(github, v, landed, tell), lives: all.lives };
}

function withLink(c) {
  const onTest = [...c.marks].reverse().find((m) => m.name === "on-test");
  return { ...c, onTestUrl: onTest ? onTest.url : null };
}

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// The week's five numbers, from the orders that landed on test this week.
function weekNumbers(landed) {
  const n = landed.length;
  const share = (of) => (n ? landed.filter(of).length / n : null);
  const waited = landed.map((c) => ["proposed", ...PERSON].reduce((s, k) => s + (c.spent[k] || 0), 0) / 60000);
  return {
    landed: n,
    middleDays: median(landed.map((c) => (Date.parse(c.closedAt) - Date.parse(c.createdAt)) / DAY_MS)),
    sentBack: share((c) => c.sentBack.length >= 1),
    sentBackTwice: share((c) => c.sentBack.length >= 2),
    mends: share((c) => c.mends),
    humanMinutes: n ? waited.reduce((a, b) => a + b, 0) / n : null,
  };
}

// The time the landed orders stood in each stage, by the labels' own history: the middle value of those that were
// there, for all and for each kind, and beside it the middle `Minutes:` a person had guessed.
function times(landed) {
  const row = (name, list) => ({
    name,
    count: list.length,
    guess: median(list.map((c) => Number((String(readLine(c.body, "Minutes").value || "").match(/^\d+/) || [])[0])).filter((m) => m > 0)),
    stages: WORDS.stages
      .filter((s) => s !== "on-test")
      .map((s) => [s, median(list.map((c) => c.spent[s] || 0).filter((ms) => ms >= 60000))])
      .filter(([, ms]) => ms),
  });
  if (!landed.length) return [];
  const kinds = [...new Set(landed.map((c) => c.kinds[0] || "no kind"))].sort();
  return [row("all", landed), ...(kinds.length > 1 || kinds[0] !== "no kind" ? kinds.map((k) => row(k.slice(k.indexOf(":") + 1), landed.filter((c) => (c.kinds[0] || "no kind") === k))) : [])];
}

// What landed for each goal of brain/goals.md on the test branch; null where there is no goal to name.
function byGoal(github, v, landed, tell) {
  const read = (path) => {
    try {
      return github.file(v.repo, v.product.test || "test", path);
    } catch (e) {
      tell(`${v.repo}: ${path} could not be read: ${e.message}`);
      return null;
    }
  };
  const goals = parseGoals(read("brain/goals.md"));
  if (!goals.length) return null;
  const served = landed.map((c) => ({ order: c, goal: goalOf(c, goals, read) }));
  const rows = goals.map((g) => ({ goal: g.heading, metWhen: g.metWhen, orders: served.filter((x) => x.goal === g.heading).map((x) => x.order) }));
  return [...rows, { goal: null, orders: served.filter((x) => !x.goal).map((x) => x.order) }];
}

// Each life repository's minutes done this week, per cat: label, and the guessed minutes against the minutes done of
// the tasks finished this week. The finished tasks are read by order.mjs too, so their lines and `done` comments read
// the same way.
function lives(github, settings, view) {
  const weekStart = addDays(view.today, -6);
  const from = view.now.getTime() - 7 * DAY_MS;
  return view.views
    .filter((v) => v.product.kind === "life")
    .map((v) => {
      const perCat = new Map();
      const add = (plan) => {
        for (const d of plan.doneByDay) if (d.day >= weekStart && d.day <= view.today) perCat.set(plan.cat || "(no cat)", (perCat.get(plan.cat || "(no cat)") || 0) + d.minutes);
      };
      for (const t of v.tasks) add(t.plan);
      const closed = github.closedSince(v.repo, new Date(from).toISOString(), { life: true }).filter((n) => n.closedAt && Date.parse(n.closedAt) >= from);
      const finished = order(closed.map((n) => ({ ...n, repo: v.repo })), { ...settings, officeLogin: view.officeLogin, timezone: view.tz }, view.today, view.clock).tasks;
      finished.forEach(add);
      return {
        repo: v.repo,
        perCat: [...perCat.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
        finished: finished.length,
        guessed: finished.reduce((s, t) => s + t.minutes, 0),
        done: finished.reduce((s, t) => s + t.done, 0),
      };
    });
}

// The newest release tag `vYYYY.MM.DD-N` and the one before it; null when there is none, or when its note is known.
const RELEASE_TAG = /^v(\d{4})\.(\d{2})\.(\d{2})-(\d+)$/;
function newestRelease(github, repo, known = {}) {
  const key = (name) => name.match(RELEASE_TAG).slice(1).map(Number);
  const [tag, prev] = github
    .tags(repo)
    .filter((t) => RELEASE_TAG.test(t.name))
    .sort((a, b) => {
      const x = key(a.name);
      const y = key(b.name);
      const i = x.findIndex((n, at) => n !== y[at]);
      return i === -1 ? 0 : y[i] - x[i];
    });
  return tag && known.release !== tag.name ? { tag, prev } : null;
}

function dated(github, repo, release) {
  release.at = github.commitDate(repo, release.tag.sha);
  release.prevAt = release.prev ? github.commitDate(repo, release.prev.sha) : new Date(Date.parse(release.at) - 90 * DAY_MS).toISOString();
}

// The release note: what landed on test between the previous tag and this one, each with its on-test comment, and what
// was sent back, each with the person's words (`wrong: …`).
function releaseNote(github, view, v, { tag, prev, at, prevAt }, say) {
  const inside = (moment) => !!moment && Date.parse(moment) > Date.parse(prevAt) && Date.parse(moment) <= Date.parse(at);
  const closed = github.closedSince(v.repo, prevAt).map((n) => closedTask(n, v.product, { officeLogin: view.officeLogin, now: view.now }));
  const landed = closed.filter((c) => c.onTest && inside(c.closedAt)).sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt)).map(withLink);
  const back = [];
  const seen = new Set();
  for (const x of [...v.tasks, ...closed]) {
    if (seen.has(x.number)) continue;
    seen.add(x.number);
    const said = x.comments.filter((c) => c.author && lower(String(c.body).trim()).startsWith(WORDS.wrong) && inside(c.at));
    for (const c of said) back.push({ task: x, at: c.at, who: c.author, words: String(c.body).trim().slice(WORDS.wrong.length).split(/\r?\n/, 1)[0].trim() });
    if (!said.length) for (const b of sendBacks(x.events, x.marks)) if (b.kind === "sketch" && inside(b.at)) back.push({ task: x, at: b.at, who: null, words: null });
  }
  back.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.task.number - b.task.number);
  return notes.releaseNote(tag.name, prev ? prev.name : null, { landed, back }, say);
}
