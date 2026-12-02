// What the clerk says: plain text for a person or a chat, Markdown for GitHub, JSON for a program.
// On GitHub a task is written as #n alone: GitHub shows each issue's own title in its place.
import { bodyMark, questionsOf } from "./tasks.mjs";
import { addDays, clock, daysBetween, day as dayOf, weekdayOf } from "./dates.mjs";

const lower = (s) => String(s || "").toLowerCase();
const DAY_NAMES = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
const short = (d) => DAY_NAMES[weekdayOf(d)].slice(0, 3);

// Names of the repository's own tasks as #n.
export function localize(text, repo) {
  if (!repo) return text;
  return String(text).replace(new RegExp(`${repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}#`, "gi"), "#");
}

export function span(ms) {
  const m = Math.round(ms / 60000);
  if (m >= 1440) {
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    return h ? `${d}d ${h}h` : `${d}d`;
  }
  if (m >= 60) return `${Math.floor(m / 60)}h`;
  return `${m}m`;
}

export function spentText(t) {
  if (t.kind === "life") return `guess ${t.plan.minutes} min · done ${t.plan.done} min${t.plan.doneByDay.length ? ` (${t.plan.doneByDay.map((d) => `${d.day.slice(5)} ${d.minutes}`).join(" · ")})` : ""}`;
  const parts = Object.entries(t.spent)
    .filter(([, ms]) => ms >= 60000)
    .map(([stage, ms]) => `${stage} ${span(ms)}`);
  return `guess ${t.plan.minutes} min${parts.length ? ` · ${parts.join(" · ")}` : ""}`;
}

function nameIn(t, repo) {
  return lower(t.repo) === lower(repo) ? `#${t.number}` : `${t.repo}#${t.number}`;
}

const head = (t) => `${t.plan.place || "–"} ${t.plan.class}`.padEnd(10);
const lineOf = (t, repo) => `${head(t)} ${nameIn(t, repo)} ${t.title} · ${localize(t.plan.reason, repo)}`.trimEnd();

// The life repository's pool: its days, what is booked on each, and what is done today.
function poolOf(view, v) {
  return view.plan.pools[`life:${lower(v.repo)}`] || { days: [], doneToday: 0 };
}

// The views of one life repository: Today, Follow up, Not placed.
function lifeParts(view, v) {
  const byId = (id) => view.byId.get(lower(id));
  const pool = poolOf(view, v);
  const day0 = pool.days[0] || { day: view.today, capacity: 0, booked: 0, tasks: [] };
  const placed = v.tasks.filter((t) => t.plan.place).sort((a, b) => a.plan.place - b.plan.place);
  const overdue = placed.filter((t) => t.plan.overdue);
  const today = day0.tasks.map((x) => ({ t: byId(x.id), minutes: x.minutes })).filter((x) => x.t);
  const shownToday = new Set([...overdue, ...today.map((x) => x.t)]);
  const followUp = v.tasks.filter((t) => t.plan.followUpDue).sort((a, b) => (a.plan.followUp < b.plan.followUp ? -1 : a.plan.followUp > b.plan.followUp ? 1 : a.number - b.number));
  const actionable = (t) => t.plan.atRisk || t.plan.nowShort || t.plan.noRoom.length || t.plan.unbooked || (t.plan.left === 0 && !t.plan.repeat) || t.plan.notRead.length;
  const notPlaced = [...placed.filter((t) => !shownToday.has(t) && actionable(t)), ...v.tasks.filter((t) => !t.plan.place).sort((a, b) => view.plan.tasks.indexOf(a.plan) - view.plan.tasks.indexOf(b.plan))];
  return { pool, day0, overdue, today, followUp, notPlaced };
}

const whyShort = (t, repo) => {
  const p = t.plan;
  if (p.class === "circle") return `circle ${localize(p.reason, repo)}`;
  if (p.class === "conflict") return `conflict: ${localize(p.reason, repo)}`;
  return localize(p.reason, repo);
};

