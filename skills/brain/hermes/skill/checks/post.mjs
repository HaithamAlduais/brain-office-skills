#!/usr/bin/env node
// The statuses on a pull request's head: posts results there, and reads whether the head is green. The master runs it;
// a role never does, because it uses GitHub's key (through gh). It runs none of the product's code.
//
//   node <skill folder>/checks/post.mjs --repo <owner/name> --pr <n> <results.json>…
//        posts each result as the status office/<check>. A file is what run.mjs or one-change.mjs wrote with --out, or
//        the checker's hand-back: {"head", "checks": [{"context", "state", "description"}], "verdict": "yes" | "no"}.
//        Nothing is posted when a file's head is not the pull request's head, or was run on uncommitted changes.
//        … --expect lint,types,unit   a check named here that no file reports is posted as «error: it did not run»
//
//   node <skill folder>/checks/post.mjs --repo <owner/name> --pr <n> --read
//        may this head merge? It reads EVERY status ever posted on it, and the check runs of GitHub Actions.
//
// Exit of --read: 0 green · 1 not green, with the reasons · 3 no check ran here (0 statuses and 0 check runs).
// Exit 2: it could not run, or it refused to post.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { clean } from "./clean.mjs";

const STATE = { passed: "success", success: "success", failed: "failure", failure: "failure", blocked: "error", error: "error", pending: "pending" };
const CONTEXT = /^office\/[a-z0-9][a-z0-9-]{0,29}$/;

/** The statuses to post for these results on `head`: [{ context, state, description }]. Throws on what may not be posted. */
export function statusesFor(files, { head, expect = [] }) {
  const out = new Map();
  for (const { name, result } of files) {
    if (result?.head !== head) throw new Error(`${name} is of the commit ${String(result?.head ?? "(none)").slice(0, 7)}, and the pull request's head is ${head.slice(0, 7)}: run the checks again`);
    if (result.dirty) throw new Error(`${name} was run with changes that are not committed: run it without --here`);
    for (const c of result.checks ?? []) {
      const context = String(c.context ?? "").startsWith("office/") ? c.context : `office/${c.context}`;
      if (!CONTEXT.test(context)) throw new Error(`${name}: «${context}» is no check's name`);
      if (context === "office/verdict") throw new Error(`${name}: the verdict is the field "verdict", never a check`);
      const state = STATE[String(c.state).toLowerCase()] ?? "error";
      // two files that speak of one check: the worse one stands
      const worse = { success: 0, pending: 0.5, error: 1, failure: 2 };
      if (out.has(context) && worse[out.get(context).state] >= worse[state]) continue;
      out.set(context, { context, state, description: short(c.description || c.state || "no word") });
    }
    if (result.verdict === "yes" || result.verdict === "no") {
      out.set("office/verdict", { context: "office/verdict", state: result.verdict === "yes" ? "success" : "failure", description: `the checker's verdict: ${result.verdict}` });
    }
  }
  for (const n of expect) if (!out.has(`office/${n}`)) out.set(`office/${n}`, { context: `office/${n}`, state: "error", description: "it did not run" });
  return [...out.values()];
}

const short = (words) => clean(String(words), { error: true }).text.replace(/\s+/g, " ").trim().slice(0, 140);

/** What every status and check run of a head says: { code, lines }. */
export function read({ statuses, runs }) {
  if (!statuses.length && !runs.length) return { code: 3, lines: ["No checks ran here: 0 statuses and 0 check runs."] };
  const lines = [];
  // one failure stops a head, even when a later status of the same name says success: a rerun wants a new commit
  for (const context of [...new Set(statuses.map((s) => s.context))].sort()) {
    const all = statuses.filter((s) => s.context === context);
    const bad = all.find((s) => s.state === "failure" || s.state === "error");
    if (bad) lines.push(`${context}: ${bad.state} (${bad.description || "no word"})${all.some((s) => s.state === "success") ? ", and a later success does not undo it on this commit" : ""}`);
    else if (!all.some((s) => s.state === "success")) lines.push(`${context}: still pending`);
  }
  for (const r of runs) {
    if (r.status !== "completed") lines.push(`${r.name}: still ${r.status}`);
    else if (!["success", "neutral", "skipped"].includes(r.conclusion)) lines.push(`${r.name}: ${r.conclusion}`);
  }
  if (!statuses.some((s) => s.context === "office/verdict")) lines.push("office/verdict: no verdict on this commit");
  return lines.length ? { code: 1, lines } : { code: 0, lines: [`Green: ${new Set(statuses.map((s) => s.context)).size} statuses and ${runs.length} check runs, none ever failed.`] };
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────

const ghReal = (args, input) => execFileSync("gh", args, { encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"] });
const rows = (text) => text.split("\n").filter(Boolean).map((l) => JSON.parse(l));

export function main(argv, { gh = ghReal, print = (s) => console.log(s) } = {}) {
  let repo = "";
  let pr = "";
  let reading = false;
  let expect = [];
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--repo") repo = argv[++i] ?? "";
    else if (a === "--pr") pr = argv[++i] ?? "";
    else if (a === "--read") reading = true;
    else if (a === "--expect") expect = (argv[++i] ?? "").split(",").map((s) => s.trim().replace(/^office\//, "")).filter(Boolean);
    else if (a.startsWith("--")) throw new Error(`what is «${a}»? See the first lines of post.mjs`);
    else files.push(a);
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("--repo wants owner/name");
  if (!/^\d+$/.test(pr)) throw new Error("--pr wants the pull request's number");
  const head = gh(["api", `repos/${repo}/pulls/${pr}`, "--jq", ".head.sha"]).trim();
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error(`GitHub gave no head for #${pr}`);
  if (reading) {
    const statuses = rows(gh(["api", "--paginate", `repos/${repo}/commits/${head}/statuses?per_page=100`, "--jq", ".[] | {context, state, description}"]));
    const runs = rows(gh(["api", "--paginate", `repos/${repo}/commits/${head}/check-runs?per_page=100`, "--jq", ".check_runs[] | {name, status, conclusion}"]));
    const r = read({ statuses, runs });
    print(`#${pr} at ${head}`);
    for (const l of r.lines) print(l);
    return r.code;
  }
  if (!files.length) throw new Error("say which results to post, or --read");
  const statuses = statusesFor(files.map((name) => ({ name, result: JSON.parse(readFileSync(name, "utf8")) })), { head, expect });
  if (!statuses.length) throw new Error("the files hold no result");
  for (const s of statuses) gh(["api", "-X", "POST", `repos/${repo}/statuses/${head}`, "--input", "-"], JSON.stringify(s));
  print(`Posted on #${pr} at ${head.slice(0, 7)}: ${statuses.map((s) => `${s.context}=${s.state}`).join(" · ")}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`post: nothing more was posted — ${clean(e.stderr ? `${e.message}\n${e.stderr}` : e.message, { error: true }).text}`);
    process.exitCode = 2;
  }
}
