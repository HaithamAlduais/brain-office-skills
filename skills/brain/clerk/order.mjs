// The office's order of tasks and the booking of the days (what it does, in words: scheduling.md).
// Pure: order(issues, settings, today, clock) takes the open issues as the clerk reads them from
// GitHub, the settings, today's date and the clock in the settings' time zone, and returns every task
// with its place, its class, its booked days and its one-line reason. It reads and writes nothing
// else: no clock of its own, no files, no imports, so any view may use it as it is.
//
// issues: [{ repo: "owner/name", id, number, title, body, url, createdAt, author, labels, milestone,
//            assignees, comments, blockedBy, issueDependenciesSummary, timelineItems }] in GraphQL's
//   shape (a connection may be { nodes: [...] } or a plain list; a label may be its name alone), and
//   two fields the clerk may add: stage (the stage label its pass keeps; else the one set last) and
//   afterChecks ({ "owner/name#n": "OPEN" | "CLOSED" | "MISSING" }, for the targets of `after`
//   comments that are not among the issues).
// settings: { timezone, officeLogin (one login, "<app-name>[bot]", or a list), minutesPerPersonPerDay,
//             horizonDays, dayStart, dayEnd, repos: [{ repo, kind: "office" | "life", budgets }] }
// today: "YYYY-MM-DD"; clock: "HH:MM" (for today's share of the day).
// Returns { today, clock, days, end, tasks, lines, circles, conflicts, links, refusals, pools }.

export const CLASSES = ["circle", "conflict", "blocked", "waiting-person", "queued", "doable", "building", "office"];
export const PLACED = ["waiting-person", "queued", "doable", "building", "office"];
export const WITH_DAYS = ["queued", "doable", "building", "office"];
export const STAGES = ["proposed", "not-ready", "ready", "needs-human", "accepted", "on-test"];
export const CLASS_OF_STAGE = { proposed: "waiting-person", "needs-human": "waiting-person", ready: "doable", accepted: "building", "on-test": "building", "not-ready": "office" };
export const LINES = ["Deadline", "Start", "Minutes", "Per day", "Repeat", "From", "Until", "Follow-up", "Mends", "Changes"];
export const COMMANDS = ["done", "skip", "later", "after"];
export const REPO_KINDS = ["office", "life"];
export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export const WEEKDAY_NAMES = {
  sun: ["sun", "sunday"],
  mon: ["mon", "monday"],
  tue: ["tue", "tues", "tuesday"],
  wed: ["wed", "wednesday"],
  thu: ["thu", "thur", "thurs", "thursday"],
  fri: ["fri", "friday"],
  sat: ["sat", "saturday"],
};
export const DEFAULTS = { prio: 4, minutes: 30, maxMinutes: 1440, minutesPerPersonPerDay: 240, horizonDays: 90, maxHorizonDays: 366, undatedDayCap: 60, dayStart: "08:00", dayEnd: "22:00", noDeadline: "9999-12-31", maxLinks: 50 };
// The clerk's own issues («Do now», «Meetings», «This week») are never tasks.
export const OWN_ISSUES = ["do-now", "meetings", "this-week"];

const INSIDE = ["OWNER", "MEMBER", "COLLABORATOR"];
// When two stage labels have the same history, the one furthest along counts.
const FURTHEST = ["on-test", "accepted", "needs-human", "ready", "not-ready", "proposed"];
const DAY_MS = 86400000;

const lower = (s) => String(s == null ? "" : s).toLowerCase();
const keyOf = (repo, number) => `${lower(repo)}#${number}`;
const nodesOf = (c) => (Array.isArray(c) ? c : c && Array.isArray(c.nodes) ? c.nodes : []).filter(Boolean);
const loginOf = (a) => (!a ? null : typeof a === "string" ? a : a.login || null);
const labelName = (l) => (typeof l === "string" ? l : (l && l.name) || "");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const clip = (s, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const total = (xs) => xs.reduce((a, b) => a + b, 0);

export function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}
export function weekdayOf(day) {
  return WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
}
export function isDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text || ""))) return false;
  const t = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === text;
}
function compare(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}
const minDay = (...ds) => ds.filter(Boolean).sort()[0] || null;
const maxDay = (...ds) => ds.filter(Boolean).sort().pop() || null;

// A moment's calendar day in a time zone, "YYYY-MM-DD" (null for no moment).
const zones = new Map();
export function dayIn(moment, tz) {
  if (!moment) return null;
  const d = new Date(moment);
  if (Number.isNaN(d.getTime())) return null;
  const z = tz || "UTC";
  if (!zones.has(z)) zones.set(z, new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit" }));
  return zones.get(z).format(d);
}

// Eastern Arabic and Persian digits read as 0-9.
export function westernDigits(text) {
  return String(text || "").replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

// The lines of a text outside fenced blocks (``` or ~~~): only these are read.
export function outsideFences(text) {
  const out = [];
  let fence = null;
  for (const l of westernDigits(text).split(/\r?\n/)) {
    const m = l.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
      continue;
    }
    if (m) {
      fence = m[1];
      continue;
    }
    out.push(l);
  }
  return out;
}

// One line of an issue's text, in either shape: «Name: value» at the start of a line, or an
// issue form's heading «### Name» (exactly three #) with the value on the first non-empty line
// after it. GitHub's «_No response_» is no value. In a text with a heading of two # (a chat's
// issue), only what stands above the first such heading is read.
// { value: the first one, or null; count: how many were written }.
export function readLine(text, name) {
  const all = outsideFences(text);
  const cut = all.findIndex((l) => /^ {0,3}##(?!#)[ \t]/.test(l));
  const lines = cut === -1 ? all : all.slice(0, cut);
  const plain = new RegExp(`^[ \\t>*_-]*\\**${esc(name)}\\**[ \\t]*:[ \\t]*\\**[ \\t]*([^\\r\\n*]*)`, "i");
  const heading = new RegExp(`^ {0,3}###(?!#)[ \\t]+\\**${esc(name)}\\**[ \\t]*#*[ \\t]*$`, "i");
  let value = null;
  let count = 0;
  for (let i = 0; i < lines.length; i += 1) {
    let v = null;
    const m = lines[i].match(plain);
    if (m) v = m[1].trim();
    else if (heading.test(lines[i])) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j += 1;
      v = j < lines.length && !/^[ \t]*#{1,6}[ \t]/.test(lines[j]) ? lines[j].trim() : "";
    }
    if (v === null || v === "" || /^_no response_$/i.test(v)) continue;
    count += 1;
    if (value === null) value = v;
  }
  return { value, count };
}

const dateValue = (v) => {
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})(?!\d)/);
  return m && isDay(m[1]) ? m[1] : null;
};

// A weekday's English name, short or full, as sun … sat.
export function weekdayWord(word) {
  const w = lower(word).replace(/[.,،]$/, "");
  for (const [d, names] of Object.entries(WEEKDAY_NAMES)) if (names.includes(w)) return d;
  return null;
}

// «Repeat: daily» or weekdays separated by spaces or commas; null when it does not read.
function repeatDays(text) {
  const words = lower(text).split(/[\s,،]+/).filter(Boolean);
  if (!words.length) return null;
  if (words.join(" ") === "daily" || words.join(" ") === "every day") return [...WEEKDAYS];
  const out = [];
  for (const w of words) {
    if (w === "every" || w === "and") continue;
    const d = weekdayWord(w);
    if (!d) return null;
    if (!out.includes(d)) out.push(d);
  }
  return out.length ? out : null;
}

const orList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

// The smallest piece worth booking: min(Minutes, max(5, min(25, roundHalfUp(Minutes/20)×5))).
export function minPiece(minutes) {
  return Math.min(minutes, Math.max(5, Math.min(25, Math.floor(minutes / 20 + 0.5) * 5)));
}

// Would a new «after» link (task waits for blocker) close a circle? The way round, or null.
// links: (key) => the keys it waits for.
export function closesCircle(task, blocker, links) {
  if (task === blocker) return [task, task];
  const from = new Map([[blocker, null]]);
  const queue = [blocker];
  while (queue.length) {
    const v = queue.shift();
    for (const w of links(v) || []) {
      if (from.has(w)) continue;
      from.set(w, v);
      if (w === task) {
        const path = [];
        for (let p = w; p !== null; p = from.get(p)) path.push(p);
        return [task, ...path.reverse()]; // task → blocker → … → task
      }
      queue.push(w);
    }
  }
  return null;
}

