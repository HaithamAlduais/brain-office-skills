// The files that define a product's checks, found from its checks command (`checks` in the settings), so the office can
// guard them and the checker run the test branch's copies of them, never the change's own. Small and declared on
// purpose (following code can never be complete, and following it into the product's own
// source would guard ordinary source): `read(path)` gives a FILE's text on the test branch, or null when there is none.
//
// What it finds:
// - the manifest that defines the command, and its lockfile (npm, pnpm, yarn, bun; a script `run <name>` or `test`
//   names is read in turn, and so are the scripts that run-p, run-s and npm-run-all name; turbo.json for turbo);
// - the script files the command runs (node, tsx, ts-node, deno, bun, bash, sh, python, `./<file>`; a shell script's
//   own command lines are read the same way);
// - each started tool's config file (vitest, vite, jest, eslint, tsc, playwright, prettier, stylelint, mocha, cypress,
//   babel, pytest, make);
// - the setup files those configs name (one level: a relative path written in the config, read as text, never run).
// What it never does: follow what a script imports into the product's source, run anything, read outside the
// repository, or keep a folder. What it cannot see, a person adds in `checksFiles`; and an existing test changed by a
// build is held back by its own rule (the settings' testFiles).
import { posix } from "node:path";

const LOCKS = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock", ".npmrc"];
const configs = (base, exts = ["js", "mjs", "cjs", "ts", "mts", "cts", "json"]) => exts.map((e) => `${base}.${e}`);
export const TOOL_CONFIGS = {
  eslint: [...configs("eslint.config"), ".eslintrc", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.yml", ".eslintrc.yaml"],
  vitest: [...configs("vitest.config"), ...configs("vite.config"), ...configs("vitest.workspace")],
  vite: configs("vite.config"),
  jest: configs("jest.config"),
  playwright: configs("playwright.config"),
  tsc: ["tsconfig.json"],
  prettier: [".prettierrc", ".prettierrc.json", ".prettierrc.js", ".prettierrc.cjs", ...configs("prettier.config")],
  stylelint: [".stylelintrc", ".stylelintrc.json", ...configs("stylelint.config")],
  mocha: [".mocharc.json", ".mocharc.js", ".mocharc.cjs", ".mocharc.yml"],
  cypress: configs("cypress.config"),
  babel: ["babel.config.js", "babel.config.json", ".babelrc"],
  pytest: ["pytest.ini", "pyproject.toml", "setup.cfg", "tox.ini", "conftest.py"],
};
const RUNNERS = new Set(["node", "tsx", "ts-node", "deno", "bun", "python", "python3"]);
const SHELLS = new Set(["bash", "sh"]);
const PMS = new Set(["npm", "pnpm", "yarn", "bun"]);
const PARALLEL = new Set(["run-p", "run-s", "npm-run-all", "npm-run-all2"]);

/** The command's words, a segment at a time (`&&`, `||`, `;`, `|`, a new line), quotes taken off. */
function segments(cmd) {
  return String(cmd).split(/&&|\|\||;|\||\n/).map((s) => (s.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^["']|["']$/g, "")));
}
/** A path inside the repository, or null (never one out of it, never the repository itself). */
export function inside(p) {
  const n = posix.normalize(String(p)).replace(/^\.\//, "").replace(/\/+$/, "");
  return !n || n === "." || n.startsWith("..") || posix.isAbsolute(n) ? null : n;
}

export function checksFilesOf(command, read) {
  const found = new Set();
  const text = (p) => { const n = inside(p); if (!n) return null; const t = read(n); return typeof t === "string" ? t : null; };
  const keep = (p) => { const n = inside(p); if (n && text(n) !== null) { found.add(n); return n; } return null; };
  const seen = new Set();
  // a config file, and the setup files it names by a relative path (one level, read as text)
  const config = (p) => {
    const f = keep(p);
    if (!f) return;
    for (const m of text(f).matchAll(/["'](\.{1,2}\/[^"'\s]+\.[A-Za-z0-9]+)["']/g)) keep(posix.join(posix.dirname(f), m[1]));
    for (const m of text(f).matchAll(/["']<rootDir>\/([^"'\s]+\.[A-Za-z0-9]+)["']/g)) keep(posix.join(posix.dirname(f), m[1]));  // jest's and vitest's <rootDir>/
  };
  const walk = (cmd, cwd, depth) => {
    if (depth > 8) return;
    let dir = cwd;
    for (let words of segments(cmd)) {
      while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words = words.slice(1);  // VAR=value before a program
      if (["npx", "exec", "env", "time"].includes(words[0])) words = words.slice(1);
      const [w0, ...rest] = words;
      if (!w0 || w0.startsWith("#")) continue;
      const at = (p) => posix.join(dir, p);
      if (w0 === "cd") { const d = inside(at(rest[0] ?? ".")); dir = d ?? (posix.normalize(at(rest[0] ?? ".")) === "." ? "" : "\0out"); continue; }
      if (dir === "\0out") continue;  // out of the repository: nothing there is the repository's
      const args = rest.filter((x) => !x.startsWith("-"));
      let scripts = null;
      const scriptsOf = () => { if (scripts) return scripts; try { scripts = JSON.parse(text(at("package.json")) ?? "{}").scripts ?? {}; } catch { scripts = {}; } return scripts; };
      const runScript = (name) => { if (name && typeof scriptsOf()[name] === "string" && !seen.has(`${dir}:${name}`)) { seen.add(`${dir}:${name}`); walk(scriptsOf()[name], dir, depth + 1); } };
      if (PMS.has(w0)) {
        keep(at("package.json"));
        for (const l of LOCKS) keep(at(l));
        const name = args[0] === "run" || args[0] === "run-script" ? args[1] : ["test", "t"].includes(args[0]) ? "test" : w0 !== "npm" && args[0] && scriptsOf()[args[0]] ? args[0] : null;
        runScript(name);
        if (w0 === "bun" && args[0] && !scriptsOf()[args[0]]) keep(at(args[0]));
        continue;
      }
      if (PARALLEL.has(w0)) { keep(at("package.json")); for (const a of args) runScript(a); continue; }
      if (w0 === "turbo") { keep(at("turbo.json")); keep(at("package.json")); continue; }
      if (RUNNERS.has(w0)) { if (args[0]) keep(at(args[0])); if (["tsx", "ts-node"].includes(w0)) keep(at("tsconfig.json")); }
      if (SHELLS.has(w0) && args[0]) { const f = keep(at(args[0])); if (f && !seen.has(f)) { seen.add(f); walk(text(f), dir, depth + 1); } }
      if (w0.startsWith("./") || (w0.includes("/") && !w0.startsWith("/"))) { const f = keep(at(w0)); if (f && !seen.has(f) && !/\.(m?[jt]s|cjs|py)$/.test(f)) { seen.add(f); walk(text(f), dir, depth + 1); } }
      if (w0 === "make") keep(at("Makefile"));
      for (const [tool, files] of Object.entries(TOOL_CONFIGS)) if (w0 === tool || (tool === "pytest" && w0.startsWith("pytest"))) for (const f of files) config(at(f));
      // a config file named on the command line (--config x, -c x)
      for (let i = 0; i < rest.length - 1; i++) if (["--config", "-c", "--project", "-p"].includes(rest[i])) config(at(rest[i + 1]));
    }
  };
  walk(command, "", 0);
  return [...found].sort();
}