// ---- for a person or a chat --------------------------------------------------------------

export function nowText(view, repo, { area, todayOnly = false } = {}) {
  const v = view.views.find((x) => lower(x.repo) === lower(repo));
  if (v.product.kind === "life") return lifeNowText(view, v, { area, todayOnly });
  const shown = filterArea(v.tasks, area);
  const inOrder = [...shown].sort((a, b) => view.plan.tasks.indexOf(a.plan) - view.plan.tasks.indexOf(b.plan));
  const doable = inOrder.filter((t) => t.plan.class === "doable");
  const building = inOrder.filter((t) => t.plan.class === "building");
  const rest = inOrder.filter((t) => t.plan.class !== "doable" && t.plan.class !== "building");
  const lines = [`${v.repo}, ${view.today}: ${doable.length} can be done now, ${shown.length} open office tasks${area ? ` with area:${area}` : ""}`];
  const detail = (t) => {
    lines.push(lineOf(t, repo));
    lines.push(`           stage: ${t.stage} | waits for: ${t.waitsForWho} | spent: ${spentText(t)}`);
    lines.push(`           brain: ${t.brainLink || "no sketch yet"}`);
    lines.push(`           ${t.url}`);
  };
  lines.push("Do now");
  if (doable.length) doable.forEach(detail);
  else lines.push("  nothing");
  if (building.length) {
    lines.push("Being built");
    for (const t of building) lines.push(lineOf(t, repo));
  }
  if (rest.length) {
    lines.push("Everything else, in order");
    for (const t of rest) lines.push(lineOf(t, repo));
  }
  return lines.join("\n");
}

function lifeNowText(view, v, { area, todayOnly = false } = {}) {
  const repo = v.repo;
  const keep = (t) => !area || t.areas.some((a) => lower(a) === lower(area));
  const { day0, overdue, today, followUp, notPlaced } = lifeParts(view, v);
  const lines = [`${repo}: Today, ${short(view.today)} ${view.today.slice(5)}: ${day0.booked} of ${day0.capacity} min booked, ${poolOf(view, v).doneToday} done`];
  const listed = new Set();
  for (const t of overdue.filter(keep)) {
    lines.push(lineOf(t, repo));
    listed.add(t);
  }
  for (const x of today.filter((y) => keep(y.t))) {
    if (listed.has(x.t)) continue;
    lines.push(lineOf(x.t, repo));
    listed.add(x.t);
  }
  if (lines.length === 1) lines.push("  nothing booked today");
  if (todayOnly) return lines.join("\n");
  lines.push("This week");
  const pool = poolOf(view, v);
  for (const d of pool.days.slice(1, 7)) {
    const items = d.tasks.map((x) => ({ t: view.byId.get(lower(x.id)), minutes: x.minutes })).filter((x) => x.t && keep(x.t));
    lines.push(`  ${d.day.slice(5)}  ${items.length ? items.map((x) => `${nameIn(x.t, repo)} ${x.t.title} ${x.minutes}`).join(" · ") : "nothing booked"}`);
  }
  lines.push("Follow up");
  const fu = followUp.filter(keep);
  if (fu.length) for (const t of fu) lines.push(`  ${nameIn(t, repo)} ${t.title} · follow up ${t.plan.followUp.slice(5)}`);
  else lines.push("  nothing");
  lines.push("Not placed");
  const np = notPlaced.filter(keep);
  if (np.length) for (const t of np) lines.push(lineOf(t, repo));
  else lines.push("  nothing");
  const week = new Set(pool.days.slice(0, 7).flatMap((d) => d.tasks.map((x) => lower(x.id))));
  const later = v.tasks.filter((t) => keep(t) && t.plan.place && !listed.has(t) && !np.includes(t) && !week.has(lower(t.plan.id)));
  if (later.length) {
    lines.push("Later");
    for (const t of later.sort((a, b) => a.plan.place - b.plan.place)) lines.push(lineOf(t, repo));
  }
  return lines.join("\n");
}