// The office's logins: one login, `<app-name>[bot]` for the office's App, or a list of the
// logins that play the office's roles by hand. GitHub names an App `<slug>[bot]` over REST and
// `<slug>` over GraphQL, so a login is compared without that ending, and without case.
const loginKey = (login) => lower(login).replace(/\[bot\]$/, "");
export function officeLogins(officeLogin) {
  return (Array.isArray(officeLogin) ? officeLogin : officeLogin ? [officeLogin] : []).filter((l) => typeof l === "string" && l).map(loginKey);
}
export function isOffice(login, officeLogin) {
  return !!login && officeLogins(officeLogin).includes(loginKey(typeof login === "string" ? login : loginOf(login)));
}

// Is this issue one of the clerk's own («Do now», «Meetings», «This week»)?
export function isOwnIssue(issue, officeLogin) {
  const body = String((issue && issue.body) || "");
  if (!OWN_ISSUES.some((n) => body.startsWith(`<!-- office:${n} -->`))) return false;
  return !officeLogins(officeLogin).length || isOffice(loginOf(issue.author), officeLogin);
}

// Strongly connected groups of the «waits for» graph (Tarjan).
function groups(keys, next) {
  let index = 0;
  const idx = new Map();
  const low = new Map();
  const on = new Set();
  const stack = [];
  const out = [];
  const visit = (v) => {
    idx.set(v, index);
    low.set(v, index);
    index += 1;
    stack.push(v);
    on.add(v);
    for (const w of next(v)) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) {
      const g = [];
      let w;
      do {
        w = stack.pop();
        on.delete(w);
        g.push(w);
      } while (w !== v);
      out.push(g);
    }
  };
  for (const k of keys) if (!idx.has(k)) visit(k);
  return out;
}

// The shortest way round a circle, from its first task back to it.
function wayRound(start, members, next) {
  const inside = new Set(members);
  const from = new Map([[start, null]]);
  const queue = [start];
  while (queue.length) {
    const v = queue.shift();
    for (const w of next(v)) {
      if (!inside.has(w)) continue;
      if (w === start) {
        const way = [v];
        for (let p = from.get(v); p; p = from.get(p)) way.push(p);
        return way.reverse().concat([start]);
      }
      if (!from.has(w)) {
        from.set(w, v);
        queue.push(w);
      }
    }
  }
  return [start, start];
}

function withDefaults(settings) {
  const s = settings || {};
  const clockOk = (v) => typeof v === "string" && /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(v);
  const num = (v, lo, hi, d) => (typeof v === "number" && v >= lo && v <= hi ? v : d);
  const repos = (Array.isArray(s.repos) ? s.repos : []).filter((r) => r && r.repo).map((r) => {
    let budgets = null;
    if (r.budgets && typeof r.budgets === "object") {
      budgets = {};
      for (const [k, table] of Object.entries(r.budgets)) {
        budgets[lower(k)] = {};
        for (const [d, m] of Object.entries(table || {})) budgets[lower(k)][lower(d)] = m;
      }
    }
    return { repo: r.repo, kind: r.kind === "life" ? "life" : "office", budgets };
  });
  return {
    timezone: s.timezone || "UTC",
    officeLogin: officeLogins(s.officeLogin).length ? s.officeLogin : null,
    minutesPerPersonPerDay: num(s.minutesPerPersonPerDay, 0, 1440, DEFAULTS.minutesPerPersonPerDay),
    horizonDays: num(s.horizonDays, 1, DEFAULTS.maxHorizonDays, DEFAULTS.horizonDays),
    dayStart: clockOk(s.dayStart) ? s.dayStart : DEFAULTS.dayStart,
    dayEnd: clockOk(s.dayEnd) ? s.dayEnd : DEFAULTS.dayEnd,
    repos,
  };
}

