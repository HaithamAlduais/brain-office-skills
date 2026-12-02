// Every call to GitHub goes through the `gh` program, already signed in on the machine.
// A request's body always travels on standard input (`gh api … --input -`), never on the
// command line: no text of an issue meets a shell, a quote or Windows's length limit.
//
// OFFICE_GH names another program to run instead of `gh` (the tests' stand-in). A file
// ending in .mjs, .cjs or .js is run with this same node, so it works on Windows too.
import { spawnSync } from "node:child_process";

export class ClerkError extends Error {}

export class GhError extends ClerkError {
  constructor(args, status, text) {
    super(`gh ${args.slice(0, 2).join(" ")} failed (exit ${status}): ${firstLines(text, 3)}`);
    this.status = status;
    this.text = text;
    this.notFound = /\(HTTP 404\)|Not Found/.test(text);
  }
}

function firstLines(text, n) {
  return String(text || "").split(/\r?\n/).filter(Boolean).slice(0, n).join(" / ");
}

function program(env) {
  const p = env.OFFICE_GH;
  if (!p) return { cmd: "gh", pre: [] };
  if (/\.(mjs|cjs|js)$/i.test(p)) return { cmd: process.execPath, pre: [p] };
  return { cmd: p, pre: [] };
}

export function makeGh(env = process.env) {
  const { cmd, pre } = program(env);
  let calls = 0;

  function run(args, input) {
    calls += 1;
    const r = spawnSync(cmd, [...pre, ...args], {
      input,
      encoding: "utf8",
      env,
      windowsHide: true,
      maxBuffer: 256 * 1024 * 1024,
    });
    if (r.error) throw new ClerkError(`could not run ${cmd === "gh" ? "gh" : "the gh stand-in"}: ${r.error.code || r.error.message}`);
    if (r.status !== 0) throw new GhError(args, r.status, r.stderr || r.stdout);
    return r.stdout;
  }

  // One REST or GraphQL request. `body` (any JSON value) goes on standard input.
  function api(path, { method = "GET", body } = {}) {
    const args = ["api", path, "-X", method];
    let input;
    if (body !== undefined) {
      args.push("--input", "-");
      input = JSON.stringify(body);
    }
    const out = run(args, input);
    if (!out.trim()) return null;
    try {
      return JSON.parse(out);
    } catch {
      throw new ClerkError(`gh ${path} answered with something that is not JSON: ${firstLines(out, 1).slice(0, 120)}`);
    }
  }

  function graphql(operationName, query, variables = {}) {
    const answer = api("graphql", { method: "POST", body: { operationName, query, variables } });
    if (answer && Array.isArray(answer.errors) && answer.errors.length) {
      const e = new ClerkError(`GitHub refused ${operationName}: ${answer.errors.map((x) => x.message).join("; ")}`);
      e.graphqlErrors = answer.errors;
      throw e;
    }
    return answer ? answer.data : null;
  }

  return { api, graphql, calls: () => calls };
}
