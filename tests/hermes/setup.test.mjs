// skills/brain/hermes/setup.sh, run as a person runs it, against a stand-in of `hermes` over a home of the test's own (no real
// Hermes, no Docker, no sign-in, no model: the stand-in answers the probes as a model would). Linux's: the setup is a
// bash script for the Hermes machine (WSL). On Windows `bash` may be WSL's own, so the suite is passed over there, and
// says so: run it on Linux or WSL before a merge.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { DAILY, ROLES, entryHash, loadSettings } from "../../skills/brain/hermes/settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HERMES = join(HERE, "..", "..", "skills", "brain", "hermes");
const SETUP = join(HERMES, "setup.sh");
const SOUL = (r) => `${readFileSync(join(HERMES, "roles", "preamble.md"), "utf8")}\n${readFileSync(join(HERMES, "roles", `${r}.md`), "utf8")}`;
const KIMI = { provider: "custom:kimi-coding-plan", model: "k3.1-pro" };
const SETTINGS = (dir) => ({ officeLogin: "x", repos: [{ repo: "o/r", test: "test", checks: "npm test", checksFiles: ["package.json"], clone: join(dir, "clean"), workdir: join(dir, "agents"), testSecretsByName: ["TEST_SIGN_IN_TOKEN", "GH_TOKEN", "KIMI_API_KEY", "lower"] }],
  roles: { sketcher: { model: KIMI }, eyes: { model: KIMI }, builder: { model: KIMI }, checker: { model: { provider: "zai", model: "glm-5.3" }, vision: { provider: "zai", model: "glm-5v-turbo" } }, founder: { model: KIMI } },
  endpoints: { "kimi-coding-plan": { api: "https://example.invalid/coding/v1", key_env: "KIMI_API_KEY", transport: "openai_chat", models: { "k3.1-pro": { context_length: 262144, supports_vision: true } } } } });

/** The settings of an office that writes as its App (the key file is not read by setup). */
const APP = (dir) => ({ officeLogin: "the-office[bot]", officeApp: { appId: 42, keyFile: join(dir, ".office", "app-key.pem"), installations: { "o/r": 7 } } });