// `clerk now --week`: days 1 to 7, the text of «This week».
export function weekText(view, repo) {
  const v = view.views.find((x) => lower(x.repo) === lower(repo));
  if (v.product.kind !== "life") {
    const days = new Map();
    for (const t of v.tasks) for (const d of t.plan.days) if (daysBetween(view.today, d.day) < 7) days.set(d.day, [...(days.get(d.day) || []), { t, minutes: d.minutes, seq: d.seq }]);
    const lines = [`${v.repo}, the week from ${view.today}`];
    for (let i = 0; i < 7; i += 1) {
      const d = addDays(view.today, i);
      const items = (days.get(d) || []).sort((a, b) => a.seq - b.seq);
      lines.push(`  ${short(d)} ${d.slice(5)}  ${items.length ? items.map((x) => `${nameIn(x.t, repo)} ${x.t.title} ${x.minutes}`).join(" · ") : "nothing booked"}`);
    }
    return lines.join("\n");
  }
  const pool = poolOf(view, v);
  const lines = [`${v.repo}, This week: ${view.today} to ${addDays(view.today, 6)}`];
  for (const d of pool.days.slice(0, 7)) {
    const items = d.tasks.map((x) => ({ t: view.byId.get(lower(x.id)), minutes: x.minutes })).filter((x) => x.t);
    lines.push(`  ${short(d.day)} ${d.day.slice(5)} · ${d.booked} of ${d.capacity}  ${items.length ? items.map((x) => `${nameIn(x.t, repo)} ${x.t.title} ${x.minutes}`).join(" · ") : "nothing booked"}`);
  }
  const missed = v.tasks.flatMap((t) => t.plan.missed.map((d) => ({ t, d }))).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.t.number - b.t.number));
  lines.push("Missed");
  if (missed.length) for (const x of missed) lines.push(`  ${nameIn(x.t, repo)} ${x.t.title} · ${short(x.d)} ${x.d.slice(5)}`);
  else lines.push("  nothing");
  return lines.join("\n");
}

// `clerk next`: what the office itself can work now, the first first.
export function nextText(view, repo, { jobs, held, waiting }, login) {
  const whose = login ? ` written by @${login}` : "";
  const free = jobs.filter((j) => !j.begun).length;
  const lines = [free ? `${repo}: ${free} to work now${whose}, the first first` : `${repo}: nothing to do${whose ? `: no order${whose} is free to work` : ""}`];
  for (const { job, task, begun } of jobs) {
    lines.push(`${job.padEnd(6)} ${nameIn(task, repo)} ${task.title} · ${localize(task.plan.reason, repo)}`.trimEnd());
    if (begun) lines.push(`       begun already: ${begun}`);
    lines.push(`       ${task.url}`);
  }
  if (held) lines.push(`${held} more wait for their sketch: ${waiting} sketches already wait for a person, and the limit is ${view.settings.sketchLimit}`);
  return lines.join("\n");
}

export function nextJson(repo, { jobs, held, waiting }) {
  return { repo, jobs: jobs.map(({ job, task, begun }) => ({ job, begun, ...one(task) })), sketchesHeld: held, sketchesWaiting: waiting };
}

export function peopleText(view, repo, tasks, heading) {
  const lines = [`${repo}: ${tasks.length} ${heading}`];
  tasks.forEach((t) => {
    lines.push(lineOf(t, repo));
    lines.push(`           stage: ${t.stage} | waits for: ${t.waitsForWho}${t.author ? ` | written by @${t.author}` : ""}`);
    if (t.brainLink) lines.push(`           brain: ${t.brainLink}`);
    lines.push(`           ${t.url}`);
    if (t.stage === "needs-human") {
      const q = questionsOf(t);
      if (q) {
        lines.push(`           the office's questions (${dayOf(q.at, view.tz)}):`);
        for (const l of q.body.replace(/\r\n/g, "\n").split("\n").slice(1, 15)) lines.push(`             ${l}`);
      } else lines.push("           no question from the office yet");
    }
  });
  return lines.join("\n");
}

