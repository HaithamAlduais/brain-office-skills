// The meetings' notes as text. On GitHub an order is written #n alone, and GitHub shows its title and links it; in a
// chat (`chat`) it carries its title and its address. A section with nothing in it is not written: the last line names
// them together. What waits for a person comes first.
import { bodyMark } from "./tasks.mjs";
import { localize, nameIn, span, standing, standingText } from "./render.mjs";
import { day as dayOf, daysBetween } from "./dates.mjs";

const MOST = 10;
const pct = (x) => (x == null ? "none landed" : `${Math.round(x * 100)}%`);
const days = (n) => (n === 0 ? "today" : n === 1 ? "1 day" : `${n} days`);

export function meetingsBody() {
  return [bodyMark("meetings"), "", "The clerk writes its daily, weekly and release notes here, from facts only (no AI). Close this issue to stop them."].join("\n");
}

function writer({ tz, today, repo, chat }, most = MOST) {
  const out = [];
  const none = [];
  const name = (t) => (chat ? `${nameIn(t, repo)} ${t.title} (${t.url})` : nameIn(t, repo));
  const put = (...lines) => out.push(...lines);
  const section = (title, items, fmt) => {
    if (!items.length) {
      none.push(title.toLowerCase());
      return;
    }
    put(`**${title}**`, "", ...items.slice(0, most).map((x) => `- ${localize(fmt(x), repo)}`));
    if (items.length > most) put(`- and ${items.length - most} more`);
    put("");
  };
  const text = () => `${[...out, ...(none.length ? [`Nothing under: ${none.join(" · ")}.`] : [])].join("\n").trimEnd()}`;
  const since = (iso) => {
    const d = dayOf(iso, tz);
    return `since ${d} (${days(daysBetween(d, today))})`;
  };
  const landed = (c) => `${name(c)} (${dayOf(c.closedAt, tz)})${c.onTestUrl ? ` · [on test](${c.onTestUrl})` : ""}`;
  return { put, section, text, since, landed, name };
}

// Whom it waits for: its assignees, else the person the office's newest comment names in its second line.
function whom(t) {
  if (t.assignees.length) return t.assignees.map((a) => `@${a}`).join(", ");
  const last = [...t.marks].reverse().find((m) => ["questions", "sketch", "verdict", "review"].includes(m.name));
  const named = last && String(last.body).split(/\r?\n/)[1];
  return (named && (named.match(/^@[A-Za-z0-9-]+/) || [])[0]) || "a person";
}

export function releaseNote(tag, prev, { landed, back }, opts) {
  const w = writer(opts, Infinity); // a release names all it holds
  if (!opts.chat) w.put(`<!-- office:meeting release ${tag} -->`);
  w.put(`### Release note, ${tag} (${prev ? `since ${prev}` : "the first release tag"})`, "");
  w.section("What it holds", landed, w.landed);
  w.section("Sent back since the last release", back, (b) => `${w.name(b.task)} (${dayOf(b.at, opts.tz)}${b.who ? `, @${b.who}` : ""}): ${b.words ? `«${b.words}»` : "sent back by the label, with no words written"}`);
  return w.text();
}

export function meetingNote(kind, key, facts, opts) {
  const { today, tz, repo, chat } = opts;
  const w = writer(opts);
  if (!chat) w.put(`<!-- office:meeting ${kind} ${key} -->`);
  w.put(`### ${kind === "daily" ? `Daily note, ${today}` : `Weekly note, ${key} (the 7 days to ${today})`}`, "");
  waitsFirst(w, facts, kind, opts);
  if (kind === "weekly") weekly(w, facts, opts);
  else w.section("Landed on test", facts.landed, w.landed);
  w.section("Closed and not on test (dropped, or work that is not code)", facts.ended, (c) => `${w.name(c)} (${dayOf(c.closedAt, tz)})`);
  w.section("Overdue and at risk", facts.risk, (t) => `${w.name(t)}: ${t.plan.reason}`);
  w.section("Being built, and nothing moved: go on, give it away, or drop it", facts.still, (x) => `${w.name(x.task)}: no word and no label for ${days(x.days)}`);
  w.section("Circles, conflicts, outside waits and follow-ups", [...facts.circles.map((c) => `a circle: ${c.way.join(" → ")}`), ...facts.conflicts.map((c) => `a conflict: ${c.words}`), ...facts.outside.map((t) => `${w.name(t)} ${t.plan.outside.map((o) => `waits for ${o.id || "an issue it cannot read"} (outside${o.unknown ? ", unknown" : ""})`).join(", ")}`), ...facts.followUps.map((t) => `${w.name(t)}: waiting; follow up ${t.plan.followUp}`)], (x) => x);
  const s = facts.sketches;
  w.put("**Where the open orders stand**", "");
  w.put(`- ${facts.open.length ? standingText(standing(facts.open, today, tz), repo) : "none is open"}`);
  w.put(`- sketches that wait for a person: ${s.waiting} of ${s.limit}${s.waiting >= s.limit ? ": no new sketch is started" : ""}`);
  const share = `sent back in the last 14 days: ${s.back} of the ${s.judged} orders judged`;
  if (s.judged) w.put(`- ${share}${s.stopped ? ` (${pct(s.share)}, above ${pct(s.stop)}): no new sketch is started, only what came back is mended` : ""}`);
  w.put("");
  return w.text();
}

