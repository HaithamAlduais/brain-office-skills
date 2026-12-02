// The settings. None is needed: in a project with a Brain, the repository, its test branch and its
// test site come from brain/office.json, and the rest has defaults. A person's own file,
// ~/.office/office.json, is read when it is there and comes first (several repositories, a life
// repository, budgets, another time zone). Beside it the clerk keeps its own small state,
// clerk-state.json: when it last made a pass here, and the numbers of its pinned issues, so it reads
// them back by number and never opens one twice.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { WORDS } from "./words.mjs";

export class SettingsError extends Error {}

const D = WORDS.clerk.defaults;

export const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function officeHome(env = process.env) {
  return env.OFFICE_HOME || join(homedir(), ".office");
}

const CLOCK = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat", "*"];
const WORD_LISTS = ["minutes", "hours", "before", "by", "from", "until", "today", "tomorrow", "prio:1", "prio:2", "prio:3", "prio:4", "now", "whole", "every", "daily", "after"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

// A life repository's budgets: {"total": {"sun": 240, …, "*": n}, "<category>": {…}}, minutes 0 to 1440.
function checkBudgets(budgets) {
  if (budgets === undefined || budgets === null) return null;
  if (typeof budgets !== "object" || Array.isArray(budgets)) throw new SettingsError("budgets must be an object");
  const out = {};
  for (const [name, table] of Object.entries(budgets)) {
    if (!table || typeof table !== "object" || Array.isArray(table)) throw new SettingsError(`budgets.${name} must be an object of days`);
    const key = name.toLowerCase();
    out[key] = {};
    for (const [day, minutes] of Object.entries(table)) {
      if (!DAYS.includes(day.toLowerCase())) throw new SettingsError(`budgets.${name}: "${day}" is not a day; use sun mon tue wed thu fri sat or *`);
      if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) throw new SettingsError(`budgets.${name}.${day}: ${JSON.stringify(minutes)} is not 0 to 1440`);
      out[key][day.toLowerCase()] = minutes;
    }
  }
  return out;
}

const isWords = (v) => Array.isArray(v) && v.every((w) => typeof w === "string" && w.trim());

// A product's other languages for the capture grammar.
function checkCaptureWords(words) {
  if (words === undefined || words === null) return null;
  if (typeof words !== "object" || Array.isArray(words)) throw new SettingsError("captureWords must be an object of languages");
  for (const [lang, w] of Object.entries(words)) {
    if (!w || typeof w !== "object" || Array.isArray(w)) throw new SettingsError(`captureWords.${lang} must be an object`);
    for (const [k, v] of Object.entries(w)) {
      if (WORD_LISTS.includes(k)) {
        if (!isWords(v)) throw new SettingsError(`captureWords.${lang}.${k}: must be a list of words`);
      } else if (k === "weekdays" || k === "categories") {
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new SettingsError(`captureWords.${lang}.${k}: must be an object of lists of words`);
        for (const [d, list] of Object.entries(v)) {
          if (k === "weekdays" && !WEEKDAYS.includes(d)) throw new SettingsError(`captureWords.${lang}.weekdays: "${d}" is not a day; use sun mon tue wed thu fri sat`);
          if (!isWords(list)) throw new SettingsError(`captureWords.${lang}.${k}.${d}: must be a list of words`);
        }
      } else throw new SettingsError(`captureWords.${lang}: "${k}" is not a row of the capture grammar`);
    }
  }
  return words;
}

const timeZone = (v) => {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: v });
    return true;
  } catch {
    return false;
  }
};
// officeLogin: one login (an App's is `<app-name>[bot]`), or a list of the logins that play the
// office's roles by hand.
const oneLogin = (v) => typeof v === "string" && /^[A-Za-z0-9-]+(\[bot\])?$/.test(v);
const loginOk = (v) => oneLogin(v) || (Array.isArray(v) && v.length > 0 && v.every(oneLogin));

// The project's own brain/office.json: the nearest one from a folder upward; null when there is none.
export function projectOf(folder) {
  for (let at = resolve(folder); ; at = dirname(at)) {
    const file = join(at, "brain", "office.json");
    if (existsSync(file)) {
      let raw;
      try {
        raw = JSON.parse(readFileSync(file, "utf8"));
      } catch (e) {
        throw new SettingsError(`${file} is not valid JSON: ${e.message}`);
      }
      if (!raw || typeof raw.repo !== "string" || !REPO.test(raw.repo)) return null;
      return {
        repo: raw.repo,
        kind: "office",
        test: typeof raw.testBranch === "string" && raw.testBranch ? raw.testBranch : "test",
        testSite: typeof raw.testSite === "string" ? raw.testSite : "",
        budgets: null,
        captureWords: checkCaptureWords(raw.captureWords),
        officeLogin: loginOk(raw.officeLogin) ? raw.officeLogin : null,
        timezone: raw.timezone && timeZone(raw.timezone) ? raw.timezone : null,
      };
    }
    if (dirname(at) === at) return null;
  }
}

