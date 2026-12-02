#!/usr/bin/env node
// The session-start page: what a session of any app reads of a product's Brain before anything else, at its start and
// again after it was cleared or compacted. It is copied into a product as brain/start.mjs.
//
//   node brain/start.mjs --dir <the session's folder>
//
// Node, no packages. It reads files only: no network, no other program, nothing written.
// It prints one page of at most 9,000 characters (one app cuts a hook's text at 10,000).

import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const LIMIT = 9000;
export const NO_BRAIN = 'This project has no Brain yet: say "connect the Brain".';
// brain/AGENTS.md (or brain/) is a link that leads out of the project: never read, never printed
export const LINKED_OUT = "This project's brain/AGENTS.md leads out of the project (a link): it is not read. Open it yourself, and ask the person.";
// owner/repo as GitHub writes them: anything else is never put in a command
export const PLAIN_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** The real path of `rel` under `root` when it is a regular file (or, with `dir`, a folder) whose real path stays
 *  inside the root's real path; else null. A link that leads out is never followed. */
export function within(root, rel, { dir = false } = {}) {
  try {
    const top = realpathSync(root);
    const real = realpathSync(join(root, ...rel.split("/")));
    const back = relative(top, real);
    if (back.startsWith("..") || isAbsolute(back)) return null;
    const st = statSync(real);
    return (dir ? st.isDirectory() : st.isFile()) ? real : null;
  } catch {
    return null;
  }
}

const HERE = dirname(fileURLToPath(import.meta.url));

// The nearest folder at or above `dir` that holds `.git` (a folder, or a worktree's file).
export function findRoot(dir) {
  let at = resolve(dir);
  for (;;) {
    if (existsSync(join(at, ".git"))) return at;
    const up = dirname(at);
    if (up === at) return null;
    at = up;
  }
}

// The git folder whose `config` holds the remotes: `.git` itself, or, for a worktree,
// the folder its `gitdir:` line names and then that folder's `commondir`.
function gitConfigPath(root) {
  const dotgit = join(root, ".git");
  let gitdir = dotgit;
  try {
    if (statSync(dotgit).isFile()) {
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotgit, "utf8"));
      if (!m) return null;
      gitdir = isAbsolute(m[1]) ? m[1] : resolve(root, m[1]);
    }
    const common = join(gitdir, "commondir");
    if (existsSync(common)) {
      const c = readFileSync(common, "utf8").trim();
      gitdir = isAbsolute(c) ? c : resolve(gitdir, c);
    }
  } catch {
    return null;
  }
  return join(gitdir, "config");
}

// owner/repo from the remote «origin», read from git's own config file.
export function ownerRepo(root) {
  const file = gitConfigPath(root);
  if (!file || !existsSync(file)) return null;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  let inOrigin = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inOrigin = /^\[remote\s+"origin"\]$/.test(line);
      continue;
    }
    if (!inOrigin) continue;
    const m = /^url\s*=\s*(.+)$/.exec(line);
    if (!m) continue;
    const url = m[1].trim();
    const r = /[:/]([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url);
    if (r) return PLAIN_REPO.test(`${r[1]}/${r[2]}`) ? `${r[1]}/${r[2]}` : null;
  }
  return null;
}

// The clerk (the order of tasks) of the skill «brain»: beside this program in the skill's own folder, else where the
// skill is installed, for this project or for the person.
export function findClerk(root, { here = HERE, home = homedir() } = {}) {
  const skill = (base) => [".claude", ".agents"].map((d) => join(base, d, "skills", "brain"));
  for (const d of [resolve(here, ".."), ...skill(root), ...skill(home)]) if (existsSync(join(d, "clerk", "clerk.mjs"))) return join(d, "clerk", "clerk.mjs");
  return null;
}

// Up to three reports in brain/missions/, the newest first by the file's own time; at the same time, the larger
// number first (12 before 11 before 9). No program runs here, so a commit's time is not read.
const byNumber = new Intl.Collator("en", { numeric: true });
export function newestMissions(root) {
  const dir = within(root, "brain/missions", { dir: true });
  if (!dir) return [];
  let names;
  try {
    names = readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".md"));
  } catch {
    return [];
  }
  return names
    .map((n) => {
      let t = 0;
      try {
        t = statSync(join(dir, n)).mtimeMs;
      } catch {}
      return { n, t };
    })
    .filter((x) => within(root, `brain/missions/${x.n}`))
    .sort((a, b) => b.t - a.t || byNumber.compare(b.n, a.n))
    .slice(0, 3)
    .map((x) => `brain/missions/${x.n}`);
}