// `clerk why`: the place, class and reason; the inputs as read; the booked days; the
// minutes done; the hold; what did not read; and `spent`.
export function whyText(view, t) {
  const p = t.plan;
  const i = p.inputs;
  const repo = t.repo;
  const lines = [`${t.repo}#${t.number} ${t.title}`, `place ${p.place || "–"} · class ${p.class} · ${localize(p.reason, repo) || "no reason to give"}`];
  const inputs = [];
  if (p.now) inputs.push("now (set today)");
  else if (p.nowSetOn || (t.labels || []).some((l) => lower(l) === "now")) inputs.push(`now set on ${p.nowSetOn || "a day not known"} (not today)`);
  inputs.push(i.prio ? `prio ${i.prio}` : "prio 4 (no label)");
  inputs.push(`Minutes ${i.minutes}`);
  if (i.perDay) inputs.push(`Per day ${i.perDay}`);
  if (i.start) inputs.push(`Start ${i.start}`);
  if (i.deadline) inputs.push(`Deadline ${i.deadline}${i.deadlineFrom === "milestone" ? " (its milestone's)" : ""}`);
  if (i.milestone) inputs.push(`milestone "${i.milestone.title}" (${i.milestone.start || "…"} to ${i.milestone.due || "…"})`);
  if (i.whole) inputs.push("whole");
  if (i.repeat) inputs.push(`repeat ${i.repeat.ok ? i.repeat.days.join(" ") : "(no days read)"}${i.repeat.from ? ` from ${i.repeat.from}` : ""}${i.repeat.until ? ` until ${i.repeat.until}` : ""}`);
  if (i.waiting) inputs.push(`waiting${i.followUp ? `, follow up ${i.followUp}` : ""}`);
  if (t.kind === "life") inputs.push(i.cat ? (i.budgeted ? `cat:${i.cat} (its budget and the day total)` : `cat:${i.cat}, not in the budgets (day total)`) : "no category (day total)");
  lines.push(`inputs: ${inputs.join(" · ")}`);
  if (p.days.length) lines.push(`booked: ${p.days.map((d) => `${d.day.slice(5)} ${d.minutes}`).join(" · ")}${p.finish ? ` (done about ${p.finish})` : ""}`);
  else {
    const why = p.atRisk
      ? "a deadline that cannot be met leaves no bookings"
      : p.overdue
        ? "a passed deadline is not booked: it needs a new date"
        : p.nowShort
          ? "now is booked today or not at all"
          : p.class === "waiting-person"
            ? "it waits for a person and uses no minutes"
            : !p.place
              ? "no place, so no days"
              : p.left === 0 && !p.repeat
                ? "all its minutes are done"
                : p.unbooked
                  ? "it waits for its blocker to be booked"
                  : p.noRoom.length
                    ? "no room on its day"
                    : null;
    lines.push(`booked: none${why ? ` (${why})` : ""}`);
  }
  if (p.repeat) lines.push(`done: ${p.done} min${p.doneByDay.length ? ` (${p.doneByDay.map((d) => `${d.day.slice(5)} ${d.minutes}`).join(" · ")})` : ""}${p.missed.length ? ` · missed: ${p.missed.map((d) => d.slice(5)).join(", ")}` : ""}`);
  else lines.push(`done: ${p.done} of ${p.minutes} min${p.doneByDay.length ? ` (${p.doneByDay.map((d) => `${d.day.slice(5)} ${d.minutes}`).join(" · ")})` : ""}`);
  const held = p.hold && p.hold.days && p.hold.days.length ? ` (${p.hold.days.map((d) => `${d.day.slice(5)} ${d.minutes}`).join(" · ")})` : "";
  if (p.hold) lines.push(p.hold.released ? `hold: released${p.hold.because ? ` with ${localize(p.hold.because, repo)}` : ""} (needed ${p.hold.needed}, found ${p.hold.found})` : `hold: ${p.hold.found} min kept for it until its turn${held}`);
  for (const n of p.notRead) lines.push(`${/ not read|refused|written \d+ times/.test(n) ? "not read" : "note"}: ${n}`);
  lines.push(`spent: ${spentText(t)}`);
  if (t.kind === "office") lines.push(`stage: ${t.stage} · waits for: ${t.waitsForWho}`);
  if (p.after.length || p.outside.length) lines.push(`blocked by: ${[...p.after.map((x) => localize(x, repo)), ...p.outside.map((o) => (o.id ? `${localize(o.id, repo)} (outside${o.unknown ? ", unknown" : ""})` : "an issue it cannot read (outside, unknown)"))].join(", ")}`);
  if (t.waitedBy.length) lines.push(`waited for by: ${t.waitedBy.map((x) => nameIn(x, repo)).join(", ")}`);
  if (t.mends && t.mends.length) lines.push(`mends: ${t.mends.map((m) => (lower(m.repo) === lower(repo) ? `#${m.number}` : `${m.repo}#${m.number}`)).join(", ")}`);
  if (t.brainLink) lines.push(`brain: ${t.brainLink}`);
  lines.push(t.url);
  return lines.join("\n");
}

function filterArea(tasks, area) {
  if (!area) return tasks;
  return tasks.filter((t) => t.areas.some((a) => lower(a) === lower(area)));
}

function one(t) {
  const p = t.plan;
  return {
    id: p.id,
    place: p.place,
    class: p.class,
    reason: p.reason,
    line: p.line,
    title: t.title,
    url: t.url,
    kind: t.kind,
    stage: t.kind === "office" ? t.stage : null,
    waitsFor: t.waitsForWho,
    brain: t.brainLink,
    prio: p.prio,
    prioFrom: p.prioFrom,
    due: p.due,
    dueFrom: p.dueFrom,
    minutes: p.minutes,
    done: p.done,
    left: p.left,
    days: p.days.map((d) => ({ day: d.day, minutes: d.minutes })),
    today: p.today,
    begins: p.begins,
    finish: p.finish,
    after: p.after,
    outside: p.outside,
    overdue: p.overdue,
    atRisk: p.atRisk,
    followUp: p.followUp,
    notRead: p.notRead,
    areas: t.areas,
    cat: p.cat,
    assignees: t.assignees,
    author: t.author,
    spentMinutes: Object.fromEntries(Object.entries(t.spent).map(([k, ms]) => [k, Math.round(ms / 60000)])),
  };
}

export function nowJson(view, repos, { area } = {}) {
  const shown = view.tasks.filter((t) => repos.some((r) => lower(r) === lower(t.repo)));
  const list = filterArea(shown, area).sort((a, b) => view.plan.tasks.indexOf(a.plan) - view.plan.tasks.indexOf(b.plan));
  return {
    today: view.today,
    clock: view.clock,
    repos,
    days: view.plan.days,
    now: list.filter((t) => t.plan.class === "doable").map(one),
    list: list.map(one),
    circles: view.plan.circles,
    conflicts: view.plan.conflicts,
    pools: Object.values(view.plan.pools)
      .filter((p) => p.kind !== "life" || repos.some((r) => lower(r) === lower(p.repo)))
      .map((p) => ({ id: p.id, repo: p.repo, person: p.person, doneToday: p.doneToday, week: p.days.slice(0, 7) })),
  };
}

export function peopleJson(view, repo, tasks) {
  return { repo, tasks: tasks.map((t) => ({ ...one(t), questions: t.stage === "needs-human" && questionsOf(t) ? questionsOf(t).body : null })) };
}

// ---- for GitHub ----------------------------------------------------------------------------

const linkTo = (t, repo) => (lower(t.repo) === lower(repo) ? `#${t.number}` : `${t.repo}#${t.number}`);

function officeLine(t, repo, i) {
  const parts = t.plan.parts.map((x) => localize(x, repo));
  return `${i + 1}. ${linkTo(t, repo)}${parts.length ? ` · ${parts.join(" · ")}` : ""}${t.brainLink ? ` · [sketch](${t.brainLink})` : ""}`;
}

export function doNowBody(view, v) {
  if (v.product.kind === "life") return lifeDoNowBody(view, v);
  const inOrder = [...v.tasks].sort((a, b) => view.plan.tasks.indexOf(a.plan) - view.plan.tasks.indexOf(b.plan));
  const of = (cls) => inOrder.filter((t) => t.plan.class === cls);
  const out = [bodyMark("do-now"), "", "The office's order of its open tasks, kept by the clerk. The clerk rewrites this text when the order changes, so an edit here does not last.", ""];
  const section = (name, tasks, fmt) => {
    out.push(`## ${name}`, "");
    if (tasks.length) tasks.forEach((t, i) => out.push(fmt(t, i)));
    else out.push("Nothing.");
    out.push("");
  };
  section("Do now", of("doable"), (t, i) => officeLine(t, v.repo, i));
  section("For people", of("waiting-person"), (t, i) => officeLine(t, v.repo, i));
  section("Being built", of("building"), (t, i) => officeLine(t, v.repo, i));
  section("The office's turn", of("office"), (t, i) => officeLine(t, v.repo, i));
  section("After another task", of("queued"), (t, i) => officeLine(t, v.repo, i));
  section("Not placed", inOrder.filter((t) => !t.plan.place), (t) => `- ${linkTo(t, v.repo)} · ${whyShort(t, v.repo)}`);
  if (view.views.length > 1) out.push(`The places are those of one order across ${view.views.map((x) => x.repo).join(", ")}.`, "");
  out.push(
    `How the order is made: a task comes after every open issue that blocks it, and passes its priority and its deadline down to what it waits for. Then \`now\` (today only), an overdue task, \`prio:1\` before \`prio:4\` (no label counts as 4), a planned important task, the earlier deadline, the older issue. The days are booked from ${view.settings.minutesPerPersonPerDay} minutes a person a day: fixed days and repeats first, deadline work held as late as possible, then every task in this order. «Not placed»: a circle, a date conflict, waiting, or waiting for one of those.`,
  );
  let body = out.join("\n");
  if (body.length > 60000) body = `${body.slice(0, 60000)}\n\n(cut: the list is longer than an issue can hold)`;
  return body;
}

function lifeDoNowBody(view, v) {
  const repo = v.repo;
  const { day0, overdue, today, followUp, notPlaced } = lifeParts(view, v);
  const pool = poolOf(view, v);
  const out = [bodyMark("do-now"), `Do now — ${DAY_NAMES[weekdayOf(view.today)]} ${view.today}`, "", `## Today · ${day0.booked} of ${day0.capacity} min booked · ${pool.doneToday} done`, ""];
  let n = 0;
  const listed = new Set();
  for (const t of overdue) {
    n += 1;
    listed.add(t);
    out.push(`${n}. ${linkTo(t, repo)} · ${t.plan.about.map((x) => localize(x, repo)).join("; ")}`);
  }
  for (const x of today) {
    if (listed.has(x.t)) continue;
    n += 1;
    listed.add(x.t);
    const about = x.t.plan.about.map((y) => localize(y, repo)).join("; ");
    out.push(`${n}. ${linkTo(x.t, repo)} · ${x.minutes} min · done ${x.t.plan.doneToday || 0}${about ? ` · ${about}` : ""}`);
  }
  if (!n) out.push("Nothing is booked today.");
  out.push("", "## Follow up", "");
  if (followUp.length) for (const t of followUp) out.push(`- ${linkTo(t, repo)} · follow up ${t.plan.followUp.slice(5)}${ago(t.plan.followUp, view.today)}`);
  else out.push("Nothing to follow up.");
  out.push("", "## Not placed", "");
  if (notPlaced.length) for (const t of notPlaced) out.push(`- ${linkTo(t, repo)} · ${whyShort(t, repo)}`);
  else out.push("Nothing.");
  out.push("", "The clerk writes this from the open issues and rewrites it when it changes; an edit here does not last. Record work with a comment `done 30`, push a task to tomorrow with `later`, and put one after another with `after #12`.");
  return out.join("\n");
}

function ago(dayText, today) {
  const n = daysBetween(dayText, today);
  return n <= 0 ? " (today)" : n === 1 ? " (1 day ago)" : ` (${n} days ago)`;
}

// «This week»: days 1 to 7, each with what is booked on it, then the missed occurrences.
export function thisWeekBody(view, v) {
  const repo = v.repo;
  const pool = poolOf(view, v);
  const out = [bodyMark("this-week"), `This week — ${view.today} to ${addDays(view.today, 6)}`, ""];
  for (const d of pool.days.slice(0, 7)) {
    out.push(`## ${short(d.day)} ${d.day.slice(5)} · ${d.booked} of ${d.capacity}`);
    const items = d.tasks.map((x) => ({ t: view.byId.get(lower(x.id)), minutes: x.minutes })).filter((x) => x.t);
    out.push(items.length ? items.map((x) => `${linkTo(x.t, repo)} ${x.minutes}`).join(" · ") : "Nothing booked.", "");
  }
  const missed = v.tasks.flatMap((t) => t.plan.missed.map((d) => ({ t, d }))).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.t.number - b.t.number));
  out.push("## Missed", "");
  if (missed.length) for (const x of missed) out.push(`- ${linkTo(x.t, repo)} · ${short(x.d)} ${x.d.slice(5)}`);
  else out.push("Nothing missed.");
  return out.join("\n");
}

