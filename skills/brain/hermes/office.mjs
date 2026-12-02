#!/usr/bin/env node
// The office's own small commands, for the Hermes plugin (`hermes office …`, `/office`, the Office page) and by hand:
//
//   node skills/brain/hermes/office.mjs lineups [--json]
//       the ready line-ups of models a person picks from (lineups/*.json)
//   node skills/brain/hermes/office.mjs init --repo <owner/name> --lineup <name> [--test test] [--live main] [--checks "<cmd>"]
//                                       [--login <the GitHub login the office writes as>] [--settings <file>] [--hermes <program>]
//                                       [--plan-owner <the login whose orders run> | --shared-key]
//       the settings ~/.office/office.json, made from a line-up and the person's answers; only when there are none yet
//       (an existing file is never written). Keys go by name only.
//   node skills/brain/hermes/office.mjs status [--json] [--settings <file>]
//       the office in plain words: each role, its model, proven or not and why; what runs; what waits for a person; why
//       the office cannot run when it cannot. No network: it reads the settings, model-check.json and the dispatcher's
//       own status.json and cannot-run.json beside them.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, linkSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checksFilesOf, inside } from "./checks.mjs";
import { DAILY, DEFAULT_DATABASE, ROLES, entryHash, loadSettings, settingsOf } from "./settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const LINEUPS = join(HERE, "lineups");
const defaultSettings = () => process.env.OFFICE_SETTINGS || join(homedir(), ".office", "office.json");

/** The ready line-ups, by name (the file's name). */
export function lineups() {
  return Object.fromEntries(readdirSync(LINEUPS).filter((f) => f.endsWith(".json")).sort().map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(LINEUPS, f), "utf8"))]));
}

/** The settings a line-up and the person's answers make. «@home» in a line-up is the Hermes home's own model. */
export function settingsFrom({ lineup, repo, test = "test", live = "main", checks, checksFiles = [], login, sharedLogin = true, planOwner, sharedKey = false, home = { provider: null, model: null }, office = join(homedir(), ".office") }) {
  const l = lineups()[lineup];
  if (!l) throw new Error(`no line-up «${lineup}»: one of ${Object.keys(lineups()).join(", ")}`);
  const at = (v) => (v === "@home" ? (home.provider ?? null) : v);
  const line = (m) => m && { provider: at(m.provider), model: m.model === "@home" ? home.model : m.model };
  if (JSON.stringify(l).includes("@home") && !(home.provider && home.model)) throw new Error(`the line-up «${lineup}» takes the Hermes home's own model, and the home names none (hermes model)`);
  const slug = String(repo).replace("/", "-");
  return {
    officeLogin: login, sharedLogin, ...(sharedKey ? { sharedKey } : planOwner ? { planOwner } : {}), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", sketchLimit: 7, sentBackStop: 0.3,
    lineup,
    repos: [{ repo, test, live, ...(checks ? { checks } : {}), checksFiles, clone: join(office, "clones", slug), workdir: join(office, "agents", slug), testSecretsByName: [] }],
    // (the merger and the cleaner are written with their hour «off»: the person turns each on)
    roles: Object.fromEntries([...ROLES, ...DAILY].map((r) => [r, { ...(DAILY.includes(r) ? { at: l.roles[r].at ?? "off" } : {}), model: line(l.roles[r].model), ...(l.roles[r].vision ? { vision: line(l.roles[r].vision) } : {}), ...(l.roles[r].routing ? { routing: l.roles[r].routing } : {}) }])),
    endpoints: l.endpoints ?? {},
    plans: Object.fromEntries(Object.entries(l.plans ?? {}).map(([p, v]) => [at(p), v])),
  };
}

/** Written whole, once: never over a file that is there, never through a link. */
function writeNew(file, text) {
  const mine = `${file}.${process.pid}.new`;
  writeFileSync(mine, text, { mode: 0o600, flag: "wx" });
  try { linkSync(mine, file); } finally { rmSync(mine, { force: true }); }
}

