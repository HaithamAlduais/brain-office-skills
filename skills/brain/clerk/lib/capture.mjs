// `clerk add`'s capture grammar: a person's typed words to issues,
// with no AI. English is built in (words.json); each product's other languages add their words in
// the settings (repos[].captureWords). One line is one task.
import { WEEKDAYS, addDays, isDay, weekdayOf, westernDigits } from "../order.mjs";
import { WORDS } from "./words.mjs";

const LISTS = ["minutes", "hours", "before", "by", "from", "until", "today", "tomorrow", "prio:1", "prio:2", "prio:3", "prio:4", "now", "whole", "every", "daily", "after"];
const norm = (s) => westernDigits(String(s || "")).replace(/\s+/g, " ").trim().toLowerCase();
const longestFirst = (xs) => [...new Set(xs.map(norm).filter(Boolean))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));

// The words of every row: English and the repository's languages; the categories are the names of
// its budgets and their words.
export function wordsFor(product = {}) {
  const w = { weekdays: {}, categories: {} };
  for (const k of LISTS) w[k] = [...WORDS.capture[k]];
  for (const d of WEEKDAYS) w.weekdays[d] = [...WORDS.capture.weekdays[d]];
  for (const name of Object.keys(product.budgets || {})) if (name !== "total") w.categories[name] = [name];
  for (const lang of Object.values(product.captureWords || {})) {
    for (const k of LISTS) if (Array.isArray(lang[k])) w[k].push(...lang[k]);
    for (const [d, list] of Object.entries(lang.weekdays || {})) if (w.weekdays[d]) w.weekdays[d].push(...list);
    for (const [name, list] of Object.entries(lang.categories || {})) if (w.categories[name.toLowerCase()]) w.categories[name.toLowerCase()].push(...list);
  }
  for (const k of LISTS) w[k] = longestFirst(w[k]);
  for (const d of WEEKDAYS) w.weekdays[d] = longestFirst(w.weekdays[d]);
  for (const name of Object.keys(w.categories)) w.categories[name] = longestFirst(w.categories[name]);
  return w;
}

// The day a word names, from today: YYYY-MM-DD, MM-DD (the next such date on or after today), a
// weekday (`next`: its next one, today counted unless `notToday`), today or tomorrow. A day before
// today does not read.
function dayOf(text, w, today, { notToday = false } = {}) {
  const s = norm(text);
  let day = null;
  if (isDay(s)) day = s;
  else if (/^\d{2}-\d{2}$/.test(s)) {
    const y = Number(today.slice(0, 4));
    for (const year of [y, y + 1]) {
      const d = `${year}-${s}`;
      if (isDay(d) && d >= today) {
        day = d;
        break;
      }
    }
  } else if (w.today.includes(s)) day = today;
  else if (w.tomorrow.includes(s)) day = addDays(today, 1);
  else {
    const wd = WEEKDAYS.find((d) => w.weekdays[d].includes(s));
    if (wd) for (let i = notToday ? 1 : 0; i <= 7 && !day; i += 1) if (weekdayOf(addDays(today, i)) === wd) day = addDays(today, i);
  }
  return day && day >= today ? day : null;
}

const after = (s, words) => {
  for (const k of words) if (s.startsWith(`${k} `)) return s.slice(k.length + 1).trim();
  return null;
};

