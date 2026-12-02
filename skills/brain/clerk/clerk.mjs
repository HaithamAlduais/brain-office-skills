#!/usr/bin/env node
// The office's clerk: one program with no AI (in words: scheduling.md, beside this folder). GitHub
// issues hold the tasks: in an office repository the open `office` issues, in a life repository (a
// person's own tasks) every open issue. The clerk puts them in one order, books their days
// (order.mjs), and says for each why it is where it is. It talks to GitHub only through `gh`, signed in.
//
//   These only read:
//   clerk now [owner/repo] [--json] [--area NAME]   the order (office) or Today (life), with reasons
//   clerk now [owner/repo] --for LOGIN              needs-human and ready, theirs first; a life repository's Today first
//   clerk now [owner/repo] --needs-human            the tasks that wait for a person, with the office's questions
//   clerk now [owner/repo] --week                   days 1 to 7
//   clerk mine [owner/repo]                         the same as --for with gh's own login
//   clerk next [owner/repo] [--for LOGIN] [--json]  what the office itself can build or sketch now, the first first
//   clerk why owner/repo#N                          one task's place, reasons, days, minutes done, what did not read
//   These write to GitHub (--dry-run says what they would write, and writes nothing):
//   clerk add owner/repo --from FILE                one issue a line, from the capture grammar (or the text itself, or - for stdin)
//   clerk pass [owner/repo]                         stage labels, «blocked by» from `after`, circles, conflicts, the pinned issues
//   clerk meeting daily|weekly|release [owner/repo] a note on the pinned «Meetings» (--dry-run prints it, and needs no login)
//   clerk meeting due [owner/repo]                  each note that is missing, only where «Meetings» is open: for a timer
//   clerk labels owner/repo                         the missing labels of the repository's kind
//
// With no owner/repo: the repositories of ~/.office/office.json, else the one of brain/office.json in the
// folder it is run from. Options: --config FILE, --no-pass (read only, whatever the settings' passFirst
// says), --now ISO-TIME (a fixed moment, for the tests). Node 18 or newer.
import { readFileSync } from "node:fs";
import { makeGh, ClerkError } from "./lib/gh.mjs";
import { makeGitHub } from "./lib/github.mjs";
import { add, freshen, labels, look, needingHuman, nextForOffice, pass, productOf, waitingForMe } from "./lib/commands.mjs";
import { meeting, MEETINGS } from "./lib/meetings.mjs";
import { nextJson, nextText, nowJson, nowText, peopleJson, peopleText, weekText, whyText } from "./lib/render.mjs";
import { loadSettings, REPO, SettingsError } from "./lib/settings.mjs";
import { zone } from "./lib/dates.mjs";

const USAGE = `usage:
  clerk now [owner/repo] [--json] [--area NAME] [--for LOGIN | --needs-human | --week]
  clerk mine [owner/repo]
  clerk next [owner/repo] [--for LOGIN] [--json]
  clerk why owner/repo#N
  clerk add owner/repo --from FILE [--dry-run]  (or the text itself, or - to read it from standard input)
  clerk pass [owner/repo] [--dry-run]
  clerk meeting daily|weekly|release|due [owner/repo] [--dry-run]
  clerk labels owner/repo [--dry-run]
options: --config FILE (default ~/.office/office.json), --no-pass, --now ISO-TIME`;

class UsageError extends Error {}

function parse(argv) {
  const o = { words: [], json: false, needsHuman: false, week: false, forLogin: null, dryRun: false, noPass: false, config: null, now: null, area: null, from: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const value = (name) => {
      const eq = a.indexOf("=");
      if (eq > 0) return a.slice(eq + 1);
      if (i + 1 >= argv.length) throw new UsageError(`${name} needs a value`);
      i += 1;
      return argv[i];
    };
    if (a === "--json") o.json = true;
    else if (a === "--needs-human") o.needsHuman = true;
    else if (a === "--week") o.week = true;
    else if (a === "--dry-run") o.dryRun = true;
    else if (a === "--no-pass") o.noPass = true;
    else if (a === "--config" || a.startsWith("--config=")) o.config = value("--config");
    else if (a === "--now" || a.startsWith("--now=")) o.now = value("--now");
    else if (a === "--area" || a.startsWith("--area=")) o.area = value("--area");
    else if (a === "--for" || a.startsWith("--for=")) o.forLogin = value("--for");
    else if (a === "--from" || a.startsWith("--from=")) o.from = value("--from");
    else if (a === "-h" || a === "--help") o.words.unshift("help");
    else if (a === "-") o.words.push(a);
    else if (a.startsWith("-")) throw new UsageError(`unknown option ${a}`);
    else o.words.push(a);
  }
  return o;
}

function repoWord(word) {
  if (!REPO.test(word)) throw new UsageError(`${word} is not owner/name`);
  return word;
}