// The release note.
export function releaseNote(tag, prev, { landed, back }, { tz, repo }) {
  const out = [`<!-- office:meeting release ${tag} -->`, `### Release note, ${tag} (${prev ? `since ${prev}` : "the first release tag"})`, "", "**What it holds**", ""];
  if (landed.length) for (const c of landed) out.push(`- #${c.number} (landed ${dayOf(c.closedAt, tz)})${c.onTestUrl ? ` · [on test](${c.onTestUrl})` : ""}`);
  else out.push("- nothing landed between the two tags");
  out.push("", "**Sent back since the last release**", "");
  if (back.length) for (const b of back) out.push(`- #${b.number} (${dayOf(b.at, tz)}${b.who ? `, @${b.who}` : ""}): ${b.words ? `«${localize(b.words, repo)}»` : "sent back by the label, with no words written"}`);
  else out.push("- none");
  return out.join("\n");
}

export function meetingsBody() {
  return [bodyMark("meetings"), "", "The clerk writes its daily, weekly and release notes here, from facts only (no AI)."].join("\n");
}

export function circleComment(circle, repo) {
  return [bodyMark("circle"), localize(circle.words, repo)].join("\n");
}

export function conflictComment(c, repo) {
  return [bodyMark("conflict"), localize(c.words, repo)].join("\n");
}

