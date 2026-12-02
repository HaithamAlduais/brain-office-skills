#!/usr/bin/env node
// The scan for secrets (the statuses office/secret-scan and office/text-scan). It finds a key, a token or a password by
// its look, in the lines a change adds or in a text (a pull request's title and words). It says where (file and line)
// and what kind; it never prints the value. One file, no package: it runs from the skill's own folder on any repository,
// so a change cannot weaken the scanner that reads it.
//
//   node <skill folder>/checks/scan.mjs --diff <base>   the lines added since <base> (git diff <base>...HEAD), the lines
//                                                       each commit since <base> added (a value taken out later is still
//                                                       in the history), and files added under a name that holds keys
//   node <skill folder>/checks/scan.mjs --patch <file>  a unified diff already made («-» reads it from stdin)
//   node <skill folder>/checks/scan.mjs --text <file>…  whole files of words
//   … --values NAME,NAME                                also look for the values these environment variables hold (8+ chars)
//
// Exit: 0 nothing found · 1 found · 2 it could not run.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";

// ── the looks ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g;
// a service's key by its own look: Stripe's, GitHub's, Slack's, AWS's, npm's, GitLab's
export const SERVICE_KEY = /\b(?:(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|npm_[A-Za-z0-9]{36}|glpat-[\w-]{20,})\b/g;
// a model provider's key by its look: «sk-…» (OpenAI, Anthropic, OpenRouter…), Google's «AIza…», Hugging Face's «hf_…»,
// Supabase's «sbp_…», Groq's «gsk_…», Replicate's «r8_…», xAI's «xai-…»
export const PROVIDER_KEY = /(?<![A-Za-z0-9_-])(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|hf_[A-Za-z0-9]{20,}|sbp_[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}|r8_[A-Za-z0-9]{20,}|xai-[A-Za-z0-9_-]{20,})/g;
export const JWT = /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}/g;
export const ADDRESS_PASSWORD = /\b[a-z][\w+.-]*:\/\/[^\s/:@]+:([^\s/@]+)@/gi;
export const SIGNED_QUERY = /([?&#;])((?:[\w.-]*?)(?:token|bypass|secret|key|sig|signature|auth|password|passwd|session|jwt|code|otp)[\w.-]*)=([^&#\s)\]>"'»`]+)/gi;
// names that only look like one: «design» holds «sig», «author» holds «auth», a post code is no sign-in code
export const PLAIN_NAME = /^(?:[\w.-]*[-_.])?(?:design\w*|author\w*|key(?:word|board)s?|(?:zip|post|country|status|error|exit|lang(?:uage)?|currency)[-_]?code)$/i;
export const BEARER = /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g;
// «NAME=value» on a line of its own, as a shell's or an .env's line is
export const SETTING = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]{2,})\s*=\s*(\S.*)$/;
// a value written in for a name that says it holds a secret: «password: "…"», «apiKey = '…'», «_authToken=…»
export const NAMED = /([A-Za-z0-9_.-]*(?:api[_-]?key|secret|token|password|passwd|pwd|access[_-]?key|private[_-]?key)[A-Za-z0-9_]*)["']?\s*[:=]\s*(["']?)([^\s"'`$<>{}(),;\\]{16,})\2/gi;

export const SECRET_NAME = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|AUTH|CREDENTIAL|PRIVATE|SIGNATURE|COOKIE|SESSION|DSN/;
// a value that only points at a secret kept elsewhere: a variable, a store of secrets, the environment
export const REFERENCE = /^["']?(?:\$|%\(|process\.env\b|os\.environ\b|env\(|import\.meta\.env\b|secrets\.)/;
// a value that says it is not one
export const PLACEHOLDER = /example|placeholder|your[-_]|x{4,}|changeme|redacted|hidden|dummy|sample|made[-_]?up|<|‹/i;
// a member of code being set («e.key=…», «cfg.token=…») is no query's name in code, unless it stands in an address
const MEMBER = /^(?:[A-Za-z_]\w*)?(?:\.[\w-]+)+$/;

/** What a file holds, by its name: «settings» (a line «NAME=value» there is a setting), «words», or «code». */
export function kindOfFile(name) {
  const base = basename(String(name)).toLowerCase();
  if (/^\.env(\..*)?$|^\.npmrc$|^\.pypirc$|^\.netrc$|\.(ini|cfg|conf|properties|toml|ya?ml|tfvars)$/.test(base)) return "settings";
  if (/\.(md|mdx|txt|rst|adoc)$/.test(base)) return "words";
  return "code";
}

function inAddress(text, at) {
  for (let i = at - 1, n = 0; i >= 2 && n < 2048; i--, n++) {
    const c = text[i];
    if (c === "/" && text[i - 1] === "/" && text[i - 2] === ":") return true;
    if (" \t\n\r\"'`<>()«»".includes(c)) return false;
  }
  return false;
}