// What one piece (or a group of trailing words) says, or null when it does not read as a whole.
function fieldOf(text, w, today, { trailing = false } = {}) {
  const s = norm(text);
  if (!s) return null;
  // A duration: 45m, 45 min, 1.5h, 2 hours, 1h30.
  const unit = (u, list) => list.includes(u);
  let m = s.match(/^(\d+(?:\.\d+)?)\s*([^\d\s.][^\d\s]*)$/);
  let minutes = null;
  if (m && unit(m[2], w.minutes)) minutes = Number(m[1]);
  else if (m && unit(m[2], w.hours)) minutes = Number(m[1]) * 60;
  m = s.match(/^(\d+)\s*([^\d\s]+)\s*(\d{1,2})\s*([^\d\s]*)$/);
  if (minutes === null && m && unit(m[2], w.hours) && (!m[4] || unit(m[4], w.minutes))) minutes = Number(m[1]) * 60 + Number(m[3]);
  if (minutes !== null) {
    const n = Math.round(minutes);
    return n >= 1 && n <= 1440 ? { thing: "minutes", line: ["Minutes", String(n)], shown: `Minutes: ${n}` } : null;
  }
  for (const p of [1, 2, 3, 4]) if (w[`prio:${p}`].includes(s)) return { thing: "prio", label: `prio:${p}`, shown: `prio:${p}` };
  if (w.today.includes(s) || w.tomorrow.includes(s)) {
    const d = dayOf(s, w, today);
    return { thing: "deadline", line: ["Deadline", d], shown: `Deadline: ${d}` };
  }
  // `before <day>`: the day before it; a weekday is its next one, today's weekday meaning next week's.
  let rest = after(s, w.before);
  if (rest !== null) {
    const d = dayOf(rest, w, today, { notToday: true });
    const day = d ? addDays(d, -1) : null;
    return day && day >= today ? { thing: "deadline", line: ["Deadline", day], shown: `Deadline: ${day}` } : null;
  }
  rest = after(s, w.by);
  if (rest !== null) {
    const d = dayOf(rest, w, today);
    return d ? { thing: "deadline", line: ["Deadline", d], shown: `Deadline: ${d}` } : null;
  }
  if (trailing) return null;
  if (w.now.includes(s)) return { thing: "now", label: "now", shown: "now" };
  if (w.whole.includes(s)) return { thing: "whole", label: "whole", shown: "whole" };
  rest = after(s, w.from);
  if (rest !== null) {
    const d = dayOf(rest, w, today);
    return d ? { thing: "start", day: d } : null;
  }
  rest = after(s, w.until);
  if (rest !== null) {
    const d = dayOf(rest, w, today);
    return d ? { thing: "until", line: ["Until", d], shown: `Until: ${d}` } : null;
  }
  if (w.daily.includes(s)) return { thing: "repeat", days: "daily" };
  rest = after(s, w.every);
  if (rest !== null) {
    const days = [];
    for (const word of rest.split(/[\s,،]+/).filter(Boolean)) {
      const d = WEEKDAYS.find((x) => w.weekdays[x].includes(word));
      if (!d) return null;
      if (!days.includes(d)) days.push(d);
    }
    return days.length ? { thing: "repeat", days: days.length === 7 ? "daily" : days.join(" ") } : null;
  }
  rest = after(s, w.after);
  if (rest !== null) {
    const r = rest.match(/^(?:([a-z0-9_.-]+\/[a-z0-9_.-]+))?#(\d+)$/i);
    if (r) return { thing: `after ${r[1] || ""}#${r[2]}`, after: { repo: r[1] || null, number: Number(r[2]) }, shown: `after ${r[1] || ""}#${r[2]}` };
  }
  return null;
}

// Each non-empty line of the text as one task: { title, labels, lines: [[name, value]], after, read }.
export function parseCapture(text, { today, product = {}, words = wordsFor(product) }) {
  const out = [];
  for (const raw of westernDigits(String(text || "")).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const pieces = line.split(" / ");
    let summary = pieces[0].trim();
    const labels = [];
    const read = [];
    // The category prefix, at the very start of the first piece.
    const head = norm(summary);
    for (const [name, list] of Object.entries(words.categories)) {
      const hit = list.find((k) => head.startsWith(`${k}:`));
      if (!hit) continue;
      const rest = summary.slice(summary.toLowerCase().indexOf(":") + 1).trim();
      if (rest) {
        labels.push(`cat:${name}`);
        read.push(`cat:${name}`);
        summary = rest;
      }
      break;
    }
    // At most three trailing fields of the first piece, each of the last 4, 3, 2 or 1 words.
    let wordsLeft = summary.split(/\s+/).filter(Boolean);
    const peeled = [];
    for (let step = 0; step < 3; step += 1) {
      let got = null;
      for (const n of [4, 3, 2, 1]) {
        if (n >= wordsLeft.length) continue;
        const f = fieldOf(wordsLeft.slice(-n).join(" "), words, today, { trailing: true });
        if (f) {
          got = { f, words: wordsLeft.slice(-n) };
          wordsLeft = wordsLeft.slice(0, -n);
          break;
        }
      }
      if (!got) break;
      peeled.unshift(got);
    }
    const fields = [...peeled.map((p) => ({ f: p.f, text: p.words.join(" "), peeled: true })), ...pieces.slice(1).map((p) => ({ f: fieldOf(p, words, today), text: p.trim(), peeled: false }))];
    const set = new Set();
    const keptPeeled = [];
    const keptPieces = [];
    for (const x of fields) {
      if (!x.f || set.has(x.f.thing)) {
        (x.peeled ? keptPeeled : keptPieces).push(x.text);
        continue;
      }
      set.add(x.f.thing);
      x.used = true;
    }
    const used = fields.filter((x) => x.used).map((x) => x.f);
    const repeat = used.find((f) => f.thing === "repeat");
    // `until` reads only with a repeat; alone it stays in the title.
    for (const x of fields) {
      if (x.used && x.f.thing === "until" && !repeat) {
        x.used = false;
        (x.peeled ? keptPeeled : keptPieces).push(x.text);
      }
    }
    const lines = [];
    const after_ = [];
    const flags = [];
    const start = fields.find((x) => x.used && x.f.thing === "start");
    for (const x of fields.filter((y) => y.used)) {
      const f = x.f;
      if (f.label) {
        labels.push(f.label);
        flags.push(f.shown);
      }
      if (f.after) {
        after_.push(f.after);
        flags.push(f.shown);
      }
    }
    const lineOf = (thing) => fields.find((x) => x.used && x.f.thing === thing);
    const minutes = lineOf("minutes");
    if (minutes) lines.push(minutes.f.line);
    if (start && !repeat) lines.push(["Start", start.f.day]);
    const deadline = lineOf("deadline");
    if (deadline) lines.push(deadline.f.line);
    if (repeat) {
      labels.push("repeat");
      lines.push(["Repeat", repeat.days]);
      lines.push(["From", start ? start.f.day : today]);
      const until = lineOf("until");
      if (until) lines.push(until.f.line);
    }
    for (const [k, v] of lines) read.push(`${k}: ${v}`);
    if (repeat) read.push("repeat");
    read.push(...flags);
    let title = [...wordsLeft, ...keptPeeled].join(" ");
    if (keptPieces.length) title = [title, ...keptPieces].join(" / ");
    if (!title.trim()) title = line;
    out.push({ line, title: title.trim(), labels, lines, after: after_, read });
  }
  return out;
}