const pct = (x) => (x == null ? "none landed" : `${Math.round(x * 100)}%`);

export function meetingNote(kind, key, facts, { tz, today, repo }) {
  const title = kind === "daily" ? `Daily note, ${today}` : `Weekly note, ${key} (the 7 days to ${today})`;
  const out = [`<!-- office:meeting ${kind} ${key} -->`, `### ${title}`, ""];
  const section = (name, items, fmt) => {
    out.push(`**${name}**`, "");
    if (items.length) for (const x of items) out.push(`- ${localize(fmt(x), repo)}`);
    else out.push("- none");
    out.push("");
  };
  const since = (iso) => {
    const d = dayOf(iso, tz);
    const n = daysBetween(d, today);
    return `since ${d} (${n === 0 ? "today" : n === 1 ? "1 day" : `${n} days`})`;
  };
  if (kind === "weekly") {
    const w = facts.week;
    out.push(
      "**The five numbers**",
      "",
      `1. Days from order to test, the middle value: ${w.middleDays == null ? "none landed" : `${w.middleDays.toFixed(1)}`}`,
      `2. Sent back: ${pct(w.sentBack)}; sent back twice: ${pct(w.sentBackTwice)}`,
      `3. Mend an earlier task: ${pct(w.mends)}`,
      `4. Landed on test: ${w.landed}`,
      `5. Minutes a person was waited for, per landed task: ${w.humanMinutes == null ? "none landed" : Math.round(w.humanMinutes)}`,
      "",
    );
    if (facts.watch && facts.watch.notes) {
      const x = facts.watch;
      out.push("**The daily notes**", "", `- daily notes in these 7 days: ${x.notes}, the last on ${x.last}`);
      if (x.silent) out.push(`- no daily note since ${x.last}: what writes it each day may have stopped`);
      out.push("");
    }
    section("Landed on test", facts.landed, (c) => `#${c.number} (${dayOf(c.closedAt, tz)})${c.onTestUrl ? ` · [on test](${c.onTestUrl})` : ""}`);
    for (const l of facts.lives || []) {
      out.push(`**${l.repo}, a person's own tasks**`, "");
      out.push(`- minutes done this week, per category: ${l.perCat.length ? l.perCat.map(([c, m]) => `${c} ${m}`).join(" · ") : "none"}`);
      out.push(`- finished this week: ${l.finished} tasks; guessed ${l.guessed} min, done ${l.done} min`, "");
    }
    return out.join("\n").trimEnd();
  }
  out.push("**The oldest task that waits for a person**", "");
  out.push(facts.oldest ? `- ${nameIn(facts.oldest.task, repo)}: ${since(facts.oldest.since)}` : "- none");
  out.push("");
  section("Became ready since yesterday", facts.ready, (x) => `${nameIn(x.task, repo)} (${clock(x.at, tz)})${x.task.brainLink ? ` · [sketch](${x.task.brainLink})` : ""}`);
  section("Waits for a person", facts.waiting, (x) => `${nameIn(x.task, repo)}: for ${x.task.waitsForWho}, ${since(x.since)}`);
  section("Landed on test", facts.landed, (c) => `#${c.number} (${dayOf(c.closedAt, tz)})${c.onTestUrl ? ` · [on test](${c.onTestUrl})` : ""}`);
  section("Overdue and at risk", facts.risk, (t) => `${nameIn(t, repo)}: ${t.plan.reason}`);
  section("Circles, conflicts, outside waits and follow-ups", [...facts.circles.map((c) => ({ c })), ...facts.conflicts.map((k) => ({ k })), ...facts.outside.map((t) => ({ t })), ...facts.followUps.map((f) => ({ f }))], (x) => {
    if (x.c) return `a circle: ${x.c.way.join(" → ")}`;
    if (x.k) return `a conflict: ${x.k.words}`;
    if (x.f) return `${nameIn(x.f, repo)}: waiting; follow up ${x.f.plan.followUp}`;
    return `${nameIn(x.t, repo)} ${x.t.plan.outside.map((o) => `waits for ${o.id || "an issue it cannot read"} (outside${o.unknown ? ", unknown" : ""})`).join(", ")}`;
  });
  const s = facts.sketches;
  out.push("**Sketches that wait**", "");
  out.push(`- ${s.waiting} of ${s.limit} across the office's repositories`);
  out.push(
    s.judged
      ? `- sent back in the last 14 days: ${Math.round(s.share * 100)}% of ${s.judged}; ${s.share > s.stop ? `above the stop of ${Math.round(s.stop * 100)}%: no new sketch starts, only mending` : `the stop is ${Math.round(s.stop * 100)}%: sketching goes on`}`
      : "- nothing was judged in the last 14 days",
  );
  return out.join("\n").trimEnd();
}
