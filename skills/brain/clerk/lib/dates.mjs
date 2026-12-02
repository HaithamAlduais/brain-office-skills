// Dates as the owner reads them: a day is a calendar day in one time zone.

export function zone(config) {
  if (config && config.timezone) return config.timezone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

// "YYYY-MM-DD" of a moment, in the time zone.
export function day(moment, tz) {
  const d = moment instanceof Date ? moment : new Date(moment);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// "HH:MM" of a moment, in the time zone.
export function clock(moment, tz) {
  const d = moment instanceof Date ? moment : new Date(moment);
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

export function addDays(dayText, n) {
  return new Date(Date.parse(`${dayText}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

export function weekdayOf(dayText) {
  return ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][new Date(`${dayText}T00:00:00Z`).getUTCDay()];
}

// ISO week of a calendar day: "2026-W48".
export function week(dayText) {
  const [y, m, d] = dayText.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  const weekday = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const n = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(n).padStart(2, "0")}`;
}

// Whole days from one calendar day to another.
export function daysBetween(fromDay, toDay) {
  const a = Date.parse(`${fromDay}T00:00:00Z`);
  const b = Date.parse(`${toDay}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export function isDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const t = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === text;
}
