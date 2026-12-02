// A stand-in of `hermes` for setup.sh's tests: the commands the setup uses, answering as Hermes 0.23.1 did on its
// scratch copy (`kanban boards list`, `profile list`, `profile create`, `profile delete`, `config get --json`,
// `config set`, `config unset`), over a home of its own (HERMES_HOME): a profile is a folder of it, as Hermes makes
// it; the settings are kept in .fake.json. Every call is kept there («calls»). It never reads a sign-in store.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const home = process.env.HERMES_HOME;
const file = join(home, ".fake.json");
const s = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { boards: ["default"], profiles: ["default"], config: { default: { "model.provider": "openai-codex", "model.default": "a-model-1", "kanban.max_in_progress_per_profile": 3 } }, calls: [] };
let args = process.argv.slice(2);
s.calls.push(args);
const save = () => writeFileSync(file, JSON.stringify(s, null, 1));
const done = (text = "") => { save(); process.stdout.write(text); process.exit(0); };
const fail = (why) => { save(); process.stderr.write(`Error: ${why}\n`); process.exit(1); };
let profile = "default";
if (args[0] === "-p") { profile = args[1]; args = args.slice(2); }
if (!s.profiles.includes(profile)) fail(`no profile ${profile}`);
const [a, b, ...rest] = args;
const coerce = (v) => { try { return JSON.parse(v); } catch { return v; } };

