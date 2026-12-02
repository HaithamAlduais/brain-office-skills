// The office's settings, ~/.office/office.json , read
// and checked in one place for the dispatcher and the setup. A role's model is one entry of the settings: when a new
// model comes, that entry changes and `setup.sh` runs again; nothing else of the office changes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";

/** The five roles, each a Hermes profile of its own (the fresh eyes too: its own context, its own model line). */
export const ROLES = ["sketcher", "eyes", "builder", "checker", "founder"];
/** Two more, each off until its entry names the hour of its daily run (roles.<role>.at, "17:00" in the settings' time
 *  zone): the merger lands what the checker passed, together; the cleaner cleans what landed. An entry that is off is
 *  in no `settings.roles`: no profile, no probe, no task, and the office runs as if it were not there. */
export const DAILY = ["merger", "cleaner"];
// per role: run time a task, retries a task (passed to Hermes as the failure it trips on: retries + 1), run minutes a
// day, and what its model must prove before the office trusts it
const DEFAULTS = {
  sketcher: { maxRuntime: "30m", maxRetries: 2, maxRunMinutesPerDay: 240, needs: ["tools", "pictures"] },
  eyes: { maxRuntime: "15m", maxRetries: 1, maxRunMinutesPerDay: 60, needs: ["tools", "pictures"] },
  builder: { maxRuntime: "2h", maxRetries: 2, maxRunMinutesPerDay: 480, needs: ["tools"] },
  checker: { maxRuntime: "1h", maxRetries: 2, maxRunMinutesPerDay: 240, needs: ["tools", "pictures"] },
  founder: { maxRuntime: "2h", maxRetries: 1, maxRunMinutesPerDay: 240, needs: ["tools", "pictures"] },
  merger: { maxRuntime: "2h", maxRetries: 1, maxRunMinutesPerDay: 360, needs: ["tools", "pictures"] },
  cleaner: { maxRuntime: "2h", maxRetries: 1, maxRunMinutesPerDay: 240, needs: ["tools"] },
};
/** A `providers:` entry's wire, as Hermes 0.23.1 names them (hermes_cli/providers.py). */
export const TRANSPORTS = ["openai_chat", "anthropic_messages", "codex_responses"];
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const BRANCH = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._\/-]{1,100}$/;
const PROVIDER = /^(custom:[a-z0-9][a-z0-9-]{0,40}|[a-z0-9][a-z0-9._-]{0,60})$/;
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,100}$/;
const NAME = /^[A-Z][A-Z0-9_]{1,63}$/;
export const DEFAULT_GUARD = [".github/", "AGENTS.md", "CLAUDE.md", "brain/AGENTS.md", "brain/decisions/"];
/** Where a product's database changes live (a folder ends in «/», «*.ext» is any file of that ending): a build that
 *  touches one is never merged by the office: a person proves the way into the test database first. */
export const DEFAULT_DATABASE = ["supabase/migrations/", "migrations/", "migration/", "Migrations/", "prisma/migrations/", "prisma/schema.prisma", "db/migrate/", "db/migrations/",
  "db/schema.rb", "db/structure.sql", "db/changelog/", "prisma/schema/", "alembic/versions/", "alembic.ini", "drizzle/", "drizzle.config.ts", "knexfile.js", "*.sql"];
/** The product's existing tests and test support: a build that CHANGES or DELETES one is not merged by the office
 *  without a person's word (a new test is expected, and passes). «*.x.*» is a name holding «.x.», «name.*» a name
 *  starting so, «dir/» a folder at any depth; plus the setup files the checks' configs name (found at setup). */
export const DEFAULT_TESTS = ["*.test.*", "*.spec.*", "__tests__/", "tests/", "test/", "spec/", "e2e/", "*_test.go", "test_*.py", "*_test.py", "conftest.py", "*_spec.rb",
  "vitest.config.*", "vite.config.*", "vitest.workspace.*", "jest.config.*", "playwright.config.*", "cypress.config.*", "eslint.config.*", ".eslintrc*", ".mocharc*",
  "pytest.ini", "tox.ini"];