/** A file's text on the product's test branch, or null (a folder is no file): through gh, or from a folder of the
 *  product's files (`--files-from`, for the tests and a walled proof). */
function readerFor(repo, test, from) {
  if (from) return (p) => { try { return readFileSync(join(from, p), "utf8"); } catch { return null; } };
  return (p) => {
    const r = spawnSync("gh", ["api", "-H", "Accept: application/vnd.github.raw", `repos/${repo}/contents/${p.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(test)}`], { encoding: "utf8" });
    if (r.status !== 0) return null;
    try { const j = JSON.parse(r.stdout); if (Array.isArray(j) && j.every((x) => x && typeof x === "object" && "type" in x)) return null; } catch { /* a file's own text */ }  // a folder's listing: no file
    return r.stdout;
  };
}

const sha = (t) => createHash("sha256").update(t).digest("hex");
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
const line = (m) => (m ? `${m.provider} / ${m.model}` : "none");

/** What the office is, as its page shows it. */
export function status(file = defaultSettings(), now = Date.now()) {
  if (!existsSync(file)) return { set: false, why: `no settings at ${file}: run «hermes office setup»` };
  let s;
  try { s = loadSettings(file); } catch (e) { return { set: false, why: e.message }; }
  const rows = readJson(s.modelCheck)?.rows ?? {};
  const pass = readJson(join(s.dir, "status.json"));
  const cannot = { ...(readJson(join(s.dir, "cannot-run.json"))?.roles ?? {}) };
  const roles = Object.keys(s.roles).map((r) => {
    const row = rows[r];
    const failedProbes = row ? Object.entries(row.probes ?? {}).filter(([, p]) => !p?.passed).map(([k]) => k) : [];
    const proven = !!row && row.passed === true && row.hash === entryHash(s, r);
    const why = proven ? "" : !row ? "not proven yet: run «hermes office setup»" : row.hash !== entryHash(s, r) ? "its model line changed since it was proven: run «hermes office setup»"
      : `not proven: ${failedProbes.length ? `the probe${failedProbes.length > 1 ? "s" : ""} ${failedProbes.join(", ")} failed` : "its probes did not pass"}`;
    return { role: r, model: line(s.roles[r].model), vision: s.roles[r].vision ? line(s.roles[r].vision) : null, proven, provenAt: proven ? row.at ?? null : null, hermes: row?.hermes ?? null, why, cannot: cannot[r] ?? (proven ? "" : why) };
  });
  const age = pass ? (now - Date.parse(pass.at)) / 60000 : null;
  const reasons = [
    ...(pass ? [] : ["the dispatcher has not run a pass yet: is its timer on? «systemctl --user status office-dispatch.timer»"]),
    ...(age !== null && age > 10 ? [`the dispatcher's last pass was ${Math.round(age)} minutes ago: is its timer on? «systemctl --user status office-dispatch.timer»`] : []),
    ...roles.filter((r) => r.cannot).map((r) => `${r.role}: ${r.cannot}`),
  ];
  return { set: true, repos: s.repos.map((r) => r.repo), lineup: readJson(file)?.lineup ?? null, whose: s.sharedKey ? "everybody's (a shared key)" : s.planOwner ? `${s.planOwner}'s alone` : "everybody's: the settings name no «planOwner» (a personal plan may work its owner's orders only)", roles, lastPass: pass?.at ?? null, failed: pass?.failed ?? null,
    running: pass?.running ?? [], waiting: pass?.waiting ?? [], daily: Object.fromEntries(DAILY.map((r) => [r, s.roles[r]?.at ?? "off"])), notes: pass?.notes ?? [], cannotRun: reasons };
}