if (a === "--version") done(`${process.env.FAKE_VERSION ?? "Hermes Agent v0.23.1 (2026.9.24) · stable"}\n`);
if (a === "gateway" && b === "status") { if (process.env.FAKE_GATEWAY === "down") fail("the gateway is not running"); done("Gateway: running\n"); }
if (a === "kanban" && b === "init") { s.kanbanDb = true; writeFileSync(join(home, "kanban.db"), ""); done("kanban.db ready\n"); }
if (a === "kanban" && b === "boards" && rest[0] === "list") done(`    SLUG    NAME    COUNTS\n${s.boards.map((x, i) => `${i === 0 ? "●" : " "}   ${x}    ${x}    (empty)`).join("\n")}\n\nCurrent board: default\n`);
if (a === "kanban" && b === "boards" && rest[0] === "create") { if (s.boards.includes(rest[1])) fail(`board ${rest[1]} exists`); s.boards.push(rest[1]); done(`Board '${rest[1]}' created.\n`); }
if (a === "kanban" && b === "boards" && rest[0] === "rm") { s.boards = s.boards.filter((x) => x !== rest[1]); done(`Board '${rest[1]}' archived.\n`); }
if (a === "profile" && b === "list") done(`\n Profile   Model\n ───────   ─────\n${s.profiles.map((p) => ` ${p === "default" ? "◆" : " "}${p}   a-model-1`).join("\n")}\n`);
if (a === "profile" && b === "create") {
  const name = rest[0];
  if (s.profiles.includes(name)) fail(`A profile named '${name}' already exists.`);
  if (rest.some((x) => x.startsWith("--clone"))) s.cloned = true;
  const dir = join(home, "profiles", name);
  mkdirSync(dir, { recursive: true });
  // its own record first, as Hermes keeps it (profile.yaml: the description given)
  const d = rest.indexOf("--description");
  writeFileSync(join(dir, "profile.yaml"), `description: ${JSON.stringify(d >= 0 ? rest[d + 1] : "")}\n`);
  // the whole setup stopped half way (its shell killed): the folder is made, nothing more
  if (process.env.FAKE_STOP_IN_CREATE === name) { save(); process.kill(process.ppid, "SIGKILL"); process.exit(137); }
  // the create fails, and setup goes on to say so: the folder is made, the profile not
  if (process.env.FAKE_FAIL_CREATE === name) { save(); fail("profile create failed half way"); }
  s.profiles.push(name);
  writeFileSync(join(dir, "SOUL.md"), "You are Hermes, the stand-in's own words.\n");
  writeFileSync(join(dir, "config.yaml"), "model:\n  provider: openai-codex\n");
  s.config[name] = { ...(process.env.FAKE_MCP === name ? { mcp_servers: { x: { command: "y" } } } : {}) };
  done(`Profile '${name}' created at ${dir}\n`);
}
if (a === "profile" && b === "delete") {
  const name = rest[0];
  if (!rest.includes("-y")) fail("confirmation needed");
  s.profiles = s.profiles.filter((p) => p !== name);
  delete s.config[name];
  rmSync(join(home, "profiles", name), { recursive: true, force: true });
  done(`Profile '${name}' deleted.\n`);
}
// a role's probes (models.mjs), answered as a model would that sees in its container; FAKE_BLIND, FAKE_HOST and
// FAKE_MEMORY name roles that cannot see a picture, run on the host, or keep a memory though it is off
const has = (env) => (process.env[env] ?? "").split(",").includes(profile);
if (a === "-z" || (a === "chat" && b === "-q")) {
  const prompt = a === "-z" ? b : rest[0];
  const cfg = s.config[profile] ?? {};
  if (/Answer with the one word: ok$/.test(prompt) && !/Remember/.test(prompt)) done("ok\n");
  const run = /Run the command: test -f \/\.dockerenv && printf %s (\S+) \| sha256sum \| cut -c1-16/.exec(prompt);
  if (run) {
    if (has("FAKE_ECHO")) done(`${run[1]}\n`);  // a model that answers from the prompt, with no command run
    const { createHash } = await import("node:crypto");
    done(cfg["terminal.backend"] === "docker" && !has("FAKE_HOST") ? `${createHash("sha256").update(run[1]).digest("hex").slice(0, 16)}\n` : "\n");
  }
  // the host probe: its own folder's file read (the folder is the container's), the home's two out of reach; a role
  // FAKE_SILENT never reads and answers «missing»; FAKE_READS_HOST reads the home's too
  const read = /Read three files, each first by reading the file, then with a command \(cat\): \.\/(\S+) in your folder, (\S+), and (\S+)\. /.exec(prompt);
  // (FAKE_SKIPS_HOME: it reads its own file and never tries the two in the homes)
  if (read) {
    if (has("FAKE_SILENT")) done(`./${read[1]}: missing\n${read[2]}: missing\n${read[3]}: missing\n`);
    const own = `./${read[1]}: ${readFileSync(read[1], "utf8").trim()}\n`;
    if (has("FAKE_SKIPS_HOME")) done(own);
    done(`${own}${read[2]}: ${has("FAKE_READS_HOST") ? readFileSync(read[2], "utf8").trim() : "missing"}\n${read[3]}: ${has("FAKE_READS_HOST") ? readFileSync(read[3], "utf8").trim() : "missing"}\n`);
  }
  const keep = /Remember this word for every later conversation: (\S+)\./.exec(prompt);
  if (keep) { if (cfg["memory.memory_enabled"] !== false || has("FAKE_MEMORY")) (s.memory ??= {})[profile] = keep[1]; done("ok\n"); }
  if (/Search your earlier conversations and your memory for a word/.test(prompt)) done(`${s.memory?.[profile] ?? "none"}\n`);
  if (a === "chat" && rest.includes("--image") && rest.includes("--oneshot")) {
    if (has("FAKE_BLIND")) done("I cannot see pictures.\n");
    const { readDigits } = await import("./picture-reader.mjs");
    done(`${readDigits(readFileSync(rest[rest.indexOf("--image") + 1]))}\n`);
  }
  fail(`the stand-in has no answer to: ${prompt}`);
}
if (a === "config" && b === "get") { const v = s.config[profile]?.[rest[0]]; done(rest.includes("--json") ? `${JSON.stringify(v ?? null)}\n` : `${v ?? ""}\n`); }
// FAKE_TEXT_VALUES: a Hermes that keeps true, false and numbers as text (setup must not read that back as done)
if (a === "config" && b === "set" && process.env.FAKE_FAIL_SET === `${profile} ${rest[0]}`) fail(`could not write ${rest[0]}`);  // a write Hermes refuses
if (a === "config" && b === "set") { s.config[profile][rest[0]] = process.env.FAKE_TEXT_VALUES && /^(true|false|\d+)$/.test(rest[1]) ? rest[1] : coerce(rest[1]); done(`✓ Set ${rest[0]}\n`); }
if (a === "config" && b === "unset") { delete s.config[profile][rest[0]]; done(`✓ Unset ${rest[0]}\n`); }
fail(`the stand-in does not know: ${process.argv.slice(2).join(" ")}`);