/** Does a path fall under one of those entries? «dir/» is a folder at any depth; a name with «*» is matched against the
 *  file's own name (`*` any run of characters); any other is the path, or its last parts. */
export function matchesAny(file, entries) {
  const base = file.split("/").pop();
  const glob = (d) => new RegExp(`^${d.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return entries.some((d) => (d.endsWith("/") ? file.startsWith(d) || file.includes(`/${d}`)
    : d.includes("*") ? glob(d).test(base)
      : file === d || file.endsWith(`/${d}`)));
}

const fail = (why) => { throw new Error(why); };
function modelOf(v, at) {
  if (v === undefined || v === null) return null;
  if (typeof v !== "object" || !PROVIDER.test(String(v.provider ?? "")) || !MODEL.test(String(v.model ?? ""))) fail(`${at}: not {"provider", "model"}`);
  return { provider: v.provider, model: v.model };
}

export function loadSettings(file) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    // its place only: JSON's own message quotes the text there, which may be a key pasted without quotes
    const where = /line \d+ column \d+|position \d+/.exec(String(e.message))?.[0];
    throw new Error(`the office's settings ${file} are not read: ${e.code || `not valid JSON${where ? ` (at ${where})` : ""}`}`);
  }
  return settingsOf(raw, file);
}

/** The settings as the office reads them, from their JSON (before any file is written: `office.mjs init` checks first). */
export function settingsOf(raw, file) {
  // keys go by name only: a value anywhere in the settings that has a key's shape stops everything (where, never what)
  const keyShape = /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|\bsk-[A-Za-z0-9_-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|\beyJ[A-Za-z0-9_-]{8,}\.eyJ|-----BEGIN [A-Z ]*PRIVATE KEY|\bBearer\s+[A-Za-z0-9._~+\/=-]{8,}|\/\/[^\/\s:@]+:[^\/\s@]+@|^[A-Za-z0-9_-]{32,}$|^[A-Za-z0-9]{16,}\.[A-Za-z0-9_-]{16,}$/;
  const walk = (v, at) => {
    if (typeof v === "string") { if (keyShape.test(v)) fail(`the settings hold what looks like a key's value at ${at}: keys go by name only (key_env, testSecretsByName), and their values into the Hermes home`); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
  };
  walk(raw, "");
  if (!/^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(String(raw.officeLogin ?? ""))) fail("the settings name no «officeLogin» (the GitHub login the office writes as)");
  const timezone = raw.timezone ?? "UTC";
  try { new Intl.DateTimeFormat("en-CA", { timeZone: timezone }); } catch { fail(`«timezone» ${timezone} is not a time zone`); }
  const abs = (p) => typeof p === "string" && isAbsolute(p) && !p.split(/[\\/]/).includes("..");
  const within = (a, b) => { const rel = relative(a, b); return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel)); };
  // whose orders run: a personal plan's owner alone, or everybody who may order (the owner's decision, on a key that bills
  // by use). A file that says neither, as one made before this, runs them all, and the office's page says so
  if (raw.planOwner !== undefined && !/^[A-Za-z0-9-]{1,39}$/.test(String(raw.planOwner))) fail("«planOwner» is the one GitHub login whose orders run on this office's plan");
  if (raw.planOwner !== undefined && raw.sharedKey === true) fail("«planOwner» and «sharedKey» say two things: one person's orders run on this office, or everybody's");
  const repos = (Array.isArray(raw.repos) ? raw.repos : []).map((r, i) => {
    const at = r?.repo ?? `repos[${i}]`;
    if (!REPO.test(String(r?.repo))) fail(`${at}: «repo» is not owner/repo`);
    if (!BRANCH.test(String(r.test ?? ""))) fail(`${at}: «test» is not a branch's name`);
    const live = r.live ?? "main";
    if (!BRANCH.test(String(live)) || live === r.test) fail(`${at}: «live» (${live}${r.live === undefined ? ", by default" : ""}) must be a branch other than «test»: the office never merges into the live branch`);
    if (!abs(r.clone) || !abs(r.workdir) || within(r.clone, r.workdir) || within(r.workdir, r.clone)) fail(`${at}: «clone» and «workdir» must be two whole paths apart`);
    if (r.checks !== undefined && !(typeof r.checks === "string" && /^[^\n\r\u0000]{1,300}$/.test(r.checks))) fail(`${at}: «checks» is not one command`);
    if (r.testSite !== undefined && !/^https:\/\/[A-Za-z0-9.-]{1,200}(:\d{1,5})?(\/[A-Za-z0-9._~\/-]{0,200})?$/.test(String(r.testSite))) fail(`${at}: «testSite» is not an https address`);
    const paths = (v) => (Array.isArray(v) ? v.filter((g) => typeof g === "string" && g && !g.split("/").includes("..") && !g.startsWith("/")) : []);
    // the files that define the checks: guarded (a change to them goes to a person), and the checker runs the test
    // branch's copies of them
    // files only: a folder (".", "./", "src/") would guard everything and its base copy would fail
    if (Array.isArray(r.checksFiles)) for (const x of r.checksFiles) if (typeof x !== "string" || !x.trim() || /^\.?\/?$/.test(x.trim()) || x.endsWith("/")) fail(`${at}: «checksFiles» names files only, not «${String(x).slice(0, 40)}»`);
    const checksFiles = paths(r.checksFiles);
    // a checks command with no checks files would let the checker run the change's own definition of the checks
    if (r.checks === undefined) fail(`${at}: «checks» is needed: the command that runs the product's checks (the checker runs it), and «checksFiles», the files that define it`);
    if (!checksFiles.length) fail(`${at}: «checks» is set and «checksFiles» is empty: the checker would run the change's own checks. Name the files that define them (hermes office setup finds them)`);
    const databaseFiles = Array.isArray(r.databaseFiles) ? r.databaseFiles.filter((g) => typeof g === "string" && g && !g.split("/").includes("..")) : DEFAULT_DATABASE;
    // no place for database changes only when the person said in words that the product has no database
    if (!databaseFiles.length && raw.noDatabase !== true) fail(`${at}: «databaseFiles» is empty: name where the product's database changes live, or say it has none («noDatabase»: true)`);
    const testFiles = Array.isArray(r.testFiles) ? r.testFiles.filter((g) => typeof g === "string" && g && !g.split("/").includes("..")) : [...DEFAULT_TESTS, ...checksFiles.filter((f) => !/(^|\/)(package(-lock)?\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|\.npmrc|Makefile|turbo\.json)$/.test(f))];
    // an empty or wholly invalid list is refused, unless the person said in words the product has no tests
    if (!testFiles.length && raw.noTests !== true) fail(`${at}: «testFiles» is empty: name where the product's tests live, or say it has none («noTests»: true)`);
    return { repo: r.repo, test: r.test, live, testSite: r.testSite, checks: r.checks, clone: r.clone, workdir: r.workdir, checksFiles, databaseFiles, testFiles,
      guard: [...new Set([...(Array.isArray(r.guard) ? paths(r.guard) : DEFAULT_GUARD), ...checksFiles])],
      testSecretsByName: (Array.isArray(r.testSecretsByName) ? r.testSecretsByName : []).filter((x) => NAME.test(x)) };
  });
  if (!repos.length) fail("the settings name no repository («repos»)");
  // each repository its own clone and its own work folder: one repository's agent never works in another's
  for (let i = 0; i < repos.length; i++) {
    for (let j = i + 1; j < repos.length; j++) {
      if (repos[i].repo === repos[j].repo) fail(`${repos[i].repo} is named twice in «repos»`);
      for (const a of [repos[i].clone, repos[i].workdir]) for (const b of [repos[j].clone, repos[j].workdir]) {
        if (within(a, b) || within(b, a)) fail(`${repos[i].repo} and ${repos[j].repo}: each repository needs its own «clone» and «workdir», apart from every other's`);
      }
    }
  }
  const endpoints = {};
  for (const [name, e] of Object.entries(raw.endpoints ?? {})) {
    const at = `endpoints.${name}`;
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(name)) fail(`${at}: not a name of lower letters, digits and «-»`);
    if (!/^https:\/\/[A-Za-z0-9.-]{1,200}(:\d{1,5})?(\/[A-Za-z0-9._~\/-]{0,200})?$/.test(String(e?.api ?? ""))) fail(`${at}: «api» is not an https address`);
    if (!NAME.test(String(e.key_env ?? ""))) fail(`${at}: «key_env» is not the NAME of a variable (never its value)`);
    const transport = e.transport ?? "openai_chat";
    if (!TRANSPORTS.includes(transport)) fail(`${at}: «transport» is one of ${TRANSPORTS.join(", ")}`);
    const models = {};
    for (const [m, v] of Object.entries(e.models ?? {})) {
      if (!MODEL.test(m)) fail(`${at}.models: «${m}» is not a model's id`);
      models[m] = { ...(Number.isInteger(v?.context_length) ? { context_length: v.context_length } : {}), ...(typeof v?.supports_vision === "boolean" ? { supports_vision: v.supports_vision } : {}) };
    }
    endpoints[name] = { api: e.api, key_env: e.key_env, transport, models };
  }
  const plans = {};
  for (const [provider, p] of Object.entries(raw.plans ?? {})) {
    if (!PROVIDER.test(provider)) fail(`plans.${provider}: not a provider's name`);
    const windowErrors = (Array.isArray(p?.windowErrors) ? p.windowErrors : []).filter((x) => typeof x === "string" && x.length >= 3 && x.length <= 60);
    plans[provider] = { windowErrors, resetFrom: p?.resetFrom === "hermes usage" ? "hermes usage" : null };
  }
  const roles = {};
  for (const name of [...ROLES, ...DAILY]) {
    const d = DEFAULTS[name];
    const g = raw.roles?.[name] ?? {};
    const daily = DAILY.includes(name);
    if (daily && [undefined, null, "off"].includes(g.at)) continue;
    if (daily && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(g.at))) fail(`roles.${name}.at is the hour of its daily run, as "17:00", or "off"`);
    const model = modelOf(g.model, `roles.${name}.model`);
    if (!model) fail(`roles.${name}.model is required: {"provider", "model"} (a role runs only on a model the settings name, and that setup proved)`);
    const vision = modelOf(g.vision, `roles.${name}.vision`);
    for (const m of [model, vision]) if (m?.provider.startsWith("custom:") && !endpoints[m.provider.slice(7)]) fail(`roles.${name}: ${m.provider} has no entry in «endpoints»`);
    const needs = Array.isArray(g.needs) ? [...new Set(g.needs.filter((x) => ["tools", "pictures"].includes(x)))] : d.needs;
    // OpenRouter's routing for the role (Hermes's provider_routing): only these upstreams, and none that keeps or trains
    let routing = null;
    if (g.routing !== undefined) {
      const only = Array.isArray(g.routing?.only) ? g.routing.only : [];
      if (!only.every((x) => typeof x === "string" && /^[a-z0-9][a-z0-9._\/-]{0,60}$/.test(x)) || !["allow", "deny", undefined].includes(g.routing?.data_collection)) fail(`roles.${name}.routing: {"only": [upstreams], "data_collection": "deny"}`);
      routing = { only, data_collection: g.routing.data_collection ?? "deny" };
    }
    roles[name] = {
      model, vision, needs, routing, ...(daily ? { at: g.at } : {}),
      maxRuntime: /^\d{1,5}[smhd]?$/.test(String(g.maxRuntime ?? "")) ? String(g.maxRuntime) : d.maxRuntime,
      maxRetries: Number.isInteger(g.maxRetries) && g.maxRetries >= 0 && g.maxRetries <= 5 ? g.maxRetries : d.maxRetries,
      maxRunMinutesPerDay: Number.isInteger(g.maxRunMinutesPerDay) && g.maxRunMinutesPerDay >= 1 ? g.maxRunMinutesPerDay : d.maxRunMinutesPerDay,
    };
  }
  // the office's GitHub App: its id, its key file (outside every folder an agent works in), and
  // the installation of each repository. Absent: the office writes as the machine's own `gh` login, officeLogin.
  let officeApp = null;
  if (raw.officeApp !== undefined) {
    const a = raw.officeApp;
    if (!Number.isInteger(a?.appId) || a.appId <= 0) fail("officeApp.appId is not the App's id (a number)");
    const keyFile = typeof a.keyFile === "string" && a.keyFile.startsWith("~/") ? join(homedir(), a.keyFile.slice(2)) : a.keyFile;
    if (!abs(keyFile)) fail("officeApp.keyFile is not a whole path (or ~/…)");
    for (const r of repos) if (within(r.workdir, keyFile) || within(r.clone, keyFile)) fail(`officeApp.keyFile is inside ${r.repo}'s «workdir» or «clone»: the key stays outside every folder an agent works in`);
    if (!String(raw.officeLogin).endsWith("[bot]")) fail("with officeApp, «officeLogin» is the App's own login, <app-name>[bot]");
    const installations = {};
    for (const r of repos) {
      const id = a.installations?.[r.repo];
      if (!Number.isInteger(id) || id <= 0) fail(`officeApp.installations names no installation for ${r.repo}`);
      installations[r.repo] = id;
    }
    officeApp = { appId: a.appId, keyFile, installations };
  }
  // one GitHub login for the office and a person (no App, no second account of the office's own): the office's words and
  // the person's cannot be told apart on GitHub, so the office merges no build without the person's word on it
  const sharedLogin = officeApp ? false : raw.sharedLogin !== false;
  return { file, dir: dirname(file), modelCheck: join(dirname(file), "model-check.json"), officeLogin: raw.officeLogin, officeApp, sharedLogin, timezone,
    planOwner: raw.planOwner ?? null, sharedKey: raw.sharedKey === true,
    sketchLimit: Number.isInteger(raw.sketchLimit) && raw.sketchLimit >= 0 ? raw.sketchLimit : 7,
    sentBackStop: typeof raw.sentBackStop === "number" && raw.sentBackStop > 0 && raw.sentBackStop <= 1 ? raw.sentBackStop : 0.3,
    repos, endpoints, plans, roles };
}

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object"
  ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v ?? null));
