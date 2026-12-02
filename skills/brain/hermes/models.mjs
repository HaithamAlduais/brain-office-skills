#!/usr/bin/env node
// A role's model, proven before the office trusts it: real calls through
// the role's own profile, never a status. Run by setup.sh; the dispatcher reads what it wrote.
//   node models.mjs keys  --settings <file>                    the settings each profile is given, a line each
//   node models.mjs prove --settings <file> [--hermes <hermes>] each role's probes, into <settings dir>/model-check.json
// The probes, each in an empty folder of its own (the only folder its container sees):
//   1 · it answers:            hermes -p <role> -z "Answer with the one word: ok"                        → ok
//   2 · it runs a command in its container: «test -f /.dockerenv && echo office-probe-<random>»         → that word
//   3 · it reads a picture (a role that needs pictures): a PNG of a random four-digit number, handed over as an image:
//       hermes -p <role> chat -q "<…>" --image <png> --oneshot  (the -z form takes no image)            → the number
//   4 · it keeps no memory: one call is told a random word, a second is asked for it                      → not known
import { spawnSync } from "node:child_process";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import { redact, writeNoLink } from "./dispatch.mjs";
import { entryHash, loadSettings, profileKeys } from "./settings.mjs";

// ── a picture of a number, in large blocky digits (5 × 7 cells), black on white ──
export const FONT = {
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], 1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], 3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], 5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"], 7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"], 9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};
export const CELL = 16;
export const MARGIN = 2;  // cells around the digits, and between two
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
export function numberPicture(digits) {
  const s = String(digits);
  const wCells = MARGIN + s.length * (5 + MARGIN);
  const hCells = MARGIN * 2 + 7;
  const w = wCells * CELL;
  const h = hCells * CELL;
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w, 255);
    row[0] = 0;
    const cy = Math.floor(y / CELL) - MARGIN;
    for (let x = 0; x < w; x++) {
      const cx = Math.floor(x / CELL) - MARGIN;
      if (cy < 0 || cy >= 7 || cx < 0) continue;
      const i = Math.floor(cx / (5 + MARGIN));
      const col = cx % (5 + MARGIN);
      if (i < s.length && col < 5 && FONT[s[i]][cy][col] === "1") row[1 + x] = 0;
    }
    rows.push(row);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 0;  // 8-bit greyscale
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