/**
 * The kinds of secret found in one line of text. `kind`: what the line is («code», «settings» or «words»); `values`:
 * known secret values, by name ([{ name, value }]). Each finding is { kind }, never the value.
 */
export function findingsIn(line, { kind = "code", values = [] } = {}) {
  const text = String(line ?? "");
  const out = [];
  const say = (what) => out.push({ kind: what });
  for (const { name, value } of values) if (value && value.length >= 8 && text.includes(value)) say(`the value of ${name}`);
  if (PRIVATE_KEY.test(text)) say("a private key");
  PRIVATE_KEY.lastIndex = 0;
  for (const re of [SERVICE_KEY, PROVIDER_KEY]) {
    re.lastIndex = 0;
    if (re.test(text)) say("a key by its look");
    re.lastIndex = 0;
  }
  JWT.lastIndex = 0;
  if (JWT.test(text)) say("a token's shape (JWT)");
  JWT.lastIndex = 0;
  for (const m of text.matchAll(ADDRESS_PASSWORD)) if (!REFERENCE.test(m[1])) say("a password in an address");
  for (const m of text.matchAll(SIGNED_QUERY)) {
    const [, , name, value] = m;
    if (PLAIN_NAME.test(name)) continue;
    if (value[0] === "=") continue; // a comparison («key===x»): never a value
    if (REFERENCE.test(value) || PLACEHOLDER.test(value)) continue;
    if (kind === "code" && MEMBER.test(name) && !inAddress(text, m.index)) continue; // a member being set, in code
    say("a signed address or query");
  }
  BEARER.lastIndex = 0;
  if (BEARER.test(text)) say("a bearer token");
  BEARER.lastIndex = 0;
  const setting = SETTING.exec(text);
  if (setting && (kind === "settings" || SECRET_NAME.test(setting[1]))) {
    const value = setting[2].trim();
    if (!REFERENCE.test(value) && !/^(["'])\1$/.test(value) && !PLACEHOLDER.test(value)) say("a setting's value");
  }
  // the last look, for a line nothing above found: a value written in for a name that says it is a secret
  if (!out.length) {
    for (const m of text.matchAll(NAMED)) {
      const [, , quote, value] = m;
      if (!quote && kind === "code") continue; // in code a bare word after «token =» is code, not a value
      if (!quote && !/\d/.test(value)) continue; // unquoted, a value has a digit; a word with none is a word
      if (REFERENCE.test(value) || PLACEHOLDER.test(value) || /^[A-Z][A-Z0-9_]+$/.test(value)) continue; // a pointer, a placeholder, a constant's name
      say("a secret's value written in");
    }
  }
  return [...new Map(out.map((f) => [f.kind, f])).values()];
}

/** A file whose name says it holds keys: an .env (not its example), a key's or a key store's file, a private ssh key. */
export function isKeyFile(name) {
  const base = basename(String(name));
  if (/^\.env(\..+)?$/i.test(base)) return !/\.(example|sample|template|dist)$/i.test(base);
  if (/\.(pem|p12|pfx|key|keystore|jks|ppk)$/i.test(base)) return true;
  return /^id_(rsa|dsa|ecdsa|ed25519)(?!.*\.pub$)/.test(base);
}

/** Every finding in a unified diff's added lines: { file, line, kind }, the line as it is in the new file. A hunk's own
 *  counts say which lines are its content, so an added line that looks like a file's header («++ …») is still read. */
export function scanPatch(patch, { values = [] } = {}) {
  const out = [];
  let file = "";
  let at = 0;
  let oldLeft = 0;
  let newLeft = 0;
  for (const raw of String(patch ?? "").split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("+")) {
        for (const f of findingsIn(line.slice(1), { kind: kindOfFile(file), values })) out.push({ file, line: at, kind: f.kind });
        at++;
        newLeft--;
      } else if (line.startsWith("-")) oldLeft--;
      else if (!line.startsWith("\\")) {
        at++;
        oldLeft--;
        newLeft--;
      }
      continue;
    }
    if (line.startsWith("+++ ")) {
      file = line.slice(4).replace(/^"|"$/g, "").replace(/^b\//, "");
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1]);
      at = Number(hunk[2]);
      newLeft = hunk[3] === undefined ? 1 : Number(hunk[3]);
    }
  }
  return out;
}