function waitsFirst(w, { waiting, proposed, newSince }, kind, { tz, today, chat }) {
  const oldest = waiting[0] && daysBetween(dayOf(waiting[0].since, tz), today);
  const title = waiting.length ? `Waits for a person: ${waiting.length}, the oldest ${oldest ? `for ${days(oldest)}` : "since today"}` : "Waits for a person";
  const link = (t) => (t.brainLink ? ` · [sketch](${t.brainLink})` : "");
  w.section(title, waiting, (t) => `${w.name(t)}: ${whom(t)} ${t.stage === "ready" ? "accepts it, or says what is wrong" : "answers"}, ${w.since(t.since)}${kind === "daily" && Date.parse(t.since) >= newSince ? " · new" : ""}${link(t)}`);
  if (proposed.length) w.put(`Proposed, and nothing is done until the owner says «take #n»: ${proposed.slice(0, MOST).map((t) => (chat ? w.name(t) : `#${t.number}`)).join(" · ")}${proposed.length > MOST ? ` · and ${proposed.length - MOST} more` : ""}`, "");
}

function weekly(w, { week, goals, landed, times, watch, lives }, { repo }) {
  w.put(
    "**The five numbers**",
    "",
    `1. Days from order to test, the middle value: ${week.middleDays == null ? "none landed" : week.middleDays.toFixed(1)}`,
    `2. Sent back: ${pct(week.sentBack)}; sent back twice: ${pct(week.sentBackTwice)}`,
    `3. Mend an earlier order: ${pct(week.mends)}`,
    `4. Landed on test: ${week.landed}`,
    `5. Time a person was waited for, per landed order: ${week.humanMinutes == null ? "none landed" : span(week.humanMinutes * 60000)}`,
    "",
  );
  if (goals) {
    w.put("**Landed on test, by goal**", "");
    for (const g of goals) {
      if (!g.goal && !g.orders.length) continue;
      w.put(`- ${g.goal ? `«${g.goal}»` : "No goal named"}: ${g.orders.length || "nothing"}${g.metWhen ? ` · met when: ${g.metWhen}` : ""}`);
      for (const c of g.orders) w.put(`  - ${localize(w.landed(c), repo)}`);
    }
    w.put("");
  } else w.section("Landed on test", landed, w.landed);
  w.section("Time in each stage, the middle value", times, (r) => `${r.name}, ${r.count === 1 ? "1 order" : `${r.count} orders`}: ${[...r.stages.map(([s, ms]) => `${s} ${span(ms)}`), ...(r.guess ? [`guessed ${Math.round(r.guess)} min`] : [])].join(" · ") || "no stage label was kept"}`);
  if (watch && watch.notes) w.put(`Daily notes in these 7 days: ${watch.notes}, the last on ${watch.last}${watch.silent ? ": what writes them each day may have stopped" : ""}.`, "");
  for (const l of lives) {
    w.put(`**${l.repo}, a person's own tasks**`, "");
    w.put(`- minutes done this week, per category: ${l.perCat.length ? l.perCat.map(([c, m]) => `${c} ${m}`).join(" · ") : "none"}`);
    w.put(`- finished this week: ${l.finished === 1 ? "1 task" : `${l.finished} tasks`}; guessed ${l.guessed} min, done ${l.done} min`, "");
  }
}