/** What a role's model is, whole: its model and vision lines, what it must prove, the endpoint entries they use and
 *  the plan entry of its provider. A probe's row holds its hash; any change to it means «not proven» until setup runs. */
export function roleEntry(settings, role) {
  const g = settings.roles[role];
  const used = [g.model, g.vision].filter(Boolean).map((m) => m.provider).filter((p) => p.startsWith("custom:")).map((p) => p.slice(7));
  return { role, model: g.model, vision: g.vision, needs: g.needs, ...(g.routing ? { routing: g.routing } : {}), endpoints: Object.fromEntries([...new Set(used)].sort().map((n) => [n, settings.endpoints[n]])),
    plan: g.model ? settings.plans[g.model.provider] ?? null : null };
}
export function entryHash(settings, role) {
  return createHash("sha256").update(canonical(roleEntry(settings, role))).digest("hex");
}
/** The settings each role's profile is given from its entry (setup.sh writes them with `hermes -p <role> config set`). */
export const AUXILIARY = ["vision", "compression", "approval", "mcp", "review", "background_review", "curator", "memory_query_rewrite", "title_generation", "triage_specifier", "kanban_decomposer", "profile_describer", "goal_judge"];
export function profileKeys(settings, role) {
  const g = settings.roles[role];
  const out = [];
  if (g.model) out.push(["model.provider", g.model.provider], ["model.default", g.model.model]);
  for (const [name, e] of Object.entries(roleEntry(settings, role).endpoints)) out.push([`providers.${name}`, e]);
  for (const a of AUXILIARY) {
    const m = a === "vision" ? g.vision ?? g.model : g.model;
    if (m) out.push([`auxiliary.${a}.provider`, m.provider], [`auxiliary.${a}.model`, m.model]);
  }
  if (g.routing) out.push(["provider_routing.only", g.routing.only], ["provider_routing.data_collection", g.routing.data_collection]);
  // a fresh context every task, no skill of its own making, no model the settings do not name
  out.push(["memory.memory_enabled", false], ["memory.user_profile_enabled", false], ["auxiliary.background_review.enabled", false], ["curator.enabled", false],
    ["agent.disabled_toolsets", ["memory", "session_search"]],
    ["skills.write_approval", true], ["fallback_providers", []], ["auxiliary.free_only", true]);
  return out;
}