/** Every finding in a text of words: { file, line, kind }. */
export function scanText(text, file = "text", { values = [] } = {}) {
  const out = [];
  String(text ?? "")
    .split(/\r?\n/)
    .forEach((line, n) => {
      for (const f of findingsIn(line, { kind: "words", values })) out.push({ file, line: n + 1, kind: f.kind });
    });
  return out;
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────

function git(args, cwd) {
  return execFileSync("git", ["-c", "core.quotePath=false", "-c", "diff.noprefix=false", "-c", "diff.mnemonicPrefix=false", ...args], { cwd, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

const DIFF = ["--no-color", "--no-ext-diff", "--no-textconv", "--unified=0"];

/** Every finding in what `base`...HEAD adds: { found, lines } (`lines`: how many added lines were read). */
export function scanDiff(base, { cwd, values = [] } = {}) {
  const range = `${base}...HEAD`;
  const patch = git(["diff", ...DIFF, "--diff-filter=d", range], cwd);
  const found = git(["diff", "--name-only", "--diff-filter=AR", range], cwd).split("\n").filter(Boolean).filter(isKeyFile)
    .map((file) => ({ file, line: 0, kind: "a file whose name says it holds keys" }));
  found.push(...scanPatch(patch, { values }));
  // a file git calls binary has no lines in a diff (an attribute can say so of plain words): read it here if it is words
  for (const row of git(["diff", "--numstat", "--no-renames", "--diff-filter=d", range], cwd).split("\n")) {
    const m = /^-\t-\t(.+)$/.exec(row);
    if (!m) continue;
    const blob = execFileSync("git", ["show", `HEAD:${m[1]}`], { cwd, maxBuffer: 1024 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    if (!blob.subarray(0, 8000).includes(0)) found.push(...scanText(blob.toString("utf8"), m[1], { values }));
  }
  // what one commit added and a later one took out is still in the history that is pushed
  const seen = new Set(found.map((f) => `${f.file} ${f.kind}`));
  for (const commit of git(["log", "--no-merges", "--reverse", "--format=%x00%H", "-p", ...DIFF, "--diff-filter=d", `${base}..HEAD`], cwd).split("\0").slice(1)) {
    const sha = commit.slice(0, 40);
    for (const f of scanPatch(commit.slice(40), { values })) {
      const key = `${f.file} ${f.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ ...f, kind: `${f.kind}, in the commit ${sha.slice(0, 7)} only: still in the history` });
    }
  }
  return { found, lines: patch.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++ ")).length };
}

function valuesFrom(names) {
  return String(names || "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
    .map((name) => ({ name, value: process.env[name] ?? "" }));
}

/** The command. `cwd`: the repository a --diff is taken in (by default, where it runs). Returns the exit code. */
export function main(argv, { cwd } = {}) {
  const args = [...argv];
  const take = (flag) => {
    const at = args.indexOf(flag);
    if (at < 0) return null;
    const [, value] = args.splice(at, 2);
    return value ?? "";
  };
  const values = valuesFrom(take("--values"));
  const base = take("--diff");
  const patchFile = take("--patch");
  const textAt = args.indexOf("--text");
  const texts = textAt >= 0 ? args.splice(textAt).slice(1) : [];
  let found = [];
  let looked = "";
  if (base !== null) {
    if (!base) throw new Error("--diff wants the base, e.g. origin/test");
    const r = scanDiff(base, { cwd, values });
    found = r.found;
    looked = `${r.lines} added lines since ${base}`;
  } else if (patchFile !== null) {
    const patch = readFileSync(patchFile === "-" ? 0 : patchFile, "utf8");
    found = scanPatch(patch, { values });
    looked = `the added lines of ${patchFile === "-" ? "the diff on stdin" : patchFile}`;
  } else if (texts.length) {
    for (const file of texts) found.push(...scanText(readFileSync(file, "utf8"), file, { values }));
    looked = `${texts.length} text file(s)`;
  } else {
    throw new Error("say what to scan: --diff <base>, --patch <file> or --text <file>…");
  }
  for (const f of found) console.log(`${f.file}${f.line ? `:${f.line}` : ""} · ${f.kind}`);
  console.log(found.length ? `office scan: ${found.length} found in ${looked}. No value is printed.` : `office scan: nothing found in ${looked}.`);
  return found.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`office scan: it could not run — ${error.message}`);
    process.exitCode = 2;
  }
}