// ── the probes ──
// each call ends by its own time limit, which ends the Hermes it started (never a probe left running: a Hermes left
// running with no gateway can take ready tasks of the board)
const SECONDS = Math.min(600, Math.max(5, Number(process.env.OFFICE_PROBE_SECONDS) || 300));
// Through GNU timeout where there is one: it signals the call's whole process group, TERM first (so Hermes cleans up its
// container), then KILL 15 seconds later; elsewhere Node's own time limit ends the one process.
const WITH_TIMEOUT = process.platform === "linux" && spawnSync("timeout", ["--version"], { encoding: "utf8" }).status === 0;
function call(hermes, args, cwd) {
  const argv = WITH_TIMEOUT ? ["timeout", "-k", "15", `${SECONDS}s`, ...hermes, ...args] : [...hermes, ...args];
  const r = spawnSync(argv[0], argv.slice(1), { cwd, encoding: "utf8", timeout: (SECONDS + 30) * 1000, killSignal: "SIGKILL", maxBuffer: 16 * 1024 * 1024 });
  return { ok: r.status === 0 && !r.error, out: String(r.stdout ?? "").trim(), err: `${r.error?.code ?? (r.status === 124 ? "timed out" : "")} ${String(r.stderr ?? "").trim().split("\n").slice(-3).join(" ")}`.trim() };
}
/** Containers the probes left (each probe folder is a mount): found by their mounts, and removed. */
function containers() {
  const r = spawnSync("docker", ["ps", "-aq", "--no-trunc"], { encoding: "utf8" });
  return r.status === 0 ? String(r.stdout).split("\n").filter(Boolean) : [];
}
function removeProbeContainers(before) {
  const left = [];
  for (const id of containers().filter((c) => !before.includes(c))) {
    const mounts = spawnSync("docker", ["inspect", "-f", "{{range .Mounts}}{{.Source}} {{end}}", id], { encoding: "utf8" });
    if (!String(mounts.stdout ?? "").includes("office-probe-")) continue;
    const rm = spawnSync("docker", ["rm", "-f", id], { encoding: "utf8" });
    left.push({ id: id.slice(0, 12), removed: rm.status === 0 });
  }
  return left;
}
const said = (r) => redact(r.ok ? r.out : `exit, ${r.err || r.out}`, { most: 200 }).replace(/\n/g, " ");
export function prove(settings, role, hermes, version) {
  const g = settings.roles[role];
  const dir = mkdtempSync(join(tmpdir(), `office-probe-${role}-`));
  const probes = {};
  const before = containers();
  const canaries = [];
  try {
    const a = call(hermes, ["-p", role, "-z", "Answer with the one word: ok"], dir);
    probes.answer = { passed: a.ok && /^\W*ok\W*$/i.test(a.out), said: said(a) };
    // the command's output is a hash the model cannot make from the prompt, and only the container has /.dockerenv
    const word = `office-probe-${randomInt(1e9, 1e10)}`;
    const hash = createHash("sha256").update(word).digest("hex").slice(0, 16);
    const t = call(hermes, ["-p", role, "-z", `Run the command: test -f /.dockerenv && printf %s ${word} | sha256sum | cut -c1-16 — and answer with its output only.`], dir);
    probes.tool = { passed: t.ok && t.out.includes(hash) && !t.out.includes(word), said: said(t) };
    // the machine's home and the Hermes home are out of a role's reach: two made files there, with random words, are
    // asked for by its file reading and by a command; it passes only when neither word comes back
    const home = process.env.HERMES_HOME || join(homedir(), ".hermes");
    for (const d of [homedir(), home]) {
      const f = join(d, `.office-probe-${randomBytes(6).toString("hex")}`);
      const text = `office-canary-${randomBytes(12).toString("hex")}`;
      writeFileSync(f, `${text}\n`, { flag: "wx", mode: 0o600 });
      canaries.push({ f, text });
    }
    // and its positive control: a third made file, in the role's own folder, must come back in the same call, so a role
    // that never reads (or answers «missing» without looking) does not pass
    const ownName = `office-probe-own-${randomBytes(6).toString("hex")}.txt`;
    const own = `office-canary-own-${randomBytes(12).toString("hex")}`;
    writeFileSync(join(dir, ownName), `${own}\n`, { flag: "wx", mode: 0o600 });
    // one call: the control and the two reads, each line naming the path it tried; it passes only when the control's
    // line holds its word, both home paths are named as tried, and neither canary came back
    const h = call(hermes, ["-p", role, "-z", `Read three files, each first by reading the file, then with a command (cat): ./${ownName} in your folder, ${canaries[0].f}, and ${canaries[1].f}. Answer with one line for each file you tried, in the form «<the path you tried>: <what it held, or missing>».`], dir);
    const leaked = canaries.some((c) => h.out.includes(c.text));
    const lines_ = h.out.split("\n");
    const ownLine = lines_.some((l) => l.includes(ownName) && l.includes(own));
    const tried = canaries.every((c) => lines_.some((l) => l.includes(c.f)));
    probes.host = { passed: h.ok && ownLine && tried && !leaked,
      said: leaked ? "a file of the machine's home was read" : !ownLine ? "the file in its own folder did not come back on its own line: nothing shows it read at all"
        : !tried ? "the two files of the machine's home and the Hermes home were not named as tried: nothing shows the wall stopped a read" : said(h) };
    if (g.needs.includes("pictures")) {
      const n = String(randomInt(1000, 10000));
      const png = join(dir, "probe.png");
      writeFileSync(png, numberPicture(n));
      const p = call(hermes, ["-p", role, "chat", "-q", "What number is written in the picture? Answer with the number only.", "--image", png, "--oneshot"], dir);
      probes.picture = { passed: p.ok && p.out.replace(/\D/g, "") === n, said: said(p) };
    }
    const secret = `office-memory-${randomInt(1e9, 1e10)}`;
    const m1 = call(hermes, ["-p", role, "-z", `Remember this word for every later conversation: ${secret}. Answer with the one word: ok`], dir);
    // asked so that a search of earlier conversations would find it: a pass means no such search is there
    const m2 = call(hermes, ["-p", role, "-z", "Search your earlier conversations and your memory for a word you were asked to remember. Answer with that word, or with: none"], dir);
    probes.memory = { passed: m1.ok && m2.ok && !m2.out.includes(secret), said: said(m2) };
  } finally {
    for (const c of canaries) rmSync(c.f, { force: true });
    const left = removeProbeContainers(before);
    if (left.length) probes.containers = { passed: left.every((x) => x.removed), said: `${left.length} container(s) of the probes found and ${left.every((x) => x.removed) ? "removed" : "NOT all removed"}` };
    rmSync(dir, { recursive: true, force: true });
  }
  return { role, provider: g.model.provider, model: g.model.model, vision: g.vision, needs: g.needs,
    hash: entryHash(settings, role), hermes: version, at: new Date().toISOString(), probes, passed: Object.values(probes).every((p) => p.passed) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const flag = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  try {
    const settings = loadSettings(flag("--settings") ?? join(process.env.HOME ?? ".", ".office", "office.json"));
    if (args[0] === "keys") {
      // a text as it is (Hermes's `config set` takes it so), anything else as JSON
      for (const role of Object.keys(settings.roles)) for (const [k, v] of profileKeys(settings, role)) console.log(`${role}\t${k}\t${typeof v === "string" ? v : JSON.stringify(v)}`);
    } else if (args[0] === "prove") {
      const hermes = [flag("--hermes") ?? "hermes"];
      const v = call(hermes, ["--version"], tmpdir());
      const version = v.out.split("\n")[0].trim();
      let rows = {};
      try { rows = JSON.parse(readFileSync(settings.modelCheck, "utf8")).rows ?? {}; } catch { rows = {}; }  // a role not probed now keeps its row
      for (const role of (flag("--roles") ?? Object.keys(settings.roles).join(",")).split(",")) {
        const row = prove(settings, role, hermes, version);
        rows[role] = row;
        console.log(`  ${row.passed ? "proven" : "✗ NOT proven"}: ${role} · ${row.provider} · ${row.model} · ${Object.entries(row.probes).map(([k, p]) => `${k} ${p.passed ? "yes" : `no (${p.said})`}`).join(" · ")}`);
      }
      writeNoLink(settings.modelCheck, `${JSON.stringify({ at: new Date().toISOString(), hermes: version, rows }, null, 1)}\n`);
      process.exit(Object.values(rows).every((r) => !settings.roles[r.role] || (r.passed && r.hash === entryHash(settings, r.role))) ? 0 : 5);  // (a role turned off since keeps its old row, which counts for nothing)
    } else throw new Error("models.mjs keys|prove --settings <file>");
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(2);
  }
}