const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function order(issues, settings, today, clock) {
  if (!isDay(today)) throw new Error("order(): today must be a day, YYYY-MM-DD");
  if (clock != null && !/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(clock)) throw new Error("order(): clock must be HH:MM");
  const S = withDefaults(settings);
  const tz = S.timezone;
  const tomorrow = addDays(today, 1);
  const md = (day) => (day.slice(0, 4) === today.slice(0, 4) ? day.slice(5) : day);
  const repoOf = (repo) => S.repos.find((r) => lower(r.repo) === lower(repo)) || { repo, kind: "office", budgets: null };

  // 1. Collect: an office repository's open `office` issues, a life repository's every open issue.
  const byKey = new Map();
  for (const issue of issues || []) {
    if (!issue || !issue.repo || !issue.number) continue;
    const key = keyOf(issue.repo, issue.number);
    if (byKey.has(key) || isOwnIssue(issue, S.officeLogin)) continue;
    const kind = repoOf(issue.repo).kind;
    if (kind === "office" && !nodesOf(issue.labels).some((l) => lower(labelName(l)) === "office")) continue;
    byKey.set(key, readTask(issue, key));
  }
  const list = [...byKey.values()].sort((a, b) => compare([lower(a.repo), a.number], [lower(b.repo), b.number]));
  const get = (k) => byKey.get(k);
  const nameIn = (t, repo) => (lower(t.repo) === lower(repo) ? `#${t.number}` : `${t.repo}#${t.number}`);
  const refIn = (repo, number, home) => (lower(repo) === lower(home) ? `#${number}` : `${repo}#${number}`);

  // 2. Each task's inputs and comment commands.
  function readTask(issue, key) {
    const repo = issue.repo;
    const where = repoOf(repo);
    const kind = where.kind;
    const labels = nodesOf(issue.labels).map(labelName).filter(Boolean);
    const lowered = labels.map(lower);
    const has = (n) => lowered.includes(n);
    const body = String(issue.body || "");
    const notRead = [];
    const events = nodesOf(issue.timelineItems)
      .filter((e) => e.label && (e.__typename === "LabeledEvent" || e.__typename === "UnlabeledEvent"))
      .map((e) => ({ type: e.__typename === "LabeledEvent" ? "labeled" : "unlabeled", label: lower(labelName(e.label)), at: e.createdAt || "" }));
    const newest = (label) => events.filter((e) => e.type === "labeled" && e.label === label).map((e) => e.at).sort().pop() || null;

    let stage = "ready";
    if (kind === "office") {
      const on = STAGES.filter((s) => lowered.includes(s));
      if (issue.stage && STAGES.includes(issue.stage)) stage = issue.stage;
      else if (on.length === 1) stage = on[0];
      else if (on.length > 1) {
        const at = Object.fromEntries(on.map((s) => [s, newest(s)]));
        const top = on.map((s) => at[s]).filter(Boolean).sort().pop();
        const latest = on.filter((s) => top && at[s] === top);
        stage = FURTHEST.find((s) => (latest.length ? latest : on).includes(s));
      } else stage = "not-ready";
    }

    const prios = labels.map((l) => l.match(/^prio:([1-4])$/i)).filter(Boolean).map((m) => Number(m[1]));
    const nowLabel = has("now");
    const nowSetOn = nowLabel ? dayIn(newest("now"), tz) : null;
    const nowValid = nowLabel && nowSetOn === today;

    const seen = (name, r) => {
      if (r.count > 1) notRead.push(`${name}: written ${r.count} times; the first counts`);
    };
    const intLine = (name, big) => {
      const r = readLine(body, name);
      seen(name, r);
      if (r.value === null) return null;
      const m = r.value.match(/^(\d+)(?![\d.,])/);
      const n = m ? Number(m[1]) : null;
      if (n === null) notRead.push(`${name}: "${clip(r.value)}" not read`);
      else if (n > DEFAULTS.maxMinutes && big) notRead.push(`${name}: "${clip(r.value)}" not read: more than 1440; split the task`);
      else if (n < 1 || n > DEFAULTS.maxMinutes) notRead.push(`${name}: "${clip(r.value)}" not read: 1 to 1440`);
      else return n;
      return null;
    };
    const dateLine = (name) => {
      const r = readLine(body, name);
      seen(name, r);
      if (r.value === null) return null;
      const d = dateValue(r.value);
      if (!d) notRead.push(`${name}: "${clip(r.value)}" not read`);
      return d;
    };
    const minutes = intLine("Minutes", true) || DEFAULTS.minutes;
    const perDay = intLine("Per day", false);
    const startLn = dateLine("Start");
    const dueLn = dateLine("Deadline");
    const followUp = dateLine("Follow-up");
    const ms = issue.milestone || null;
    const milestone = ms ? { title: String(ms.title || ""), due: ms.dueOn ? String(ms.dueOn).slice(0, 10) : null, start: null } : null;
    if (ms) {
      const r = readLine(ms.description || "", "Start");
      if (r.value !== null) {
        milestone.start = dateValue(r.value);
        if (!milestone.start) notRead.push(`milestone "${milestone.title}": Start: "${clip(r.value)}" not read`);
      }
    }
    let repeat = null;
    if (has("repeat")) {
      const r = readLine(body, "Repeat");
      seen("Repeat", r);
      const days = r.value !== null ? repeatDays(r.value) : null;
      repeat = { days: days || [], ok: !!days, text: r.value || "", from: dateLine("From"), until: dateLine("Until") };
    }
    const cats = lowered.filter((l) => l.startsWith("cat:")).map((l) => l.slice(4)).filter(Boolean).sort();
    const cat = cats[0] || null;
    const budgets = kind === "life" ? where.budgets : null;
    const assignees = nodesOf(issue.assignees).map(loginOf).filter(Boolean).sort((a, b) => compare([lower(a), a], [lower(b), b]));
    const blockerNodes = nodesOf(issue.blockedBy);
    const deadlineRead = minDay(milestone && milestone.due, dueLn);
    const t = {
      key,
      issue,
      id: `${repo}#${issue.number}`,
      nodeId: issue.id || null,
      repo,
      number: issue.number,
      title: String(issue.title || ""),
      url: issue.url || null,
      kind,
      stage,
      created: String(issue.createdAt || ""),
      prio: prios.length ? Math.min(...prios) : DEFAULTS.prio,
      prioLabel: prios.length ? Math.min(...prios) : null,
      nowLabel,
      nowSetOn,
      nowValid,
      nowStale: nowLabel && !nowValid,
      minutes,
      perDay,
      startLn,
      dueLn,
      start: nowValid ? today : startLn,
      deadline: nowValid ? today : deadlineRead,
      deadlineRead,
      deadlineFrom: !deadlineRead ? null : dueLn === deadlineRead ? "line" : "milestone",
      fixed: !nowValid && !!startLn && startLn === dueLn,
      milestone,
      whole: has("whole"),
      waiting: has("waiting"),
      followUp,
      repeat,
      cat,
      budgeted: !!(cat && budgets && cat !== "total" && Object.prototype.hasOwnProperty.call(budgets, cat)),
      tags: labels.filter((l) => lower(l).startsWith("area:")).map((l) => l.slice(5)),
      assignees,
      assignee: assignees[0] || null,
      pool: kind === "life" ? `life:${lower(repo)}` : `person:${lower(assignees[0] || "")}`,
      blockerNodes,
      linkCount: Math.max(blockerNodes.length, (issue.issueDependenciesSummary && issue.issueDependenciesSummary.totalBlockedBy) || 0),
      notRead,
      edges: [],
      outside: [],
      dependents: [],
      days: [],
      hold: [],
      noRoom: [],
      kept: [],
    };
    readCommands(t);
    if (t.repeat) {
      t.left = 0;
      t.need = 0;
    } else {
      t.left = Math.max(0, t.minutes - t.doneSum);
      t.need = t.left;
    }
    t.allDone = !t.repeat && t.left === 0;
    return t;
  }

  // A day written in a command: YYYY-MM-DD, or MM-DD (for `done` this year or, when that day is
  // still to come, last year; for `skip` the one nearest today).
  function dayArg(word, near) {
    if (isDay(word)) return word;
    const m = word.match(/^(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = Number(today.slice(0, 4));
    const options = [y - 1, y, y + 1].map((n) => `${n}-${m[1]}-${m[2]}`).filter(isDay);
    if (!options.length) return null;
    if (!near) {
      const now = options.find((d) => d.slice(0, 4) === String(y));
      if (!now) return null;
      return now > today ? `${y - 1}-${m[1]}-${m[2]}` : now;
    }
    return options.sort((a, b) => Math.abs(daysBetween(today, a)) - Math.abs(daysBetween(today, b)) || (a < b ? 1 : -1))[0];
  }

  function readCommands(t) {
    t.done = [];
    t.skips = new Set();
    t.laterToday = false;
    t.afters = [];
    const officeLogin = S.officeLogin;
    const raw = nodesOf(t.issue.comments)
      .map((c, i) => ({ c, i }))
      .sort((a, b) => compare([String(a.c.createdAt || ""), a.i], [String(b.c.createdAt || ""), b.i]))
      .map((x) => x.c);
    const parsed = [];
    for (const c of raw) {
      const first = westernDigits(String(c.body || "").trim().split(/\r?\n/, 1)[0] || "").trim();
      const words = first.split(/\s+/).filter(Boolean);
      const cmd = lower(words[0] || "").replace(/[:.,!]+$/, "");
      if (!COMMANDS.includes(cmd)) continue;
      const author = loginOf(c.author);
      const office = isOffice(author, officeLogin);
      if (!office && !INSIDE.includes(String(c.authorAssociation || "").toUpperCase())) {
        t.notRead.push(`comment by ${author || "someone"} not read: not a collaborator`);
        continue;
      }
      parsed.push({ c, cmd, args: words.slice(1), said: `comment "${clip(first)}"`, on: dayIn(c.createdAt, tz) || today });
    }
    const r = t.repeat;
    const repeatDay = (day) => !!r && r.days.includes(weekdayOf(day)) && (!r.from || day >= r.from) && (!r.until || day <= r.until);
    const refuse = (p, why) => t.notRead.push(`${p.said} not read${why ? `: ${why}` : ""}`);
    for (const p of parsed.filter((x) => x.cmd === "skip")) {
      if (!r) {
        refuse(p, "skip works on a repeating task only");
        continue;
      }
      const day = p.args.length === 0 ? p.on : p.args.length === 1 ? dayArg(p.args[0], true) : null;
      if (!day) refuse(p);
      else if (r.ok && !repeatDay(day)) refuse(p, `${md(day)} is not a day of this repeat`);
      else t.skips.add(day);
    }
    for (const p of parsed.filter((x) => x.cmd === "done")) {
      let n = null;
      let date = null;
      let bad = false;
      for (const a of p.args) {
        if (/^\d+$/.test(a) && n === null && date === null) n = Number(a);
        else if (date === null && dayArg(a, false)) date = dayArg(a, false);
        else bad = true;
      }
      if (bad || (n !== null && (n < 1 || n > DEFAULTS.maxMinutes))) {
        refuse(p);
        continue;
      }
      const day = date || p.on;
      if (day > today) refuse(p, `${md(day)} is in the future`);
      else if (r && r.ok && (!repeatDay(day) || t.skips.has(day))) refuse(p, `${md(day)} is not a day of this repeat`);
      else t.done.push({ day, minutes: n });
    }
    for (const p of parsed.filter((x) => x.cmd === "later")) {
      if (p.args.length) refuse(p);
      else if (r) refuse(p, "later does not work on a repeating task; use skip");
      else if (t.fixed) refuse(p, "later does not move a fixed day; change Start and Deadline");
      else if (t.nowValid) refuse(p, "later does not work on a now task; remove now");
      else if (p.on === today) t.laterToday = true;
    }
    for (const p of parsed.filter((x) => x.cmd === "after")) {
      const m = p.args.length === 1 && p.args[0].match(/^(?:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+))?#(\d+)$/);
      if (!m) {
        refuse(p);
        continue;
      }
      // The office's reaction says it was handled: «+1» applied (never again), «confused» refused
      // (said again while it is still refused, never reacted to twice).
      const by = (contents) => nodesOf(p.c.reactions).some((x) => isOffice(loginOf(x.user), officeLogin) && contents.includes(x.content));
      if (by(["THUMBS_UP", "+1"])) continue;
      t.afters.push({ repo: m[1] || t.repo, number: Number(m[2]), commentId: p.c.databaseId != null ? p.c.databaseId : null, nodeId: p.c.id || null, said: p.said, refusedBefore: by(["CONFUSED", "confused"]) });
    }
    // The minutes done: a non-repeating task in total (never above its Minutes; a bare `done` is
    // all that remains); a repeating task per day (a bare `done` completes that day's occurrence).
    t.doneByDay = new Map();
    t.complete = new Set();
    t.doneSum = 0;
    for (const d of t.done) {
      if (r) {
        if (d.minutes === null) t.complete.add(d.day);
        else t.doneByDay.set(d.day, (t.doneByDay.get(d.day) || 0) + d.minutes);
        continue;
      }
      const m = d.minutes === null ? t.minutes - t.doneSum : Math.min(d.minutes, t.minutes - t.doneSum);
      if (m <= 0) continue;
      t.doneSum += m;
      t.doneByDay.set(d.day, (t.doneByDay.get(d.day) || 0) + m);
    }
  }
  const doneOn = (t, day) => (t.repeat ? (t.complete.has(day) ? t.minutes : Math.min(t.minutes, t.doneByDay.get(day) || 0)) : t.doneByDay.get(day) || 0);

  // 3. Each blocker: closed is satisfied; open and in the list is an edge; anything else is an
  // outside wait, «unknown» when GitHub gives fewer than it counts.
  for (const t of list) {
    let readable = 0;
    t.blockerKeys = new Set();
    for (const b of t.blockerNodes) {
      if (!b.number) continue;
      readable += 1;
      const repo = (b.repository && b.repository.nameWithOwner) || b.repo || t.repo;
      const k = keyOf(repo, b.number);
      t.blockerKeys.add(k);
      if (b.state === "CLOSED") continue;
      if (byKey.has(k)) {
        if (!t.edges.includes(k)) t.edges.push(k);
      } else t.outside.push({ id: `${repo}#${b.number}`, repo, number: b.number, unknown: b.state !== "OPEN" });
    }
    const counted = (t.issue.issueDependenciesSummary && t.issue.issueDependenciesSummary.totalBlockedBy) || 0;
    for (let i = readable; i < counted; i += 1) t.outside.push({ id: null, repo: null, number: null, unknown: true });
  }

  // A person's `after #n`, applied once: an edge now, and a «blocked by» link for the clerk.
  const links = [];
  const refusals = [];
  for (const t of list) {
    for (const a of t.afters) {
      const k = keyOf(a.repo, a.number);
      const target = byKey.get(k);
      const refuse = (why) => {
        t.notRead.push(`${a.said} not read: ${why}`);
        if (!a.refusedBefore) refusals.push({ task: t.id, commentId: a.commentId, nodeId: a.nodeId, text: `${a.said} not read: ${why}` });
      };
      if (a.refusedBefore) {
        // Refused on an earlier pass: never applied now; its reason is said while it stands.
        const check = target ? closesCircle(t.key, k, (x) => (byKey.has(x) ? byKey.get(x).edges : [])) : null;
        if (k === t.key) refuse("a task cannot wait for itself");
        else if (t.repeat || (target && target.repeat)) refuse("a repeating task cannot wait for another task, or be waited for");
        else if (t.blockerKeys.has(k)) continue;
        else if (check) refuse(`it would close a circle ${check.map((x) => nameIn(get(x), t.repo)).join(" → ")}`);
        else t.notRead.push(`${a.said} was refused before; write it again to apply it`);
        continue;
      }
      if (k === t.key) refuse("a task cannot wait for itself");
      else if (t.repeat || (target && target.repeat)) refuse("a repeating task cannot wait for another task, or be waited for");
      else if (t.blockerKeys.has(k)) links.push({ task: t.id, taskNodeId: t.nodeId, target: `${a.repo}#${a.number}`, targetNodeId: target ? target.nodeId : null, commentId: a.commentId, nodeId: a.nodeId, status: "exists" });
      else if (t.linkCount >= DEFAULTS.maxLinks) refuse("50 links already");
      else {
        let ok = true;
        if (target) {
          const way = closesCircle(t.key, k, (x) => (byKey.has(x) ? byKey.get(x).edges : []));
          if (way) {
            refuse(`it would close a circle ${way.map((x) => nameIn(get(x), t.repo)).join(" → ")}`);
            ok = false;
          } else t.edges.push(k);
        } else {
          const checks = t.issue.afterChecks || {};
          const found = Object.entries(checks).find(([x]) => lower(x) === k);
          const check = found ? found[1] : null;
          if (check === "MISSING") {
            refuse(`${refIn(a.repo, a.number, t.repo)} not found`);
            ok = false;
          } else if (check !== "CLOSED") t.outside.push({ id: `${a.repo}#${a.number}`, repo: a.repo, number: a.number, unknown: check !== "OPEN" });
        }
        if (ok) {
          t.blockerKeys.add(k);
          t.linkCount += 1;
          links.push({ task: t.id, taskNodeId: t.nodeId, target: `${a.repo}#${a.number}`, targetNodeId: target ? target.nodeId : null, commentId: a.commentId, nodeId: a.nodeId, status: "link" });
        }
      }
    }
  }
  const byName = (a, b) => compare([lower(get(a).repo), get(a).number], [lower(get(b).repo), get(b).number]);
  for (const t of list) t.edges.sort(byName);
  for (const t of list) for (const k of t.edges) get(k).dependents.push(t.key);
  for (const t of list) t.dependents.sort(byName);
  const next = (k) => get(k).edges;

  // 4. Circles (Tarjan): every group of more than one task, and a task that blocks itself.
  const circles = groups(list.map((t) => t.key), next)
    .filter((g) => g.length > 1 || get(g[0]).edges.includes(g[0]))
    .map((g) => {
      const members = [...g].sort(byName);
      return { members, way: wayRound(members[0], g, next) };
    })
    .sort((a, b) => byName(a.members[0], b.members[0]));
  for (const c of circles) for (const k of c.members) get(k).cls = "circle";

  // 5. Inherit, from the last tasks back to the first (circles left out): the best priority (a
  // valid `now` is 0) and the earliest deadline of a task and of everything that waits for it.
  const inherited = new Set();
  const inherit = (t) => {
    if (inherited.has(t.key)) return;
    inherited.add(t.key);
    t.effPrio = t.nowValid ? 0 : t.prio;
    t.prioFrom = t.key;
    t.effDue = t.deadline;
    t.dueFrom = t.deadline ? t.key : null;
    for (const dk of t.dependents) {
      const d = get(dk);
      if (d.cls === "circle") continue;
      inherit(d);
      if (d.effPrio < t.effPrio) {
        t.effPrio = d.effPrio;
        t.prioFrom = d.prioFrom;
      }
      if (d.effDue && (!t.effDue || d.effDue < t.effDue)) {
        t.effDue = d.effDue;
        t.dueFrom = d.dueFrom;
      }
    }
  };
  for (const t of list) {
    if (t.cls === "circle") {
      t.effPrio = t.nowValid ? 0 : t.prio;
      t.prioFrom = t.key;
      t.effDue = t.deadline;
      t.dueFrom = t.deadline ? t.key : null;
    } else inherit(t);
  }

  // 6. Date conflicts, with their exact words; each named once on every task concerned.
  const conflicts = [];
  const conflict = (kind, members, words, reasons) => {
    conflicts.push({ kind, members, words, reasons });
    members.forEach((m, i) => {
      if (!m.conflicts) m.conflicts = [];
      m.conflicts.push(reasons[i] || reasons[0]);
    });
  };
  const full = (t) => `${t.repo}#${t.number}`;
  const doneBy = (t) => (t.kind === "office" ? "be on test by" : "be done by");
  for (const t of list) {
    if (t.cls === "circle") continue;
    const r = t.repeat;
    if (t.startLn && t.dueLn && t.startLn > t.dueLn && !t.nowValid) {
      conflict("start-after-deadline", [t], `${full(t)} cannot start on ${t.startLn} (its Start) and ${doneBy(t)} ${t.dueLn} (its Deadline). Change one of the dates.`, [`starts ${md(t.startLn)}, after its deadline ${md(t.dueLn)}`]);
    }
    if (t.startLn && t.effDue && t.startLn > t.effDue && t.dueFrom !== t.key) {
      const o = get(t.dueFrom);
      conflict(
        "start-after-effective-deadline",
        [t, o],
        `${full(t)} cannot start on ${t.startLn} (its Start) and still let ${full(o)} ${doneBy(o)} ${t.effDue} (its Deadline). Change one of the dates.`,
        [`starts ${md(t.startLn)}, but ${nameIn(o, t.repo)} is due ${md(t.effDue)}`, `due ${md(t.effDue)}, but ${nameIn(t, o.repo)}, which it waits for, starts ${md(t.startLn)}`],
      );
    }
    const m = t.milestone;
    if (m) {
      const period = `"${m.title}" (${m.start || "…"} to ${m.due || "…"})`;
      const shortPeriod = `"${m.title}" (${m.start ? md(m.start) : "…"} to ${m.due ? md(m.due) : "…"})`;
      if (m.start && m.due && m.start > m.due) {
        conflict("milestone-dates", [t], `The milestone "${m.title}" starts on ${m.start}, after its due date ${m.due}. Change one of its dates.`, [`the milestone "${m.title}" starts ${md(m.start)}, after its due date ${md(m.due)}`]);
      } else if (t.startLn && ((m.start && t.startLn < m.start) || (m.due && t.startLn > m.due))) {
        conflict("milestone", [t], `${full(t)} is outside its milestone ${period}: its Start is ${t.startLn}. Change the date or the milestone.`, [`outside its milestone ${shortPeriod}: its Start is ${md(t.startLn)}`]);
      } else if (t.dueLn && m.due && t.dueLn > m.due) {
        conflict("milestone", [t], `${full(t)} is outside its milestone ${period}: its Deadline is ${t.dueLn}. Change the date or the milestone.`, [`outside its milestone ${shortPeriod}: its Deadline is ${md(t.dueLn)}`]);
      }
    }
    if (r) {
      if (!r.from) conflict("repeat", [t], "Repeat: needs a From: line with its first day.", ["Repeat: needs a From: line"]);
      if (!r.ok) conflict("repeat", [t], "Repeat: needs daily, or days from sun mon tue wed thu fri sat.", ["Repeat: needs daily, or days from sun mon tue wed thu fri sat"]);
      if (r.from && r.until && r.from > r.until) conflict("repeat", [t], `Repeat: From ${r.from} is after Until ${r.until}. Change one of the dates.`, [`Repeat: From ${md(r.from)} is after Until ${md(r.until)}`]);
      else if (r.ok && r.from && r.until && !Array.from({ length: daysBetween(r.from, r.until) + 1 }, (_, i) => weekdayOf(addDays(r.from, i))).some((w) => r.days.includes(w))) {
        conflict("repeat", [t], `Repeat: no ${orList(r.days)} between ${r.from} and ${r.until}. Change the days or the dates.`, [`Repeat: no ${orList(r.days)} between ${md(r.from)} and ${md(r.until)}`]);
      }
      if (t.dueLn) conflict("repeat", [t], "A repeating task has no Deadline; use Until.", ["a repeating task has no Deadline; use Until"]);
      if (t.waiting) conflict("repeat", [t], "A repeating task cannot be waiting; use skip for the days it waits.", ["a repeating task cannot be waiting"]);
      if (t.nowLabel) conflict("now", [t], "now does not work on a repeating task.", ["now does not work on a repeating task"]);
    }
    if (t.nowValid && !r) {
      const other = [t.startLn, t.dueLn].find((d) => d && d !== today);
      if (other) conflict("now", [t], `now means today; remove the Start or Deadline of ${other}, or remove now.`, [`now means today, but a Start or Deadline says ${md(other)}`]);
    }
    for (const bk of t.edges) {
      const b = get(bk);
      if (b.cls === "circle") continue;
      if (b.repeat) conflict("waits-for-repeat", [t, b], `${full(t)} cannot wait for ${full(b)}, which repeats. Remove the link.`, [`${nameIn(t, t.repo)} cannot wait for ${nameIn(b, t.repo)}, which repeats`, `${nameIn(t, b.repo)} cannot wait for ${nameIn(b, b.repo)}, which repeats`]);
      if (r) conflict("repeat-waits", [t, b], `${full(t)} repeats, so it cannot wait for ${full(b)}. Remove the link, or set its From:.`, [`${nameIn(t, t.repo)} repeats, so it cannot wait for ${nameIn(b, t.repo)}`, `${nameIn(t, b.repo)} repeats, so it cannot wait for ${nameIn(b, b.repo)}`]);
    }
    if (t.perDay && t.perDay < t.minutes) {
      const why = t.whole ? "whole" : t.fixed ? "one day" : r ? "repeats" : null;
      if (why) conflict("per-day", [t], `${full(t)} cannot be split (${why}), but Per day ${t.perDay} is below Minutes ${t.minutes}. Change one of them.`, [`cannot be split (${why}), but Per day ${t.perDay} is below Minutes ${t.minutes}`]);
    }
  }
  for (const t of list) if (t.conflicts && t.cls !== "circle") t.cls = "conflict";

  // 7-8. Order with Kahn's method and one queue; then the class of each task, in that order.
  const boost = (t) => (t.effPrio < 1 || t.effPrio > 2 ? 0 : t.startLn && t.effDue ? 2 : t.startLn ? 1 : 0);
  for (const t of list) {
    t.overdue = !!(t.effDue && t.effDue < today);
    t.sortKey = [t.effPrio === 0 ? 0 : 1, t.overdue ? 0 : 1, t.effPrio, -boost(t), t.effDue || DEFAULTS.noDeadline, t.created, lower(t.repo), t.number];
  }
  const byKeyOrder = (a, b) => compare(a.sortKey, b.sortKey);
  const pool = list.filter((t) => t.cls !== "circle" && t.cls !== "conflict");
  const inPool = new Set(pool.map((t) => t.key));
  const waitingOn = new Map(pool.map((t) => [t.key, t.edges.length]));
  const ordered = [];
  const left = new Set();
  for (;;) {
    let best = null;
    for (const t of pool) {
      if (left.has(t.key) || waitingOn.get(t.key) > 0) continue;
      if (!best || byKeyOrder(t, best) < 0) best = t;
    }
    if (!best) break;
    left.add(best.key);
    ordered.push(best);
    for (const dk of best.dependents) if (inPool.has(dk)) waitingOn.set(dk, waitingOn.get(dk) - 1);
  }
  const stuck = pool.filter((t) => !left.has(t.key)).sort(byKeyOrder);
  const blockerState = (b) => {
    if (b.cls === "circle") return "which is in a circle";
    if (b.cls === "conflict") return "which is in a date conflict";
    if (b.waiting) return "which is waiting";
    return "which is blocked";
  };
  for (const t of ordered) {
    const why = [];
    if (t.waiting) why.push(t.followUp ? `waiting; follow up ${md(t.followUp)}` : "waiting; no follow-up date");
    for (const o of t.outside) why.push(o.id ? `waits for ${refIn(o.repo, o.number, t.repo)} (outside${o.unknown ? ", unknown" : ""})` : "waits for an issue it cannot read (outside, unknown)");
    for (const bk of t.edges) {
      const b = get(bk);
      if (b.cls === "blocked" || b.cls === "circle" || b.cls === "conflict") why.push(`waits for ${nameIn(b, t.repo)}, ${blockerState(b)}`);
    }
    if (why.length) {
      t.cls = "blocked";
      t.blockedWhy = why;
    } else if (t.kind === "office" && CLASS_OF_STAGE[t.stage] === "waiting-person") t.cls = "waiting-person";
    else if (t.edges.length) t.cls = "queued";
    else t.cls = CLASS_OF_STAGE[t.stage] || "office";
  }
  for (const t of stuck) {
    t.cls = "blocked";
    const b = t.edges.map(get).find((x) => x.cls === "circle" || x.cls === "conflict" || !left.has(x.key)) || get(t.edges[0]);
    t.blockedWhy = [`waits for ${nameIn(b, t.repo)}, ${blockerState(b.cls === "circle" || b.cls === "conflict" ? b : { cls: "blocked" })}`];
  }
  const sequence = [...ordered, ...stuck];
  const placed = ordered.filter((t) => PLACED.includes(t.cls));
  const unplaced = [
    ...sequence.filter((t) => t.cls === "blocked").sort(byKeyOrder),
    ...list.filter((t) => t.cls === "conflict").sort(byKeyOrder),
    ...list.filter((t) => t.cls === "circle").sort(byKeyOrder),
  ];
  placed.forEach((t, i) => {
    t.place = i + 1;
  });

  // 8a. The horizon, the pools and today's share of the day.
  let span = S.horizonDays;
  for (const t of list) {
    for (const d of [t.startLn, t.deadline, t.repeat && t.repeat.until, t.followUp, t.milestone && t.milestone.due]) {
      if (d && d >= today) span = Math.max(span, daysBetween(today, d) + 1);
    }
  }
  span = Math.min(DEFAULTS.maxHorizonDays, span);
  const dayList = Array.from({ length: span }, (_, i) => addDays(today, i));
  const end = dayList[span - 1];
  const idx = (day) => daysBetween(today, day);
  const at = clock ? minutesOf(clock) : 0;
  const startAt = minutesOf(S.dayStart);
  const endAt = minutesOf(S.dayEnd);
  const share = at <= startAt ? [1, 1] : at >= endAt ? [0, 1] : [endAt - at, endAt - startAt];
  const todayFree = (budget, doneToday) => Math.max(0, Math.min(budget - doneToday, Math.floor((budget * share[0]) / share[1])));
  const capOf = (table, day) => {
    if (!table) return 0;
    const w = weekdayOf(day);
    if (typeof table[w] === "number") return table[w];
    if (typeof table["*"] === "number") return table["*"];
    return 0;
  };
  const pools = new Map();
  const poolOf = (t) => {
    if (pools.has(t.pool)) return pools.get(t.pool);
    const life = t.kind === "life";
    const budgets = life ? repoOf(t.repo).budgets : null;
    const p = {
      id: t.pool,
      kind: t.kind,
      repo: life ? t.repo : null,
      person: life ? null : t.assignee,
      total: dayList.map((d) => (life ? capOf(budgets && budgets.total, d) : S.minutesPerPersonPerDay)),
      heldTotal: dayList.map(() => 0),
      cats: new Map(),
      doneToday: 0,
    };
    for (const [name, table] of Object.entries(budgets || {})) {
      if (name === "total") continue;
      p.cats.set(name, { free: dayList.map((d) => capOf(table, d)), held: dayList.map(() => 0), doneToday: 0 });
    }
    pools.set(t.pool, p);
    return p;
  };
  for (const r of S.repos) if (r.kind === "life") poolOf({ pool: `life:${lower(r.repo)}`, kind: "life", repo: r.repo, assignee: null });
  for (const t of list) {
    const p = poolOf(t);
    const m = doneOn(t, today);
    p.doneToday += m;
    if (t.budgeted) p.cats.get(t.cat).doneToday += m;
  }
  for (const p of pools.values()) {
    p.total[0] = todayFree(p.total[0], p.doneToday);
    for (const c of p.cats.values()) c.free[0] = todayFree(c.free[0], c.doneToday);
    p.capacity = p.total.slice();
  }

  let seq = 0;
  const room = (t, i, withHeld) => {
    const p = poolOf(t);
    let r = p.total[i] - (withHeld ? 0 : p.heldTotal[i]);
    if (t.budgeted) {
      const c = p.cats.get(t.cat);
      r = Math.min(r, c.free[i] - (withHeld ? 0 : c.held[i]));
    }
    return Math.max(0, r);
  };
  const take = (t, i, m) => {
    const p = poolOf(t);
    p.total[i] -= m;
    if (t.budgeted) p.cats.get(t.cat).free[i] -= m;
    const x = t.days.find((d) => d.i === i);
    if (x) x.minutes += m;
    else {
      seq += 1;
      t.days.push({ i, day: dayList[i], minutes: m, seq });
      t.days.sort((a, b) => a.i - b.i);
    }
    t.need -= m;
  };
  const untake = (t, i, m) => {
    const p = poolOf(t);
    p.total[i] += m;
    if (t.budgeted) p.cats.get(t.cat).free[i] += m;
    const x = t.days.find((d) => d.i === i);
    x.minutes -= m;
    if (!x.minutes) t.days = t.days.filter((d) => d !== x);
    t.need += m;
  };
  const undoAll = (t) => {
    for (const d of [...t.days]) untake(t, d.i, d.minutes);
  };
  const holdOn = (t, i, m, sign) => {
    const p = poolOf(t);
    p.heldTotal[i] += sign * m;
    if (t.budgeted) p.cats.get(t.cat).held[i] += sign * m;
  };
  const release = (t) => {
    for (const h of t.hold) holdOn(t, h.i, h.minutes, -1);
    t.hold = [];
  };
  const lastBooked = (t) => (t.days.length ? t.days[t.days.length - 1].day : null);
  const dayCap = (t) => (t.perDay ? t.perDay : t.whole || t.start || t.effDue || t.repeat ? t.need : Math.min(t.need, DEFAULTS.undatedDayCap));
  for (const t of list) t.minPiece = minPiece(t.minutes);
  const allowed = (t, p, need = t.need) => p > 0 && (!t.whole || p === need) && (p >= t.minPiece || p === need);

  const booking = sequence.filter((t) => WITH_DAYS.includes(t.cls));
  const firstAllowed = (t) => maxDay(today, t.startLn, t.laterToday ? tomorrow : null);

  // 8d. Fixed days and repeat occurrences first, in the key's order, each on its own day, whole or not at all.
  const items = [];
  for (const t of booking) {
    if (t.repeat) {
      const r = t.repeat;
      t.occurrences = [];
      t.missed = [];
      if (r.ok && r.from) {
        for (let i = -7; i < span; i += 1) {
          const day = addDays(today, i);
          if (day < r.from || (r.until && day > r.until) || !r.days.includes(weekdayOf(day)) || t.skips.has(day)) continue;
          if (i < 0) {
            if (!t.complete.has(day) && !t.doneByDay.has(day)) t.missed.push(day);
            continue;
          }
          const need = t.complete.has(day) ? 0 : Math.max(0, t.minutes - (t.doneByDay.get(day) || 0));
          const o = { day, need, booked: false };
          t.occurrences.push(o);
          if (need > 0) items.push({ t, day, need, o });
        }
      }
    } else if (t.fixed && !t.allDone && !t.edges.length) items.push({ t, day: t.startLn, need: t.need });
  }
  items.sort((a, b) => byKeyOrder(a.t, b.t) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  for (const x of items) {
    const t = x.t;
    if (x.day < today) {
      t.fixedPassed = true;
      t.overdue = true;
      continue;
    }
    const i = idx(x.day);
    const r = i < span ? room(t, i, false) : 0;
    if (i < span && r >= x.need) {
      if (x.o) {
        poolOf(t).total[i] -= x.need;
        if (t.budgeted) poolOf(t).cats.get(t.cat).free[i] -= x.need;
        seq += 1;
        t.days.push({ i, day: x.day, minutes: x.need, seq });
        x.o.booked = true;
      } else {
        take(t, i, x.need);
        t.bookedFixed = true;
      }
    } else t.noRoom.push(`no room on ${md(x.day)}: needs ${x.need}, free ${r}`);
  }

  // 8e. Holds, as late as possible: what waits for a task holds before it; a hold that falls short
  // is let go, with every hold that relies on it.
  const never = new Map();
  const neverBooked = (t) => {
    if (never.has(t.key)) return never.get(t.key);
    never.set(t.key, false);
    const v = t.edges.some((k) => {
      const b = get(k);
      return b.cls === "waiting-person" || b.overdue || (b.fixed && !b.edges.length && !b.bookedFixed && !b.allDone) || neverBooked(b);
    });
    never.set(t.key, v);
    return v;
  };
  const holders = booking.filter((t) => !t.repeat && !t.fixed && !t.allDone && t.need > 0 && !t.overdue && t.effDue && t.effDue >= today && t.effDue <= end && !neverBooked(t));
  const isHolder = new Set(holders.map((t) => t.key));
  const above = new Map();
  // The holders that wait for a task, at any depth (only tasks with days lie between them).
  const holdersAbove = (t) => {
    if (above.has(t.key)) return above.get(t.key);
    const out = new Set();
    above.set(t.key, out);
    for (const dk of t.dependents) {
      const d = get(dk);
      if (!WITH_DAYS.includes(d.cls)) continue;
      if (isHolder.has(dk)) out.add(d);
      for (const x of holdersAbove(d)) out.add(x);
    }
    return out;
  };
  const holdOrder = [];
  {
    const placedHold = new Set();
    for (;;) {
      let best = null;
      let bestKey = null;
      for (const t of holders) {
        if (placedHold.has(t.key) || [...holdersAbove(t)].some((u) => !placedHold.has(u.key))) continue;
        const k = [t.effDue, ...t.sortKey];
        if (!best || compare(k, bestKey) < 0) {
          best = t;
          bestKey = k;
        }
      }
      if (!best) break;
      placedHold.add(best.key);
      holdOrder.push(best);
    }
  }
  const reserve = (t) => {
    const firstHeld = [...holdersAbove(t)].filter((u) => u.hold.length).map((u) => u.hold[0].day);
    const last = minDay(t.effDue, end, ...firstHeld);
    const first = firstAllowed(t);
    const cap = t.perDay || Infinity;
    let need = t.need;
    const got = [];
    if (last >= first) {
      for (let i = idx(last); i >= idx(first) && need > 0; i -= 1) {
        const r = room(t, i, false);
        if (t.whole) {
          if (r >= need && cap >= need) {
            holdOn(t, i, need, 1);
            got.unshift({ i, day: dayList[i], minutes: need });
            need = 0;
          }
          continue;
        }
        const m = Math.min(r, cap, need);
        if (m <= 0 || (m < t.minPiece && m < need)) continue;
        holdOn(t, i, m, 1);
        got.unshift({ i, day: dayList[i], minutes: m });
        need -= m;
      }
    }
    t.hold = got;
    t.holdInfo = { needed: t.need, found: t.need - need, released: false, days: got.map((h) => ({ day: h.day, minutes: h.minutes })) };
    return need === 0;
  };
  const releaseChain = (t, because) => {
    for (const u of [t, ...holdersAbove(t)]) {
      release(u);
      u.holdReleased = true;
      u.holdInfo = { ...(u.holdInfo || { needed: u.need, found: 0 }), released: true, because: u === t ? null : because.key };
    }
  };
  for (const t of holdOrder) {
    if (t.holdReleased) continue;
    if (!reserve(t)) releaseChain(t, t);
  }

  // 8f. Forward, in the order of step 8: the largest acceptable piece of the unheld room each day;
  // the neighbour rule; moving holds when only held room is left.
  const position = new Map(sequence.map((t, i) => [t.key, i]));
  const neighbourOf = (t, i) => {
    const d = dayList[i];
    for (let j = position.get(t.key) + 1; j < sequence.length; j += 1) {
      const n = sequence[j];
      if (!WITH_DAYS.includes(n.cls) || !n.whole || n.pool !== t.pool) continue;
      if (n.forwardDone || n.repeat || n.allDone || n.overdue || (n.fixed && !n.edges.length)) continue;
      if (n.need <= t.need || n.hold.length) continue;
      if (!n.edges.every((k) => get(k).need === 0 && (!lastBooked(get(k)) || lastBooked(get(k)) <= d))) continue;
      const last = n.fixed ? n.startLn : minDay(n.effDue || end, end);
      const first = maxDay(firstAllowed(n), ...n.edges.map((k) => lastBooked(get(k))));
      if (d < first || d > last || (n.fixed && d !== n.startLn)) continue;
      // Room is kept only on the day the whole task would take: the first that fits it.
      for (let j = idx(first); j < i; j += 1) if (room(n, j, false) >= n.need) return null;
      return n;
    }
    return null;
  };
  const tryMoveHolds = (t, i) => {
    const want = t.whole ? t.need : Math.min(dayCap(t), t.need);
    if (!allowed(t, want) || room(t, i, true) < want) return false;
    const standing = holdOrder.filter((h) => !h.forwardDone && !h.holdReleased && h.hold.length);
    if (!standing.length) return false;
    const saved = standing.map((h) => ({ h, hold: h.hold, info: h.holdInfo }));
    for (const h of standing) release(h);
    take(t, i, want);
    let ok = true;
    for (const h of standing) {
      if (!reserve(h)) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
    for (const h of standing) release(h);
    untake(t, i, want);
    for (const s of saved) {
      s.h.hold = s.hold;
      s.h.holdInfo = s.info;
      for (const x of s.hold) holdOn(s.h, x.i, x.minutes, 1);
    }
    return false;
  };
  for (const t of booking) {
    t.forwardDone = true;
    release(t);
    if (t.repeat || t.allDone || (t.fixed && !t.edges.length) || t.overdue) continue;
    const bad = t.edges.map(get).find((b) => b.cls === "waiting-person" || b.need > 0);
    if (bad) {
      t.unbooked = true;
      t.waitFor = bad;
      continue;
    }
    const first = maxDay(firstAllowed(t), ...t.edges.map((k) => lastBooked(get(k))));
    const last = t.fixed ? t.startLn : minDay(t.effDue || end, end);
    const startNeed = t.need;
    for (let i = idx(first); i <= idx(last) && t.need > 0; i += 1) {
      if (t.fixed && dayList[i] !== t.startLn) continue;
      let piece = Math.min(room(t, i, false), dayCap(t), t.need);
      if (!t.whole && piece > 0) {
        const n = neighbourOf(t, i);
        if (n && room(n, i, false) >= n.need) {
          const p = poolOf(t);
          const totalRoom = p.total[i] - p.heldTotal[i];
          const nCat = n.budgeted ? p.cats.get(n.cat) : null;
          const sameCat = nCat && t.budgeted && t.cat === n.cat;
          const after = Math.min(totalRoom - piece, nCat ? nCat.free[i] - nCat.held[i] - (sameCat ? piece : 0) : Infinity);
          if (after < n.need) {
            const smaller = Math.min(piece, totalRoom - n.need, sameCat ? nCat.free[i] - nCat.held[i] - n.need : Infinity);
            if (allowed(t, smaller)) {
              piece = smaller;
              if (!t.kept.some((k) => k.i === i && k.for === n.key)) t.kept.push({ i, day: dayList[i], for: n.key });
            }
          }
        }
      }
      if (allowed(t, piece)) take(t, i, piece);
      else tryMoveHolds(t, i);
    }
    if (t.need > 0) {
      const found = startNeed - t.need;
      if (t.nowValid) {
        undoAll(t);
        t.unbooked = true;
        t.nowShort = { need: startNeed, free: room(t, 0, false) };
      } else if (t.fixed) {
        undoAll(t);
        t.unbooked = true;
        t.noRoom.push(`no room on ${md(t.startLn)}: needs ${startNeed}, free ${t.startLn <= end ? room(t, idx(t.startLn), false) : 0}`);
      } else if (t.effDue) {
        undoAll(t);
        t.unbooked = true;
        t.atRisk = { need: startNeed, by: t.effDue, has: found };
      } else t.short = t.need;
      t.kept = t.kept.filter(() => t.days.length > 0);
    }
  }

  // 9. One line per task: its place, its class and its reason.
  const from = (t, k) => (k && k !== t.key ? ` from ${nameIn(get(k), t.repo)}` : "");
  const daysText = (t) => t.days.map((d) => `${md(d.day)} ${d.minutes}`).join(" · ");
  // The reason's parts; those that only say the booked days are marked, so a view that shows the
  // minutes itself can leave them out (t.about).
  const reasonOf = (t) => {
    const parts = [];
    const days = new Set();
    const day = (text) => {
      days.add(parts.length);
      parts.push(text);
    };
    t.about = () => parts.filter((_, i) => !days.has(i));
    if (t.cls === "circle") {
      const c = circles.find((x) => x.members.includes(t.key));
      parts.push(c.way.map((k) => nameIn(get(k), t.repo)).join(" → "));
    } else if (t.cls === "conflict") parts.push(...t.conflicts);
    else if (t.cls === "blocked") parts.push(...t.blockedWhy);
    else {
      const booked = t.days.length > 0;
      if (t.cls === "queued" && booked) {
        const blockers = t.edges.map(get);
        const followed = blockers.filter((b) => lastBooked(b)).sort((a, b) => (lastBooked(a) < lastBooked(b) ? 1 : lastBooked(a) > lastBooked(b) ? -1 : 0))[0] || blockers[0];
        parts.push(`after ${nameIn(followed, t.repo)}`);
      }
      if (t.overdue) parts.push(t.fixed ? `the fixed day ${md(t.startLn)} has passed; change the date` : `deadline passed ${md(t.effDue)}${from(t, t.dueFrom)}`);
      if (t.nowValid && WITH_DAYS.includes(t.cls)) {
        if (t.nowShort) parts.push(`now: needs ${t.nowShort.need} min, today has ${t.nowShort.free} free`);
        else if (booked) day(`now; ${total(t.days.filter((d) => d.i === 0).map((d) => d.minutes))} min today`);
      } else if (t.nowValid) parts.push("now");
      else if (t.effPrio === 0) parts.push(`now from ${nameIn(get(t.prioFrom), t.repo)}`);
      if (t.nowStale) parts.push(t.nowSetOn ? `now was set on ${md(t.nowSetOn)}; set it again` : "now: the day it was set is not known; set it again");
      if (t.effPrio >= 1 && (t.effPrio !== DEFAULTS.prio || t.prioFrom !== t.key)) parts.push(`prio ${t.effPrio}${from(t, t.prioFrom)}`);
      if (t.effDue && !t.overdue && !t.fixed && t.effPrio !== 0 && !t.atRisk) parts.push(`due ${md(t.effDue)}${from(t, t.dueFrom)}`);
      if (t.startLn && t.startLn > today && !t.fixed) parts.push(`starts ${md(t.startLn)}`);
      if (t.laterToday) parts.push("later: from tomorrow");
      if (t.repeat) {
        parts.push(`repeats ${t.repeat.days.length === 7 ? "daily" : t.repeat.days.join(" ")}`);
        const nx = t.days[0];
        if (nx) day(`next ${md(nx.day)} ${nx.minutes}`);
      } else if (t.fixed && booked) day(`fixed ${md(t.startLn)}; ${total(t.days.map((d) => d.minutes))} min`);
      else if (booked && !t.nowValid) day(daysText(t));
      if (t.noRoom.length) parts.push(`${t.noRoom[0]}${t.noRoom.length > 1 ? ` (and ${t.noRoom.length - 1} more)` : ""}`);
      if (t.atRisk) parts.push(`at risk: needs ${t.atRisk.need} min before ${md(t.atRisk.by)}, has ${t.atRisk.has}`);
      if (t.waitFor) parts.push(t.waitFor.cls === "waiting-person" ? `waits for ${nameIn(t.waitFor, t.repo)} (${t.waitFor.stage})` : `waiting for ${nameIn(t.waitFor, t.repo)} to be booked`);
      if (t.short) parts.push(`needs ${t.short} more min in the next ${span} days`);
      for (const k of t.kept) parts.push(`kept room on ${md(k.day)} for ${nameIn(get(k.for), t.repo)} (whole)`);
      if (t.allDone) parts.push("all minutes done; close it");
      if (t.cls === "waiting-person") parts.push(`waits for a person (${t.stage})`);
    }
    parts.push(...t.notRead);
    return parts;
  };
  const shown = [...placed, ...unplaced];
  const tasks = shown.map((t) => {
    const parts = reasonOf(t);
    const reason = parts.join("; ");
    const head = `${t.place || "–"} ${t.cls}`;
    const bookedToday = total(t.days.filter((d) => d.i === 0).map((d) => d.minutes));
    const doneByDay = [...new Set([...t.doneByDay.keys(), ...t.complete])].sort().map((day) => ({ day, minutes: doneOn(t, day) }));
    return {
      id: t.id,
      nodeId: t.nodeId,
      repo: t.repo,
      number: t.number,
      title: t.title,
      url: t.url,
      kind: t.kind,
      stage: t.kind === "office" ? t.stage : null,
      place: t.place || null,
      class: t.cls,
      parts,
      about: t.about(),
      reason,
      line: `${head.padEnd(10)} ${reason}`.trimEnd(),
      prio: t.effPrio,
      prioFrom: t.prioFrom && t.prioFrom !== t.key ? get(t.prioFrom).id : null,
      due: t.effDue,
      dueFrom: t.dueFrom && t.dueFrom !== t.key ? get(t.dueFrom).id : null,
      now: t.nowValid,
      nowSetOn: t.nowSetOn,
      begins: firstAllowed(t),
      inputs: { prio: t.prioLabel, minutes: t.minutes, perDay: t.perDay, start: t.startLn, deadline: t.deadlineRead, deadlineFrom: t.deadlineFrom, whole: t.whole, cat: t.cat, budgeted: t.budgeted, waiting: t.waiting, followUp: t.followUp, milestone: t.milestone, repeat: t.repeat ? { days: t.repeat.days, from: t.repeat.from, until: t.repeat.until, ok: t.repeat.ok } : null },
      after: t.edges.map((k) => get(k).id),
      outside: t.outside.map((o) => ({ id: o.id, unknown: o.unknown })),
      minutes: t.minutes,
      left: t.repeat ? null : t.left,
      done: total(doneByDay.map((d) => d.minutes)),
      doneByDay,
      doneToday: doneOn(t, today),
      days: t.days.map((d) => ({ day: d.day, minutes: d.minutes, seq: d.seq })),
      today: bookedToday,
      booked: total(t.days.map((d) => d.minutes)),
      finish: lastBooked(t),
      overdue: !!t.overdue && PLACED.includes(t.cls),
      atRisk: !!t.atRisk,
      unbooked: !!t.unbooked,
      nowShort: t.nowShort || null,
      noRoom: t.noRoom.slice(),
      hold: t.holdInfo ? { needed: t.holdInfo.needed, found: t.holdInfo.found, released: !!t.holdInfo.released, because: t.holdInfo.because ? get(t.holdInfo.because).id : null, days: t.holdInfo.days || [] } : null,
      waiting: t.waiting,
      followUp: t.followUp,
      followUpDue: !!(t.waiting && t.followUp && t.followUp <= today),
      repeat: !!t.repeat,
      occurrences: (t.occurrences || []).map((o) => ({ day: o.day, need: o.need, booked: o.booked })),
      missed: (t.missed || []).slice(),
      cat: t.cat,
      tags: t.tags,
      assignee: t.assignee,
      pool: t.pool,
      notRead: t.notRead.slice(),
    };
  });

  const poolsOut = {};
  for (const p of pools.values()) {
    const mine = shown.filter((t) => t.pool === p.id);
    poolsOut[p.id] = {
      id: p.id,
      kind: p.kind,
      repo: p.repo,
      person: p.person,
      doneToday: p.doneToday,
      days: dayList.map((day, i) => {
        const on = mine.flatMap((t) => t.days.filter((d) => d.i === i).map((d) => ({ id: t.id, minutes: d.minutes, seq: d.seq }))).sort((a, b) => a.seq - b.seq);
        return { day, capacity: p.capacity[i], booked: total(on.map((x) => x.minutes)), tasks: on.map(({ id, minutes }) => ({ id, minutes })) };
      }),
    };
  }

  return {
    today,
    clock: clock || null,
    days: span,
    end,
    tasks,
    lines: tasks.map((t) => t.line),
    circles: circles.map((c) => {
      const names = c.members.map((k) => get(k).id);
      const way = c.way.map((k) => get(k).id);
      const words =
        c.members.length === 1
          ? `${names[0]} waits for itself: ${way.join(" → ")}. Remove its «blocked by» link to itself.`
          : `${andList(names)} wait for each other: ${way.join(" → ")}. Remove one of the ${COUNT_WORDS[way.length - 1] || way.length - 1} «blocked by» links.`;
      return { ids: names, way, words };
    }),
    conflicts: conflicts.map((c) => ({ kind: c.kind, ids: c.members.map((m) => m.id), words: c.words })),
    links,
    refusals,
    pools: poolsOut,
  };
}