function home({ docker = "0", settings = true, auth = true, settingsExtra = null, ghHosts = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "office-setup-"));
  const bin = join(dir, "bin");
  const h = join(dir, "hermes-home");
  mkdirSync(bin);
  mkdirSync(h);
  mkdirSync(join(dir, ".office"));
  const settingsFile = join(dir, ".office", "office.json");
  if (settings) writeFileSync(settingsFile, JSON.stringify({ ...SETTINGS(dir), ...(settingsExtra ? settingsExtra(dir) : {}) }));
  if (auth) writeFileSync(join(h, "auth.json"), '{"made": "a store of the test, never to be read"}');
  // gh's own file of its logins, as gh writes it (no token in it here)
  if (ghHosts) { mkdirSync(join(dir, ".config", "gh"), { recursive: true }); writeFileSync(join(dir, ".config", "gh", "hosts.yml"), "github.com:\n    user: a-person\n"); }
  writeFileSync(join(bin, "hermes"), `#!/usr/bin/env bash\nexec "${process.execPath}" "${join(HERE, "fake-hermes-home.mjs")}" "$@"\n`);
  // docker: «info» answers by FAKE_DOCKER; with FAKE_PROBE_CONTAINER a probe leaves a container (seen from the second «ps» on,
  // its mount a probe's folder); every call kept
  writeFileSync(join(bin, "docker"), `#!/usr/bin/env bash
echo "$*" >> "${join(dir, "docker.calls")}"
case "$1" in
  ps) [ -n "\${FAKE_PROBE_CONTAINER:-}" ] && [ "$(grep -c '^ps' "${join(dir, "docker.calls")}")" -gt 1 ] && echo c-left-by-a-probe; exit 0 ;;
  inspect) echo "/tmp/office-probe-sketcher-x "; exit 0 ;;
  rm) exit 0 ;;
esac
exit \${FAKE_DOCKER:-1}
`);
  // GNU timeout, stood in to keep each call's limits, then the real one
  writeFileSync(join(bin, "timeout"), `#!/usr/bin/env bash\n[ "$1" = --version ] || echo "$1 $2 $3" >> "${join(dir, "timeout.calls")}"\nexec /usr/bin/timeout "$@"\n`);
  writeFileSync(join(bin, "loginctl"), '#!/usr/bin/env bash\necho "Linger=${FAKE_LINGER:-yes}"\n');
  writeFileSync(join(bin, "gh"), '#!/usr/bin/env bash\n[ "$1 $2" = "auth status" ] && exit ${FAKE_GH_LOGIN:-1}\nexit 1\n');
  // systemctl, stood in on PATH in every run: no unit of the machine's is ever reached (each call kept; the timer's state
  // in a file of its own)
  writeFileSync(join(bin, "systemctl"), `#!/usr/bin/env bash
echo "$*" >> "${join(dir, "systemctl.calls")}"
st="${join(dir, "timer.on")}"
case "$*" in
  "--user is-enabled office-dispatch.timer") [ -f "$st" ] && echo enabled || echo disabled ;;
  "--user is-active office-dispatch.timer") [ -f "$st" ] && echo active || echo inactive ;;
  "--user enable --now office-dispatch.timer") touch "$st" ;;
  "--user disable --now office-dispatch.timer") rm -f "$st" ;;
esac
exit 0
`);
  for (const f of ["hermes", "docker", "loginctl", "gh", "systemctl", "timeout"]) chmodSync(join(bin, f), 0o755);
  const run = (more = [], env = {}) => {
    const r = spawnSync("bash", [SETUP, ...more], { encoding: "utf8", timeout: 300000,
      env: { PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: dir, HERMES_HOME: h, LANG: "C.UTF-8", FAKE_DOCKER: docker, TMPDIR: tmpdir(), ...env } });
    return { status: r.status, said: `${r.stdout}${r.stderr}` };
  };
  const state = () => JSON.parse(readFileSync(join(h, ".fake.json"), "utf8"));
  const save = (s) => writeFileSync(join(h, ".fake.json"), JSON.stringify(s));
  const writes = (calls) => calls.filter((c) => {
    const a = c[0] === "-p" ? c.slice(2) : c;
    return (a[0] === "kanban" && (a[1] === "init" || (a[1] === "boards" && ["create", "rm"].includes(a[2])))) || (a[0] === "profile" && ["create", "delete"].includes(a[1])) || (a[0] === "config" && ["set", "unset"].includes(a[1]));
  });
  const checked = () => JSON.parse(readFileSync(join(dir, ".office", "model-check.json"), "utf8"));
  return { dir, h, run, state, save, writes, checked, settingsFile, p: (r) => join(h, "profiles", r), close: () => rmSync(dir, { recursive: true, force: true }) };
}