// The first line of each file of brain/memory/ (it says when the file is useful), the newest first: a session decides by it
// what to open, so no index is kept by hand. state.md has a line of its own.
export const MEMORIES = 12;
export function memories(root) {
  const dir = within(root, "brain/memory", { dir: true });
  if (!dir) return [];
  let names;
  try {
    names = readdirSync(dir).filter((n) => /^[\w.-]+\.md$/i.test(n) && !/^(state|readme)\.md$/i.test(n));
  } catch {
    return [];
  }
  return names
    .map((n) => {
      const at = within(root, `brain/memory/${n}`);
      if (!at) return null;
      try {
        const lines = readFileSync(at, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
        const first = (lines.find((l) => l.trim() && !/^-{3,}$/.test(l.trim())) ?? "").replace(/^#+\s*/, "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
        const cut = [...first];
        return { n, t: statSync(at).mtimeMs, line: cut.length > 110 ? `${cut.slice(0, 109).join("")}…` : first };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.t - a.t || byNumber.compare(a.n, b.n));
}

export function page({ dir, here = HERE, home = homedir() }) {
  const root = findRoot(dir) || resolve(dir);
  if (!existsSync(join(root, "brain", "AGENTS.md"))) return NO_BRAIN;
  const agentsPath = within(root, "brain/AGENTS.md");
  if (!agentsPath) return LINKED_OUT;

  const has = (rel) => Boolean(within(root, rel));
  const item = (rel) => `- ${rel}${has(rel) ? "" : " (not there yet)"}`;
  const missions = newestMissions(root);
  const known = memories(root);
  const repo = ownerRepo(root) || "<owner/repo>";
  const clerk = findClerk(root, { here, home });

  const head = [
    "This project has a Brain. Before anything else, read these now, fresh, not from memory:",
    item("brain/AGENTS.md"),
    item("brain/goals.md"),
    item("brain/rules.md"),
    item("brain/structure.md"),
    item("brain/decisions/0000-owner-decisions.md"),
    missions.length
      ? `- the newest reports in brain/missions/ (by file time): ${missions.join(", ")}`
      : "- the newest reports in brain/missions/: none yet",
    has("brain/memory/state.md")
      ? "- brain/memory/state.md: where the open work stands, written by the session before. GitHub is right when they differ"
      : "- brain/memory/state.md (not there yet): an open order's labels, markers and pull requests say where it stands",
    "- the newest comment on the pinned issue «Meetings», where there is one",
    "- the list of every markdown file: `git ls-files '*.md'`",
    ...(known.length
      ? ["What is remembered (brain/memory/), each by its first line; open the one you need:", ...known.slice(0, MEMORIES).map((m) => `- ${m.n}: ${m.line}`), ...(known.length > MEMORIES ? [`- and ${known.length - MEMORIES} older in brain/memory/`] : [])]
      : []),
    "Read the rest fresh as the task needs it. If you work an order, read the skill `brain` again too: its SKILL.md, whole.",
    "",
    clerk
      ? `Then run once: \`node "${clerk}" now ${repo}\`.`
      : "The skill `brain` is not installed here, so there is no clerk: the open issues labelled office are the tasks (npx skills add HaithamAlduais/brain-office-skills).",
    "",
    "brain/AGENTS.md:",
    "",
  ].join("\n");

  let agents;
  try {
    agents = readFileSync(agentsPath, "utf8").replace(/^﻿/, "");
  } catch {
    agents = "";
  }
  const whole = head + agents.trimEnd() + "\n";
  if (whole.length <= LIMIT) return whole;

  const cut = "\n… (cut here: read brain/AGENTS.md whole)\n";
  const room = LIMIT - head.length - cut.length;
  if (room <= 0) return head.slice(0, LIMIT - 1) + "\n";
  let part = agents.slice(0, room);
  const nl = part.lastIndexOf("\n");
  if (nl > 0) part = part.slice(0, nl);
  // never end on half of a surrogate pair
  if (/[\uD800-\uDBFF]$/.test(part)) part = part.slice(0, -1);
  return head + part + cut;
}

function args(argv) {
  const o = { dir: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dir" && i + 1 < argv.length) o.dir = argv[++i];
    else if (a.startsWith("--dir=")) o.dir = a.slice(6);
  }
  return o;
}

const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
// the path as typed may run through a link (a plugin folder is often one); Node gives import.meta.url its real path
const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};

if (process.argv[1] && same(real(process.argv[1]), real(fileURLToPath(import.meta.url)))) {
  let out = "";
  try {
    out = page(args(process.argv.slice(2)));
  } catch {
    out = ""; // a session starts without the page rather than with a wrong one
  }
  if (out) process.stdout.write(out.endsWith("\n") ? out : out + "\n");
}