function main(argv) {
  const o = parse(argv);
  const [command, ...rest] = o.words;
  if (!command || command === "help") {
    console.log(USAGE);
    return command ? 0 : 2;
  }
  const settings = loadSettings(o.config);
  const tz = zone(settings);
  const now = o.now ? new Date(o.now) : new Date();
  if (Number.isNaN(now.getTime())) throw new UsageError(`--now ${o.now} is not a time`);
  const env = process.env;
  const out = (line) => console.log(line);
  const err = (line) => console.error(line);

  const github = makeGitHub(makeGh(), { say: err });
  // Reading needs no login of its own: a cloud session's gh may not say whose it is.
  const reader = () => {
    try {
      return github.viewer();
    } catch {
      return null;
    }
  };
  const view_ = (asked) => {
    const ran = o.noPass ? null : freshen(github, settings, asked, { now, tz, env, say: err });
    return (ran && ran.view) || look(github, settings, asked, { viewer: reader(), now, tz });
  };
  const all = () => {
    if (!settings.repos.length && settings.project) return [settings.project.repo];
    if (!settings.repos.length) throw new UsageError(`name a repository (owner/name), run this in a project with brain/office.json, or list them in ${settings.path}, like {"repos": [{"repo": "owner/name", "kind": "office"}]}`);
    return settings.repos.map((r) => r.repo);
  };

  if (command === "labels") {
    if (rest.length !== 1) throw new UsageError("clerk labels owner/repo");
    labels(github, settings, repoWord(rest[0]), { dryRun: o.dryRun, say: out });
    return 0;
  }
  if (command === "add") {
    if (rest.length < (o.from ? 1 : 2) || (o.from && rest.length > 1)) throw new UsageError('clerk add owner/repo --from FILE (one task a line), or "TEXT", or - to read the text from standard input');
    const repo = repoWord(rest[0]);
    const text = o.from ? readFileSync(o.from, "utf8").replace(/^\uFEFF/, "") : rest.length === 2 && rest[1] === "-" ? readFileSync(0, "utf8") : rest.slice(1).join("\n");
    add(github, settings, repo, text, { now, tz, dryRun: o.dryRun, say: out });
    return 0;
  }
  if (command === "pass") {
    if (rest.length > 1) throw new UsageError(USAGE);
    pass(github, settings, rest.length ? [repoWord(rest[0])] : all(), { now, tz, env, dryRun: o.dryRun, say: out });
    return 0;
  }
  if (command === "meeting") {
    const kind = rest.shift();
    if (!MEETINGS.includes(kind)) throw new UsageError("clerk meeting daily|weekly|release|due [owner/repo]");
    if (rest.length > 1) throw new UsageError(USAGE);
    meeting(github, settings, rest.length ? [repoWord(rest[0])] : all(), kind, { now, tz, env, dryRun: o.dryRun, say: out });
    return 0;
  }
  if (command === "why") {
    const m = rest.length === 1 && rest[0].match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/);
    if (!m) throw new UsageError("clerk why owner/repo#N");
    const asked = [m[1]];
    const view = view_(asked);
    const t = view.byId.get(`${m[1].toLowerCase()}#${m[2]}`);
    if (!t) throw new ClerkError(`${m[1]}#${m[2]} is not one of the open tasks (${productOf(settings, m[1]).kind === "life" ? "an open issue" : "an open issue with the label office"})`);
    out(whyText(view, t));
    return 0;
  }
  if (command === "next") {
    if (rest.length > 1) throw new UsageError(USAGE);
    const asked = rest.length ? [repoWord(rest[0])] : all();
    const offices = asked.filter((a) => productOf(settings, a).kind !== "life");
    if (!offices.length) throw new UsageError("clerk next is for an office repository: nobody but the person works a life repository");
    const view = view_(asked);
    const lists = offices.map((repo) => ({ repo, found: nextForOffice(github, view, repo, o.forLogin) }));
    if (o.json) out(JSON.stringify(lists.map((l) => nextJson(l.repo, l.found)), null, 2));
    else out(lists.map((l) => nextText(view, l.repo, l.found, o.forLogin)).join("\n\n"));
    return 0;
  }
  if (command === "now" || command === "mine") {
    if (rest.length > 1) throw new UsageError(USAGE);
    const asked = rest.length ? [repoWord(rest[0])] : all();
    const view = view_(asked);
    const shown = view.views.filter((v) => asked.some((a) => a.toLowerCase() === v.repo.toLowerCase()));
    const forLogin = command === "mine" ? view.viewer : o.forLogin;
    if (command === "mine" && !forLogin) throw new ClerkError("GitHub does not say whose login this is: use now --for LOGIN");
    if (o.week) {
      out(shown.map((v) => weekText(view, v.repo)).join("\n\n"));
      return 0;
    }
    if (!forLogin && !o.needsHuman) {
      if (o.json) out(JSON.stringify(nowJson(view, shown.map((v) => v.repo), { area: o.area }), null, 2));
      else out(shown.map((v) => nowText(view, v.repo, { area: o.area })).join("\n\n"));
      return 0;
    }
    const offices = shown.filter((v) => v.product.kind !== "life");
    const lists = offices.map((v) => ({ repo: v.repo, tasks: forLogin ? waitingForMe(view, v.repo, forLogin) : needingHuman(view, v.repo) }));
    if (o.json) {
      out(JSON.stringify(lists.map((l) => peopleJson(view, l.repo, l.tasks)), null, 2));
      return 0;
    }
    // «For me» in a chat joins both kinds: the life repositories' Today first.
    const todays = forLogin ? view.views.filter((v) => v.product.kind === "life").map((v) => nowText(view, v.repo, { todayOnly: true })) : [];
    const heading = forLogin ? `wait for @${forLogin}` : "wait for a person";
    out([...todays, ...lists.map((l) => peopleText(view, l.repo, l.tasks, heading))].join("\n\n"));
    return 0;
  }
  throw new UsageError(`unknown command ${command}\n${USAGE}`);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  if (e instanceof UsageError || e instanceof SettingsError) {
    console.error(`clerk: ${e.message}`);
    process.exitCode = 2;
  } else if (e instanceof ClerkError) {
    console.error(`clerk: ${e.message}`);
    process.exitCode = 1;
  } else {
    console.error(`clerk: ${e && e.stack ? e.stack : e}`);
    process.exitCode = 1;
  }
}