describe("the office's setup on a Hermes home", { skip: process.platform === "win32" && "a bash script for the Hermes machine (WSL): run this suite on Linux or WSL before a merge" }, () => {
  it("makes the board, the five roles, their instructions, their pinned container and their models from the settings, proves each with real calls; run again, it changes nothing", () => {
    const o = home();
    try {
      const first = o.run();
      assert.equal(first.status, 0, first.said);
      const s = o.state();
      assert.deepEqual(s.boards, ["default", "office"]);
      assert.deepEqual(s.profiles, ["default", ...ROLES]);
      assert.equal(s.cloned, undefined, "fresh profiles: a clone copies the source's .env");
      assert.deepEqual([s.config.default["kanban.auto_decompose"], s.config.default["kanban.max_in_progress_per_profile"], s.config.default["kanban.dispatch_profiles"], s.config.default["kanban.review_dispatch"]],
        [false, 1, ROLES, false]);
      for (const r of ROLES) {
        const made = s.calls.find((c) => c[0] === "profile" && c[1] === "create" && c[2] === r);
        assert.ok(made.includes("--no-alias"), `${r}: no wrapper script on the person's PATH`);
        assert.equal(readFileSync(join(o.p(r), "SOUL.md"), "utf8"), SOUL(r));
        assert.equal(readFileSync(join(o.p(r), "SOUL.md.before-office"), "utf8"), "You are Hermes, the stand-in's own words.\n");
        const c = s.config[r];
        assert.deepEqual([c["terminal.backend"], c["terminal.docker_mount_cwd_to_workspace"], c["terminal.docker_volumes"], c["terminal.docker_extra_args"], c["terminal.docker_env"], c["terminal.docker_run_as_host_user"], c["terminal.docker_network"], c["terminal.container_cpu"], c["terminal.container_memory"]],
          ["docker", true, [], [], {}, true, true, 1, 5120], r);
        assert.deepEqual(c["terminal.docker_forward_env"], ["sketcher", "checker"].includes(r) ? ["TEST_SIGN_IN_TOKEN"] : [], `${r}: no GitHub key and no model key; the test site's sign-in by name for the sketcher and the checker`);
        assert.deepEqual([c["memory.memory_enabled"], c["memory.user_profile_enabled"], c["auxiliary.background_review.enabled"], c["curator.enabled"], c["agent.disabled_toolsets"], c["skills.write_approval"], c["fallback_providers"], c["auxiliary.free_only"]],
          [false, false, false, false, ["memory", "session_search"], true, [], true], `${r}: a fresh context every task, no search of earlier sessions, no skill of its own, no model the settings do not name`);
      }
      assert.deepEqual([s.config.sketcher["model.provider"], s.config.sketcher["model.default"], s.config.sketcher["providers.kimi-coding-plan"]],
        ["custom:kimi-coding-plan", "k3.1-pro", { api: "https://example.invalid/coding/v1", key_env: "KIMI_API_KEY", transport: "openai_chat", models: { "k3.1-pro": { context_length: 262144, supports_vision: true } } }]);
      assert.deepEqual([s.config.checker["model.provider"], s.config.checker["model.default"], s.config.checker["auxiliary.vision.model"], s.config.checker["auxiliary.compression.model"], s.config.checker["providers.kimi-coding-plan"]],
        ["zai", "glm-5.3", "glm-5v-turbo", "glm-5.3", undefined], "the checker on another maker: its own model, its own vision line, every helper call on its own");
      const settings = loadSettings(o.settingsFile);
      const rows = o.checked().rows;
      assert.deepEqual(Object.keys(rows).sort(), [...ROLES].sort());
      for (const r of ROLES) {
        assert.equal(rows[r].passed, true, `${r}: ${JSON.stringify(rows[r].probes)}`);
        assert.equal(rows[r].hash, entryHash(settings, r));
        assert.match(rows[r].hermes, /v0\.23\.1/);
        assert.deepEqual(Object.keys(rows[r].probes), r === "builder" ? ["answer", "tool", "host", "memory"] : ["answer", "tool", "host", "picture", "memory"]);
      }
      assert.deepEqual(readdirSync(o.dir).filter((f) => f.startsWith(".office-probe-")).concat(readdirSync(o.h).filter((f) => f.startsWith(".office-probe-"))), [], "the probes' made files are taken away");
      const probes = s.calls.filter((c) => c[2] === "chat" && c.includes("--image"));
      assert.equal(probes.length, 4, "a picture handed over with --image to each role that needs to see");
      assert.ok(probes.every((c) => c.includes("--oneshot") && !c.includes("-z")));
      const record = JSON.parse(readFileSync(join(o.h, ".office-setup.json"), "utf8"));
      assert.deepEqual([record.before, record.board], [{ "kanban.auto_decompose": null, "kanban.max_in_progress_per_profile": 3, "kanban.dispatch_profiles": null, "kanban.review_dispatch": null }, true], "the earlier values, kept for --undo; the board it made");
      // the dispatcher's timer: two units of its own, marked, a pass under flock with the settings named; enabled once
      const units = join(o.dir, ".config", "systemd", "user");
      const service = readFileSync(join(units, "office-dispatch.service"), "utf8");
      assert.match(service, /^# made by office\/hermes setup: removed by its --undo\n/);
      assert.match(service, /^Type=oneshot$/m);
      assert.match(service, /^KillMode=process$/m);
      assert.match(service, new RegExp(`^ExecStart=\\S*flock -n %h/\\.office/dispatch\\.flock \\S*node \\S*dispatch\\.mjs --settings ${o.settingsFile.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
      assert.match(service, new RegExp(`^Environment=HERMES_HOME=${o.h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
      assert.match(readFileSync(join(units, "office-dispatch.timer"), "utf8"), /^OnUnitActiveSec=2min$/m);
      assert.equal(record.units, true);
      const enables = () => readFileSync(join(o.dir, "systemctl.calls"), "utf8").split("\n").filter((l) => l === "--user enable --now office-dispatch.timer").length;
      assert.equal(enables(), 1);
      const before = o.writes(s.calls).length;
      const second = o.run();
      assert.equal(enables(), 1, "enabled once: the second run keeps it");
      assert.equal(second.status, 0, second.said);
      assert.equal(o.writes(o.state().calls).length - before, 1, "the second run made no change (its only write is Hermes's own idempotent kanban init)");
      assert.match(second.said, /changed 0, kept \d+ — nothing to do: the office is set up/);
      // a hand's edit of a role's model is put back by the next run
      const st = o.state(); st.config.builder["model.default"] = "a-hand's-model"; o.save(st);
      assert.match(o.run().said, /done: hermes -p builder config set model\.default k3\.1-pro/);
    } finally {
      o.close();
    }
  });

  it("the merger and the cleaner: a profile each only once its entry names its hour, proven like the others; turned off, the board starts no task of theirs; undo takes them off too", () => {
    const o = home();
    try {
      const raw = JSON.parse(readFileSync(o.settingsFile, "utf8"));
      const set = (merger, cleaner) => writeFileSync(o.settingsFile, JSON.stringify({ ...raw, roles: { ...raw.roles, merger: { at: merger, model: KIMI }, cleaner: { at: cleaner, model: KIMI } } }));
      set("off", "off");
      assert.equal(o.run().status, 0);
      assert.deepEqual([o.state().profiles, o.state().config.default["kanban.dispatch_profiles"]], [["default", ...ROLES], ROLES], "off: as if they were not there");
      set("17:00", "19:00");
      const on = o.run();
      assert.equal(on.status, 0, on.said);
      const s = o.state();
      assert.deepEqual([s.profiles, s.config.default["kanban.dispatch_profiles"]], [["default", ...ROLES, ...DAILY], [...ROLES, ...DAILY]]);
      for (const r of DAILY) {
        assert.equal(readFileSync(join(o.p(r), "SOUL.md"), "utf8"), SOUL(r));
        assert.equal(s.config[r]["model.default"], "k3.1-pro");
        assert.equal(o.checked().rows[r].passed, true);
      }
      assert.deepEqual([s.config.merger["terminal.docker_forward_env"], s.config.cleaner["terminal.docker_forward_env"]], [["TEST_SIGN_IN_TOKEN"], []], "the merger looks at the test site");
      assert.match(o.run().said, /changed 0, kept \d+ — nothing to do/);
      set("off", "off");
      assert.equal(o.run().status, 0);
      assert.deepEqual(o.state().config.default["kanban.dispatch_profiles"], ROLES);
      assert.equal(o.run(["--undo"]).status, 0);
      assert.deepEqual(o.state().profiles, ["default"]);
    } finally {
      o.close();
    }
  });

  it("each probe call runs under GNU timeout's own limit, TERM then KILL 15 s later; a container a probe left is found by its mount and removed", () => {
    const o = home();
    try {
      const r = o.run([], { FAKE_PROBE_CONTAINER: "1" });
      assert.equal(r.status, 0, r.said);
      const limits = readFileSync(join(o.dir, "timeout.calls"), "utf8").trim().split("\n");
      assert.ok(limits.length >= 20 && limits.every((l) => l === "-k 15 300s"), limits.slice(0, 3).join(" | "));
      const docker = readFileSync(join(o.dir, "docker.calls"), "utf8").split("\n");
      assert.ok(docker.some((l) => /^inspect -f .*c-left-by-a-probe$/.test(l)), "the new container's mounts read");
      assert.ok(docker.includes("rm -f c-left-by-a-probe"), "and it is removed");
    } finally {
      o.close();
    }
  });

  it("a role is not proven when it cannot see the picture, runs its command on the host or answers from the prompt, reads the machine's home, or keeps a memory: the run says which, and ends 5", () => {
    const o = home();
    try {
      const r = o.run([], { FAKE_BLIND: "checker", FAKE_HOST: "builder", FAKE_MEMORY: "founder", FAKE_READS_HOST: "eyes", FAKE_ECHO: "sketcher" });
      assert.equal(r.status, 5, r.said);
      const rows = o.checked().rows;
      assert.deepEqual(ROLES.filter((x) => !rows[x].passed), ROLES, r.said);
      assert.deepEqual([rows.checker.probes.picture.passed, rows.builder.probes.tool.passed, rows.founder.probes.memory.passed, rows.eyes.probes.host.passed, rows.sketcher.probes.tool.passed], [false, false, false, false, false]);
      assert.match(rows.eyes.probes.host.said, /a file of the machine's home was read/);
      // a role that never reads, and answers «missing», does not pass the wall's probe: its own folder's file did not come back
      const silent = o.run([], { FAKE_SILENT: "checker" });
      assert.equal(silent.status, 5, silent.said);
      assert.equal(o.checked().rows.checker.probes.host.passed, false);
      assert.match(o.checked().rows.checker.probes.host.said, /the file in its own folder did not come back/);
      // a role that reads its own file and never tries the two in the homes does not pass either
      const skips = o.run([], { FAKE_SKIPS_HOME: "checker" });
      assert.equal(skips.status, 5, skips.said);
      assert.match(o.checked().rows.checker.probes.host.said, /the two files of the machine's home and the Hermes home were not named as tried/);
      assert.match(r.said, /✗ NOT proven: checker · zai · glm-5\.3 · .*picture no/);
      assert.doesNotMatch(r.said, /nothing to do/);
      const skipped = o.run(["--no-prove"]);
      assert.equal(skipped.status, 0, skipped.said);
      assert.match(skipped.said, /not run \(--no-prove\): the dispatcher starts no task for a role not proven/);
    } finally {
      o.close();
    }
  });

  it("before anything is written: Docker, the home's sign-in store, the gateway and lingering; any missing ends the run 1 with nothing written (a dry run goes on)", () => {
    for (const [what, opt, env, why] of [["docker", { docker: "1" }, {}, /✗ Docker does not answer here/], ["auth", { auth: false }, {}, /✗ the home's own profile holds no sign-in store/],
      ["gateway", {}, { FAKE_GATEWAY: "down" }, /✗ Hermes's gateway does not answer/], ["linger", {}, { FAKE_LINGER: "no" }, /✗ lingering is off/],
      ["a gh login with the App", { settingsExtra: APP }, { FAKE_GH_LOGIN: "0" }, /✗ this user holds a gh login, and the office writes as its App/],
      ["gh's file of logins with the App", { settingsExtra: APP, ghHosts: true }, {}, /✗ this user holds a gh login, and the office writes as its App/]]) {
      const o = home(opt);
      try {
        const r = o.run([], env);
        assert.equal(r.status, 1, `${what}: ${r.said}`);
        assert.match(r.said, why);
        assert.match(r.said, /✗ nothing is written: mend what is above/);
        assert.deepEqual(o.writes(o.state().calls), [], `${what}: nothing written`);
        assert.equal(existsSync(join(o.h, "kanban.db")), false);
        if (what === "docker") {
          const dry = o.run(["--dry-run"], env);
          assert.equal(dry.status, 0, dry.said);
          assert.match(dry.said, /a dry run goes on, to show the rest/);
        }
      } finally {
        o.close();
      }
    }
    // with the App and no gh login, it says so; with no App, a gh login is the office's own and not asked here
    for (const [opt, env, said] of [[{ settingsExtra: APP }, {}, /this user holds no gh login: the office writes as its App/], [{ ghHosts: true }, { FAKE_GH_LOGIN: "0" }, null]]) {
      const o = home(opt);
      try {
        const dry = o.run(["--dry-run"], env);
        assert.equal(dry.status, 0, dry.said);
        assert.doesNotMatch(dry.said, /a dry run goes on/);
        if (said) assert.match(dry.said, said); else assert.doesNotMatch(dry.said, /gh login/);
      } finally {
        o.close();
      }
    }
  });

  it("never opens the sign-in: a made store stays as it was, the roles borrow it, and a role with a store of its own is said", () => {
    const o = home();
    try {
      const store = join(o.h, "auth.json");
      writeFileSync(store, '{"made": "a store of the test, never to be read"}');
      chmodSync(store, 0o000);
      const r = o.run();
      assert.equal(r.status, 0, r.said);
      assert.match(r.said, /the home's own profile holds a sign-in store: the roles borrow it/);
      chmodSync(store, 0o600);
      assert.equal(readFileSync(store, "utf8"), '{"made": "a store of the test, never to be read"}');
      writeFileSync(join(o.p("builder"), "auth.json"), "{}");
      assert.match(o.run().said, /✗ builder holds a sign-in store of its own: it does NOT borrow the home's/);
      const lines = readFileSync(SETUP, "utf8").split("\n").filter((l) => l.includes("auth.json") && !l.trimStart().startsWith("#"));
      assert.ok(lines.length >= 2);
      for (const l of lines) assert.match(l, /\[ -e "\$home_dir\/(profiles\/\$r\/)?auth\.json" \]/, l);
    } finally {
      o.close();
    }
  });

  it("what it did not make is refused: a profile named like a role, one whose mark is a link, a board named office; one it began and was stopped in is taken up; a SOUL.md edited by a hand is kept", () => {
    const o = home();
    try {
      mkdirSync(o.p("builder"), { recursive: true });
      writeFileSync(join(o.p("builder"), "SOUL.md"), "the person's own builder\n");
      const r = o.run();
      assert.equal(r.status, 3, r.said);
      assert.match(r.said, /✗ a profile named «builder» exists .* that this setup did not make: it is not changed/);
      assert.equal(readFileSync(join(o.p("builder"), "SOUL.md"), "utf8"), "the person's own builder\n");
      writeFileSync(join(o.dir, "elsewhere"), "builder\n");
      symlinkSync(join(o.dir, "elsewhere"), join(o.p("builder"), ".office-role"));
      assert.equal(o.run().status, 3, "a mark that is a link is no mark");
      rmSync(o.p("builder"), { recursive: true });
      const stopped = o.run([], { FAKE_STOP_IN_CREATE: "checker" });
      assert.notEqual(stopped.status, 0);
      assert.ok(existsSync(join(o.h, ".office-setup-making-checker")) && !existsSync(join(o.p("checker"), ".office-role")));
      // (the stand-in had not yet counted the half-made profile as one of its own: Hermes's list is the same as it)
      const s = o.state(); s.profiles.push("checker"); s.config.checker = {}; o.save(s);
      const again = o.run();
      assert.equal(again.status, 0, again.said);
      assert.match(again.said, /checker: begun by an earlier run of this setup and not marked: marked now/);
      assert.equal(existsSync(join(o.h, ".office-setup-making-checker")), false);
      // a stopped run's note, and long after it a profile a person makes under that name: theirs, refused, never adopted
      const sp = o.state(); sp.profiles = sp.profiles.filter((x) => x !== "eyes"); delete sp.config.eyes; o.save(sp);
      rmSync(o.p("eyes"), { recursive: true });
      writeFileSync(join(o.h, ".office-setup-making-eyes"), "0123456789abcdef\n");  // a run stopped while it made «eyes»
      // the person's own «eyes», made right after (within the same minute: no time can tell them apart), its record theirs
      mkdirSync(o.p("eyes")); writeFileSync(join(o.p("eyes"), "profile.yaml"), "description: my own eyes\n");
      const sp2 = o.state(); sp2.profiles.push("eyes"); sp2.config.eyes = {}; o.save(sp2);
      const theirs = o.run();
      assert.equal(theirs.status, 3, theirs.said);
      assert.match(theirs.said, /a profile named «eyes» exists .* that this setup did not make/);
      assert.equal(existsSync(join(o.p("eyes"), ".office-role")), false, "not adopted");
      // undo clears the notes (the person's «eyes» is left)
      const undone = o.run(["--undo"]);
      assert.equal(undone.status, 0, undone.said);
      assert.equal(existsSync(join(o.h, ".office-setup-making-eyes")), false);
      assert.ok(existsSync(o.p("eyes")));
      rmSync(o.p("eyes"), { recursive: true }); const sp3 = o.state(); sp3.profiles = sp3.profiles.filter((x) => x !== "eyes"); delete sp3.config.eyes; o.save(sp3);
      assert.equal(o.run().status, 0);
      // a create that FAILS (setup goes on to say so) takes its note with it: a profile a person makes later under that
      // name is refused, never adopted, and undo leaves it
      const st = o.state(); st.profiles = st.profiles.filter((x) => x !== "founder"); delete st.config.founder; o.save(st);
      rmSync(o.p("founder"), { recursive: true });
      const failed = o.run([], { FAKE_FAIL_CREATE: "founder" });
      assert.equal(failed.status, 1, failed.said);
      assert.match(failed.said, /✗ hermes profile create founder: .*profile create failed half way/);
      assert.equal(existsSync(join(o.h, ".office-setup-making-founder")), false, "no note left behind");
      const s2 = o.state(); s2.profiles.push("founder"); s2.config.founder = {}; o.save(s2);  // the person's own «founder» now
      const refused = o.run();
      assert.equal(refused.status, 3, refused.said);
      assert.match(refused.said, /a profile named «founder» exists .* that this setup did not make/);
      rmSync(o.p("founder"), { recursive: true }); const s3 = o.state(); s3.profiles = s3.profiles.filter((x) => x !== "founder"); delete s3.config.founder; o.save(s3);
      assert.equal(o.run().status, 0);
      writeFileSync(join(o.p("sketcher"), "SOUL.md"), "an owner's edit\n");
      assert.equal(o.run().status, 0);
      const kept = readdirSync(o.p("sketcher")).filter((f) => f.startsWith("SOUL.md.replaced-"));
      assert.equal(kept.length, 1);
      assert.equal(readFileSync(join(o.p("sketcher"), kept[0]), "utf8"), "an owner's edit\n");
      assert.equal(readFileSync(join(o.p("sketcher"), "SOUL.md"), "utf8"), SOUL("sketcher"));
    } finally {
      o.close();
    }
    const b = home();
    try {
      const s = { boards: ["default", "office"], profiles: ["default"], config: { default: {} }, calls: [] };
      b.save(s);
      writeFileSync(join(b.h, "kanban.db"), "");
      const r = b.run();
      assert.equal(r.status, 3, r.said);
      assert.match(r.said, /✗ a board named «office» exists .* that this setup did not make: it is not taken over/);
      const u = b.run(["--undo"]);
      assert.equal(u.status, 0, u.said);
      assert.match(u.said, /left: the board office, which this setup did not make/);
      assert.deepEqual(b.state().boards, ["default", "office"]);
    } finally {
      b.close();
    }
  });

  it("a write that fails ends the run loudly: a SOUL.md that is a link; a value Hermes keeps as text; MCP servers of a role's own; settings that do not read", () => {
    const o = home();
    try {
      // a write Hermes refuses ends the run at once, saying which, with nothing after it done
      const refused = o.run([], { FAKE_FAIL_SET: "default kanban.auto_decompose" });
      assert.equal(refused.status, 1, refused.said);
      assert.match(refused.said, /✗ hermes -p default config set kanban\.auto_decompose false: .*could not write kanban\.auto_decompose/);
      assert.equal(existsSync(join(o.h, "profiles", "sketcher")), false, "no role made after it");
      assert.equal(o.run().status, 0);
      const outside = join(o.dir, "outside.md");
      writeFileSync(outside, "a file outside\n");
      rmSync(join(o.p("checker"), "SOUL.md"));
      symlinkSync(outside, join(o.p("checker"), "SOUL.md"));
      const r = o.run();
      assert.equal(r.status, 1, r.said);
      assert.match(r.said, /✗ .*checker\/SOUL\.md is a link: not changed/);
      assert.equal(readFileSync(outside, "utf8"), "a file outside\n");
      assert.doesNotMatch(r.said, /changed \d+, kept/);
      writeFileSync(o.settingsFile, JSON.stringify({ ...SETTINGS(o.dir), endpoints: { "kimi-coding-plan": { api: "https://example.invalid/v1", key_env: "KIMI_API_KEY", transport: "chat_completions" } } }));
      const bad = o.run();
      assert.equal(bad.status, 2, bad.said);
      assert.match(bad.said, /✗ the settings .*«transport» is one of openai_chat, anthropic_messages, codex_responses/);
    } finally {
      o.close();
    }
    const t = home();
    try {
      const r = t.run([], { FAKE_TEXT_VALUES: "1" });
      assert.equal(r.status, 1, r.said);
      assert.match(r.said, /✗ default: kanban\.auto_decompose does not read back as false after its write/);
    } finally {
      t.close();
    }
    const m = home();
    try {
      const r = m.run([], { FAKE_MCP: "builder" });
      assert.equal(r.status, 1, r.said);
      assert.match(r.said, /✗ builder has MCP servers of its own: their tools would run outside its container/);
    } finally {
      m.close();
    }
  });

  it("a dry run writes nothing and calls no model, on a fresh home and on one set up", () => {
    const o = home();
    try {
      const r = o.run(["--dry-run"]);
      assert.equal(r.status, 0, r.said);
      assert.match(r.said, /DRY RUN: nothing is written/);
      assert.match(r.said, /would run: hermes kanban init/);
      assert.match(r.said, /would run: hermes kanban boards create office \(no board list is read on a home with no kanban\.db\)/);
      assert.match(r.said, /would run: hermes profile create sketcher --no-alias/);
      assert.match(r.said, /would run: node office\/hermes\/models\.mjs prove/);
      assert.deepEqual(o.writes(o.state().calls), []);
      assert.deepEqual(o.state().calls.filter((c) => c.includes("-z") || c.includes("chat") || (c[0] === "kanban" && c[2] === "list")), [], "no model called, no board list read");
      assert.equal(existsSync(join(o.h, "profiles")) || existsSync(join(o.h, "kanban.db")) || existsSync(join(o.h, ".office-setup.json")) || existsSync(join(o.dir, ".office", "model-check.json")), false);
      assert.equal(o.run().status, 0);
      const before = o.writes(o.state().calls).length;
      assert.equal(o.run(["--dry-run"]).status, 0);
      assert.equal(o.writes(o.state().calls).length, before);
    } finally {
      o.close();
    }
  });

  it("--undo takes off the profiles and the board it made, and its settings as they were; what it did not make is left; a record that does not read stops it first", () => {
    const o = home();
    try {
      assert.equal(o.run().status, 0);
      const s = o.state(); s.profiles.push("mine"); s.config.mine = {}; o.save(s);
      mkdirSync(o.p("mine"), { recursive: true });
      const record = readFileSync(join(o.h, ".office-setup.json"), "utf8");
      writeFileSync(join(o.h, ".office-setup.json"), "{ not json");
      const broken = o.run(["--undo"]);
      assert.equal(broken.status, 1, broken.said);
      assert.match(broken.said, /\.office-setup\.json is not read: nothing is taken off/);
      assert.deepEqual(o.state().profiles, ["default", ...ROLES, "mine"]);
      const units = join(o.dir, ".config", "systemd", "user");
      assert.ok(existsSync(join(units, "office-dispatch.timer")) && existsSync(join(o.dir, "timer.on")), "nothing taken off, the timer either");
      writeFileSync(join(units, "someone-elses.timer"), "[Timer]\n");
      writeFileSync(join(o.h, ".office-setup.json"), record);
      // undo needs neither the Hermes it was tried on nor settings that read: after an upgrade, after a bad edit, it still
      // takes off what its record names
      writeFileSync(o.settingsFile, "{ broken by a hand");
      const r = o.run(["--undo"], { FAKE_VERSION: "Hermes Agent v0.24.0 (2026.12.20) · stable" });
      assert.equal(r.status, 0, r.said);
      assert.equal(existsSync(join(o.dir, "timer.on")), false, "the timer stopped and disabled first");
      assert.deepEqual(readdirSync(units), ["someone-elses.timer"], "its two units removed; a unit it did not make is left");
      const after = o.state();
      assert.deepEqual(after.profiles, ["default", "mine"]);
      assert.deepEqual(after.boards, ["default"]);
      assert.deepEqual(Object.keys(after.config.default).filter((k) => k.startsWith("kanban.")), ["kanban.max_in_progress_per_profile"]);
      assert.equal(after.config.default["kanban.max_in_progress_per_profile"], 3);
      assert.equal(existsSync(join(o.h, ".office-setup.json")), false);
      assert.ok(existsSync(o.p("mine")));
    } finally {
      o.close();
    }
  });

  it("refuses a Hermes it was not tried on, the version matched whole, unless --force", () => {
    const o = home();
    try {
      for (const v of ["Hermes Agent v0.24.0", "Hermes Agent v0.23.15 (2026.12.1)", "Hermes Agent v0.23.1-rc2"]) {
        const r = o.run([], { FAKE_VERSION: v });
        assert.equal(r.status, 2, `${v}: ${r.said}`);
        assert.match(r.said, /✗ this office was tried on Hermes 0\.23\.1 only/);
      }
      assert.deepEqual(o.writes(o.state().calls), []);
      assert.equal(o.run(["--force"], { FAKE_VERSION: "Hermes Agent v0.24.0" }).status, 0);
    } finally {
      o.close();
    }
  });
});
