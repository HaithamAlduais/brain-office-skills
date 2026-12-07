#!/usr/bin/env node
// office/one-change: no two open changes on one screen. A pull request lists the screens it changes in its text, on one
// line, `Screens touched: books, loans/new` (the ids of brain/map.json; `Screens touched: none` for a change with no
// screen). It fails when an EARLIER open pull request into the same branch touches one of them: the later one waits, so
// the two never wait for each other. A sketch changes no screen, so sketches are left out. The master runs it.
// A wait is no fault: the file it writes says `pending`, which stops no head for good. When the earlier one has landed,
// run it again on the same head, and its `success` makes the head green.
//
//   node <skill folder>/checks/one-change.mjs --repo <owner/name> --pr <n> [--out <results.json>]
//
// Exit: 0 passed · 1 failed or blocked · 2 it could not run. post.mjs posts the file it writes.
import { execFileSync } from "node:child_process";
import { realpathSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { clean } from "./clean.mjs";

/** The screens a pull request's text lists: an array (empty for «none»), or null when it has no such line. */
export function screensOf(body) {
  const text = String(body ?? "").replace(/\r/g, "").replace(/^(`{3,}|~{3,}).*\n[\s\S]*?^\1.*$/gm, "");
  const m = /^[\s>*-]*\**Screens touched:\**[ \t]*(.*)$/im.exec(text);
  if (!m) return null;
  const list = m[1].split(/[,·]/).map((s) => s.replace(/[`*]/g, "").trim().replace(/\.$/, "")).filter(Boolean);
  return list.length === 1 && /^(?:none|nothing|-|—)$/i.test(list[0]) ? [] : list;
}

const isSketch = (p) => /^sketch\//.test(p.ref);

/** One pull request against the others that are open: { state, words }. Each: { number, body, ref, base }. */
export function judge(mine, others) {
  if (isSketch(mine)) return { state: "passed", words: "a sketch changes no screen" };
  const screens = screensOf(mine.body);
  if (!screens) return { state: "blocked", words: "its text has no line «Screens touched: …» (or «Screens touched: none»)" };
  if (!screens.length) return { state: "passed", words: "it touches no screen" };
  const earlier = others.filter((p) => p.number < mine.number && p.base === mine.base && !isSketch(p));
  const unread = [];
  for (const p of earlier.sort((a, b) => a.number - b.number)) {
    const theirs = screensOf(p.body);
    if (!theirs) {
      unread.push(`#${p.number}`);
      continue;
    }
    const both = screens.filter((s) => theirs.includes(s));
    if (both.length) return { state: "failed", words: `#${p.number} is open and touches ${both.join(", ")} too: this one waits for it` };
  }
  return { state: "passed", words: `no earlier open change touches ${screens.join(", ")}${unread.length ? ` (${unread.join(", ")} list no screens: look at them)` : ""}` };
}

const ghReal = (args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

export function main(argv, { gh = ghReal, print = (s) => console.log(s) } = {}) {
  const get = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] ?? "" : "");
  const [repo, pr, out] = [get("--repo"), get("--pr"), get("--out")];
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("--repo wants owner/name");
  if (!/^\d+$/.test(pr)) throw new Error("--pr wants the pull request's number");
  const mine = JSON.parse(gh(["api", `repos/${repo}/pulls/${pr}`, "--jq", "{number, body, ref: .head.ref, base: .base.ref, head: .head.sha}"]));
  const open = gh(["api", "--paginate", `repos/${repo}/pulls?state=open&base=${encodeURIComponent(mine.base)}&per_page=100`, "--jq", ".[] | {number, body, ref: .head.ref, base: .base.ref}"]);
  const r = judge(mine, open.split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  // the later of two waits: «pending», never a failure, which no later success on this head could undo
  const state = r.state === "failed" ? "pending" : r.state;
  print(`office/one-change: ${state} ${r.words}`);
  if (out) writeFileSync(out, `${JSON.stringify({ head: mine.head, checks: [{ context: "office/one-change", state, description: r.words.slice(0, 140) }] }, null, 2)}\n`);
  return r.state === "passed" ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`one-change: it could not run — ${clean(e.stderr ? `${e.message}\n${e.stderr}` : e.message, { error: true }).text}`);
    process.exitCode = 2;
  }
}
