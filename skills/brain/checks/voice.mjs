#!/usr/bin/env node
// The product's words against its own voice: finds a word that brain/voice.md says is never used, in the words a change
// adds. It reads only, and needs Node and git. The list is the test branch's, never the change's own.
//
//   node <skill folder>/checks/voice.mjs --base origin/<test>                 the lines this branch added
//   node <skill folder>/checks/voice.mjs --base origin/<test> <file>…        these files whole (a sketch's data.json)
//
// The list, in brain/voice.md, under a heading that starts with «Never say»:
//
//   ## Never say
//   Read in: `messages/`, `app/*.tsx`
//   Not read: `messages/legal/`
//   | Never | Say | Why |
//   |---|---|---|
//   | bring back | return | members' word |
//   | /[٠-٩]/ | 0 to 9 | one kind of digits |
//
// A word is matched whole, in any case. `*` at its start or end stands for more letters («overdu*»); between two `/` it
// is a regular expression. In «Read in», a path ending in `/` is a folder, and `*` is any characters.
// A line that holds «voice: quote» (a person's own words) or «voice: formal» (legal words) is not judged.
// In code, only what a person could read is judged: strings with a space, a capital or another alphabet, and the text
// between tags. So it can miss a word. It never replaces the reading.
//
// Exit: 0 nothing found, or no list · 1 found · 2 it could not run.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const git = (cwd, args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pathsOf = (section, label) => [...(section.match(new RegExp(`^${label}:(.*)$`, "mi"))?.[1] ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/^\.\//, ""));
const matches = (path, patterns) => patterns.some((p) => new RegExp(`^${escape(p).replaceAll("\\*", ".*")}${p.endsWith("/") ? "" : "$"}`).test(path));

/** The list of brain/voice.md: { readIn, notRead, words: [{ never, say, test }] }, or null when it has none. */
export function voiceOf(text) {
  const section = /^## Never say[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(String(text ?? "").replaceAll("\r\n", "\n"))?.[1];
  if (!section) return null;
  const rows = section.split("\n").filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^[`«"]|[`»"]$/g, "")));
  const words = rows.slice(2).filter(([never]) => never).map(([never, say = ""]) => {
    const own = /^\/(.+)\/$/.exec(never);
    const [from, to] = [never.startsWith("*"), never.endsWith("*")];
    const word = escape(never.replace(/^\*|\*$/g, "")).replace(/\s+/g, "\\s+");
    return { never, say, test: own ? new RegExp(own[1], "iu") : new RegExp(`${from ? "" : "(?<![\\p{L}\\p{N}])"}${word}${to ? "" : "(?![\\p{L}\\p{N}])"}`, "iu") };
  });
  return words.length ? { readIn: pathsOf(section, "Read in"), notRead: pathsOf(section, "Not read"), words } : null;
}

/** The words of one line that a person could read. */
export function wordsIn(path, line) {
  if (/voice: (?:quote|formal)/.test(line)) return [];
  const strings = (s) => [...s.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const plain = (s) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\[nrt]/g, " ");
  if (/\.jsonc?$/i.test(path)) return strings(line.replace(/"(?:[^"\\]|\\.)*"\s*:/g, " ")).map(plain);
  if (/\.(?:md|txt|html?)$/i.test(path)) return [line.replace(/<[^>]*>/g, "\n").replace(/&nbsp;/g, " ")];
  if (/\.(?:ya?ml|properties|po|strings|arb)$/i.test(path)) return [line.replace(/^\s*[\w.-]+\s*[:=]/, " ")];
  if (/^\s*(?:import\b|\/\/|\*|\/\*|#)/.test(line)) return [];
  const code = line.replace(/\b(?:class|className|id|key|href|src|name|type|data-[\w-]+)=(?:"[^"]*"|'[^']*'|\{`[^`]*`\})/g, " ");
  const said = strings(code).filter((s) => /\s|[^\x00-\x7f]|^[A-Z]/.test(s)).map(plain);
  const between = [...code.matchAll(/>([^<>{}=;]+)(?=[<{]|$)/g)].map((m) => m[1]);
  const alone = /^[^=(){}[\];<>"'`]+$/.test(code) && /\p{L}/u.test(code) && !/[,:]\s*$/.test(code) ? [code] : [];
  return [...said, ...between, ...alone];
}

const judge = (voice, path, line, n) => {
  const read = wordsIn(path, line).join("\n");
  return voice.words.filter((w) => w.test.test(read)).map((w) => ({ file: path, line: n, never: w.never, say: w.say }));
};

/** What a change adds that its voice forbids: { found, lines }. */
export function voiceDiff(voice, base, { cwd, head = "HEAD" }) {
  const from = git(cwd, ["merge-base", base, head]).trim();
  const found = [];
  let [path, n, lines] = ["", 0, 0];
  let inHunk = false;
  let gone = new Set(); // the words a hunk took out: a line whose words are the same (a comma, a class) adds none
  const words = (line) => wordsIn(path, line).map((w) => w.trim()).join(" ");
  for (const row of git(cwd, ["diff", "--no-renames", "--no-color", "--no-ext-diff", "--no-prefix", "-U0", from, head]).split("\n")) {
    let m;
    if (row.startsWith("diff --git ")) inHunk = false;
    else if (!inHunk && (m = /^\+\+\+ (.+?)\t?$/.exec(row))) path = m[1];
    else if ((m = /^@@ -\S+ \+(\d+)/.exec(row))) [n, inHunk, gone] = [Number(m[1]), true, new Set()];
    else if (inHunk && row.startsWith("-")) gone.add(words(row.slice(1)));
    else if (inHunk && row.startsWith("+")) {
      if ((!voice.readIn.length || matches(path, voice.readIn)) && !matches(path, voice.notRead) && !path.startsWith("brain/") && !gone.has(words(row.slice(1)))) {
        lines += 1;
        found.push(...judge(voice, path, row.slice(1).replace(/\r$/, ""), n));
      }
      n += 1;
    }
  }
  return { found, lines };
}

export const voiceFiles = (voice, files) => files.flatMap((f) => readFileSync(f, "utf8").split(/\r?\n/).flatMap((line, i) => judge(voice, f, line, i + 1)));
export const sayFound = (f) => `${f.file}:${f.line} «${f.never}»${f.say ? `, say «${f.say}»` : ""}`;

export function main(argv, { cwd = process.cwd(), print = (s) => console.log(s) } = {}) {
  let base = "origin/test";
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--base" && argv[i + 1]) base = argv[++i];
    else if (argv[i].startsWith("--")) throw new Error(`what is «${argv[i]}»? See the first lines of voice.mjs`);
    else files.push(argv[i]);
  }
  git(cwd, ["rev-parse", "--verify", "-q", `${base}^{commit}`]);
  let text = null;
  try {
    text = git(cwd, ["show", `${base}:brain/voice.md`]);
  } catch {
    // no such file there: no list
  }
  const voice = voiceOf(text);
  if (!voice) {
    print(`no list: brain/voice.md on ${base} has no «## Never say» with a table, so no word was judged`);
    return 0;
  }
  const { found, lines } = files.length ? { found: voiceFiles(voice, files), lines: null } : voiceDiff(voice, base, { cwd });
  for (const f of found) print(sayFound(f));
  print(`${found.length} found, with ${voice.words.length} words of the list, in ${lines === null ? `${files.length} file(s)` : `${lines} added line(s)`}`);
  return found.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`voice: it could not run — ${String(e.message).split("\n")[0]}`);
    process.exitCode = 2;
  }
}