/** The same, in plain words. */
export function words(st) {
  if (!st.set) return `The office is not set up. ${st.why}`;
  const out = [`The office · ${st.repos.join(", ")}${st.lineup ? ` · models: ${lineups()[st.lineup]?.title ?? st.lineup}` : ""}`];
  out.push(st.lastPass ? `Last pass of the dispatcher: ${st.lastPass.slice(0, 16).replace("T", " ")} UTC${st.failed ? ` (${st.failed} issue${st.failed > 1 ? "s" : ""} stopped)` : ""}` : "The dispatcher has not run a pass yet.");
  out.push(`Whose orders run: ${st.whose}.`, "", "The roles:");
  for (const r of st.roles) out.push(`  ${r.role.padEnd(9)} ${r.model}${r.vision ? ` (pictures: ${r.vision})` : ""} — ${r.proven ? "proven" : r.why}`);
  out.push("", st.running.length ? "Running or waiting to start:" : "Nothing runs now.");
  for (const t of st.running) out.push(`  ${t.kind} of ${t.repo}${t.issue ? `#${t.issue}` : ""} (round ${t.round}): ${t.role}, ${t.status}`);
  out.push("", st.waiting.length ? "Waits for a person:" : "Nothing waits for a person.");
  for (const w of st.waiting) out.push(`  ${w.repo}#${w.issue} «${w.title}»: ${w.why}`);
  out.push("", `Daily: ${DAILY.map((r) => `the ${r} ${st.daily[r] === "off" ? "is off" : `at ${st.daily[r]}`}`).join(", ")} (roles.<role>.at in the settings, then «hermes office setup»).`);
  for (const n of st.notes) out.push(`  ${n}`);
  if (st.cannotRun.length) { out.push("", "The office cannot run all of it now:"); for (const c of st.cannotRun) out.push(`  ${c}`); }
  return out.join("\n");
}

// ── as a command ──
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [cmd, ...args] = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  const json = args.includes("--json");
  try {
    if (cmd === "lineups") {
      const l = lineups();
      console.log(json ? JSON.stringify(Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { title: v.title, about: v.about, needs: v.needs }]))) : Object.entries(l).map(([k, v]) => `${k}: ${v.title}\n  ${v.about}`).join("\n"));
    } else if (cmd === "init") {
      const file = opt("settings") ?? defaultSettings();
      if (existsSync(file)) { console.log(`kept: ${file} (the settings are never written over; change them by hand, then run «hermes office setup» again)`); process.exit(0); }
      const repo = opt("repo");
      if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(String(repo))) throw new Error("--repo is the product's GitHub repository, owner/name");
      const hermes = opt("hermes") ?? "hermes";
      const get = (k) => { const r = spawnSync(hermes, ["config", "get", k, "--json"], { encoding: "utf8" }); try { return JSON.parse(r.stdout); } catch { return null; } };
      const lineup = opt("lineup");
      const home = JSON.stringify(lineups()[lineup] ?? {}).includes("@home") ? { provider: get("model.provider"), model: get("model.default") } : {};
      let login = opt("login");
      if (!login) { const r = spawnSync("gh", ["api", "user", "--jq", ".login"], { encoding: "utf8" }); login = String(r.stdout ?? "").trim(); }
      if (!/^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(login)) throw new Error("the GitHub login the office writes as is not known: sign in with gh first, or give --login");
      // the checks: their command, and the files that define them, found on the test branch (guarded; the checker runs
      // the test branch's copies of them). None found: nothing is written
      const test = opt("test") ?? "test";
      const checks = opt("checks");
      if (!checks) throw new Error("--checks is the command that runs the product's checks (the checker runs it): it is needed");
      // every answer checked for a key's shape first, before anything is read, said or written
      settingsOf(settingsFrom({ lineup, repo, test, live: opt("live") ?? "main", checks, checksFiles: ["(to be found)"], login, home, office: dirname(file) }), file);
      const read = readerFor(repo, test, opt("files-from"));
      // the list the person confirmed or wrote (--checks-files-only), else the finder's and the person's additions; each
      // a file that is on the test branch
      const listed = (o) => String(opt(o) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      const checksFiles = opt("checks-files-only") !== undefined ? [...new Set(listed("checks-files-only"))].sort() : [...new Set([...checksFilesOf(checks, read), ...listed("checks-files")])].sort();
      const absent = checksFiles.filter((p) => !inside(p) || read(inside(p)) === null);
      if (absent.length) throw new Error(`these checks files are not files on ${repo}'s ${test} branch: ${absent.join(", ")} (a file each, never a folder)`);
      if (!checksFiles.length) throw new Error(`no file on ${repo}'s ${test} branch defines the checks command «${checks}» (its manifest, the scripts it names): name them with --checks-files a,b. Without them the checker would run a change's own checks`);
      const own = args.includes("--own-account");
      // whose orders run: the owner of the plan or the key, unless they say it is a key for everybody's
      const sharedKey = args.includes("--shared-key");
      const planOwner = sharedKey ? undefined : opt("plan-owner") ?? (own || login.endsWith("[bot]") ? undefined : login);
      if (sharedKey && opt("plan-owner")) throw new Error("--plan-owner and --shared-key say two things: one person's orders run on this office, or everybody's");
      if (!sharedKey && !planOwner) throw new Error("--plan-owner is the GitHub login of the person whose plan or key the office runs on: their orders alone run. Everybody's only with --shared-key (a key that bills by use, with a monthly limit)");
      // where the product's database changes live: the common places, and the person's own; none only when they say the
      // product has no database
      const noDatabase = args.includes("--no-database");
      if (noDatabase && opt("database-files")) throw new Error("--no-database and --database-files say two things: the product has a database or it has none");
      const databaseFiles = noDatabase ? [] : [...new Set([...DEFAULT_DATABASE, ...String(opt("database-files") ?? "").split(",").map((x) => x.trim()).filter(Boolean)])];
      const s = { ...settingsFrom({ lineup, repo, test, live: opt("live") ?? "main", checks, checksFiles, login, sharedLogin: !own, planOwner, sharedKey, home, office: dirname(file) }), ...(noDatabase ? { noDatabase: true } : {}) };
      s.repos[0].databaseFiles = databaseFiles;
      settingsOf(s, file);  // checked whole BEFORE anything is written: a key's value pasted into an answer is never on disk
      const { mkdirSync } = await import("node:fs");
      mkdirSync(dirname(file), { recursive: true });
      const text = `${JSON.stringify(s, null, 2)}\n`;
      writeNew(file, text);
      loadSettings(file);  // read back as the dispatcher reads it
      console.log(`the checks: «${checks}», defined by ${checksFiles.join(", ")}. These files are guarded (a change to them goes to a person), and the checker runs the ${test} branch's copies of them, never a change's own`);
      console.log(`what the finder does not see, you add with --checks-files: a workspace's own tools; pnpm exec, bunx, cross-env and python -m forms; scripts nested deeper than eight; what a script imports from the product's own source; a file a script reads by a path it builds while it runs`);
      console.log("these rules are defence in depth, not the wall: the wall is the checker's own eyes and your look on the test site, and the office merges into the test branch only");
      const testFiles = loadSettings(file).repos[0].testFiles;
      console.log(`existing tests and test support, by name and place: ${testFiles.join(", ")}. A build that changes or deletes one of them is not merged without your word («merge <its head>» after you read them); a new test is expected and passes`);
      console.log(noDatabase ? "the product has no database, as you said: no change is held back as a database change"
        : `database changes are looked for in: ${databaseFiles.join(", ")} (at any depth). A build that touches one is checked and never merged by the office: you prove the way into the test database and merge it. Add your product's own places with --database-files`);
      console.log(own ? `the office writes as ${login}, a GitHub account of its own: no person signs in to it`
        : [`the office writes as ${login}, the GitHub login this machine's gh holds. With one login for you and the office, your words and the office's cannot be told apart on GitHub. So:`,
          `  - the office merges no build without your word: «merge <its head>» on its pull request, from this login or one of the repository's people (it says the exact line each time);`,
          `  - what this does NOT protect: a sketch's pull request (it adds only the order's own folder, and passes the office's two checks) is still merged with no word; and a marker typed by hand under this login (a comment whose first line is <!-- office:… -->) is taken as the office's own: it can move an order, and on any collaborator's pull request that says «merge when green» it can stand for the office's own verdict, so that pull request is merged with no checker run.`,
          `  To give the office an identity of its own instead: a GitHub App of its own (officeApp in the settings), or a second GitHub account no person uses, signed in here with gh; then run setup again with --own-account`].join("\n"));
      console.log(sharedKey ? "everybody's orders run on it («sharedKey»): only on a key that bills by use, with its monthly limit set first; never on a personal plan"
        : `only ${planOwner}'s orders run on it («planOwner»): a personal plan may not work for others. Another person's order waits, and the office's page names it`);
      // what it made, for «undo»: the settings are taken off only while they are as it made them
      rmSync(join(dirname(file), ".office-made.json"), { force: true });
      writeNew(join(dirname(file), ".office-made.json"), `${JSON.stringify({ settings: sha(text) })}\n`);
      console.log(`made: ${file} (the line-up «${lineups()[lineup].title}»)`);
      for (const n of lineups()[lineup].needs) console.log(`  needs you: ${n}`);
      for (const u of lineups()[lineup].unproven ?? []) console.log(`  not proven yet: ${u}`);
    } else if (cmd === "find-checks") {
      // what the finder finds, for a person to confirm or edit before anything is written (`hermes office setup` asks)
      const repo = opt("repo");
      const checks = opt("checks");
      if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(String(repo)) || !checks) throw new Error("find-checks --repo <owner/name> --checks <the command> [--test test]");
      settingsOf(settingsFrom({ lineup: "hermes-sign-in", repo, checks, checksFiles: ["(to be found)"], login: "x", home: { provider: "x", model: "x" } }), "-");  // a key's shape: refused first
      const list = checksFilesOf(checks, readerFor(repo, opt("test") ?? "test", opt("files-from")));
      if (list.length) settingsOf(settingsFrom({ lineup: "hermes-sign-in", repo, checks, checksFiles: list, login: "x", home: { provider: "x", model: "x" } }), "-");  // the list too, before it is printed
      console.log(JSON.stringify(list));
    } else if (cmd === "forget") {
      // after setup.sh --undo: the office's own files beside the settings; the settings only as init made them
      const file = opt("settings") ?? defaultSettings();
      const dir = dirname(file);
      const dry = args.includes("--dry-run");
      const gone = (f, why = "") => { if (!existsSync(f)) return; console.log(`  ${dry ? "would remove" : "removed"}: ${f}${why}`); if (!dry) rmSync(f, { force: true }); };
      for (const f of ["model-check.json", "status.json", "cannot-run.json", "ground.json", "dispatch.lock", "dispatch.flock"]) gone(join(dir, f));
      const made = readJson(join(dir, ".office-made.json"));
      if (existsSync(file)) {
        if (made?.settings && made.settings === sha(readFileSync(file, "utf8"))) gone(file, " (as setup made it)");
        else console.log(`  kept: ${file} (${made ? "changed since setup made it" : "setup did not make it"}: yours to remove)`);
      }
      gone(join(dir, ".office-made.json"));
      for (const d of ["clones", "agents"]) if (existsSync(join(dir, d))) console.log(`  kept: ${join(dir, d)} (the dispatcher's clones and the agents' folders: work may be in them; remove by hand)`);
    } else if (cmd === "status") {
      const st = status(opt("settings") ?? defaultSettings());
      console.log(json ? JSON.stringify(st) : words(st));
    } else {
      console.error("usage: office.mjs lineups [--json] | init --repo <owner/name> --lineup <name> […] | status [--json]");
      process.exit(2);
    }
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(2);
  }
}