export function loadSettings(file, env = process.env, folder = process.cwd()) {
  const path = file || env.OFFICE_CONFIG || join(officeHome(env), "office.json");
  const project = projectOf(folder);
  const base = {
    path,
    missing: true,
    project,
    officeLogin: project ? project.officeLogin : null,
    timezone: project ? project.timezone : null,
    minutesPerPersonPerDay: 240,
    sketchLimit: D.sketchLimit,
    sentBackStop: D.sentBackStop,
    horizonDays: 90,
    dayStart: "08:00",
    dayEnd: "22:00",
    passFirst: false,
    repos: [],
  };
  if (!existsSync(path)) {
    if (file) throw new SettingsError(`${path} is not there`);
    return base;
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new SettingsError(`${path} is not valid JSON: ${e.message}`);
  }
  const refuse = (what) => {
    throw new SettingsError(`${path}: ${what}`);
  };
  const ranged = (name, lo, hi, d) => {
    const v = raw[name];
    if (v === undefined) return d;
    if (typeof v !== "number" || v < lo || v > hi) refuse(`${name}: ${JSON.stringify(v)} is not ${lo} to ${hi}`);
    return v;
  };
  const clock = (name, d) => {
    const v = raw[name];
    if (v === undefined) return d;
    if (typeof v !== "string" || !CLOCK.test(v)) refuse(`${name}: ${JSON.stringify(v)} is not a time like 08:00`);
    return v;
  };
  const repos = (Array.isArray(raw.repos) ? raw.repos : []).map((r, i) => {
    if (!r || typeof r.repo !== "string" || !REPO.test(r.repo)) refuse(`repos[${i}] needs "repo": "owner/name"`);
    const kind = r.kind === undefined ? "office" : r.kind;
    if (kind !== "office" && kind !== "life") refuse(`repos[${i}].kind: ${JSON.stringify(kind)} is not office or life`);
    let budgets = null;
    let captureWords = null;
    try {
      budgets = checkBudgets(r.budgets);
      captureWords = checkCaptureWords(r.captureWords);
    } catch (e) {
      if (e instanceof SettingsError) refuse(`repos[${i}].${e.message}`);
      throw e;
    }
    return { ...r, kind, test: r.test || "test", budgets, captureWords };
  });
  const dayStart = clock("dayStart", "08:00");
  const dayEnd = clock("dayEnd", "22:00");
  if (dayEnd <= dayStart) refuse("dayEnd must be after dayStart");
  const login = raw.officeLogin;
  if (login !== undefined && login !== null && login !== "" && !loginOk(login)) refuse(`officeLogin: ${JSON.stringify(login)} is not a login or a list of logins`);
  if (raw.timezone !== undefined && !timeZone(raw.timezone)) refuse(`timezone: ${JSON.stringify(raw.timezone)} is not a time zone`);
  if (raw.passFirst !== undefined && typeof raw.passFirst !== "boolean") refuse(`passFirst: ${JSON.stringify(raw.passFirst)} is not true or false`);
  return {
    ...base,
    missing: false,
    officeLogin: login || base.officeLogin,
    timezone: raw.timezone || base.timezone,
    passFirst: raw.passFirst === true,
    minutesPerPersonPerDay: ranged("minutesPerPersonPerDay", 0, 1440, 240),
    sketchLimit: ranged("sketchLimit", 0, 1000, D.sketchLimit),
    sentBackStop: ranged("sentBackStop", 0, 1, D.sentBackStop),
    horizonDays: ranged("horizonDays", 1, 366, 90),
    dayStart,
    dayEnd,
    repos,
  };
}

function stateFile(env) {
  return join(officeHome(env), "clerk-state.json");
}

export function readState(env = process.env) {
  try {
    const s = JSON.parse(readFileSync(stateFile(env), "utf8"));
    return s && typeof s === "object" && s.repos ? s : { repos: {} };
  } catch {
    return { repos: {} };
  }
}

export function writeState(state, env = process.env) {
  const file = stateFile(env);
  mkdirSync(officeHome(env), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, file);
}

export function repoState(state, repo) {
  const k = repo.toLowerCase();
  if (!state.repos[k]) state.repos[k] = {};
  return state.repos[k];
}

// One pass at a time on this machine. A lock older than ten minutes is taken for left behind.
export function withLock(env, fn) {
  mkdirSync(officeHome(env), { recursive: true });
  const file = join(officeHome(env), "clerk.lock");
  let fd;
  try {
    fd = openSync(file, "wx");
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let old = false;
    try {
      old = Date.now() - statSync(file).mtimeMs > 10 * 60 * 1000;
    } catch {
      old = true;
    }
    if (!old) return { locked: true };
    try {
      unlinkSync(file);
    } catch {
      // another process took it away first
    }
    try {
      fd = openSync(file, "wx");
    } catch {
      return { locked: true };
    }
  }
  try {
    return { locked: false, value: fn() };
  } finally {
    closeSync(fd);
    try {
      unlinkSync(file);
    } catch {
      // already gone
    }
  }
}
