#!/usr/bin/env node
// Cleans a text before it is written where people read it: an issue, a comment, a pull request, a status, a report.
// An address that carries a sign-in or a token becomes <address>, a secret's value becomes <value>; every other word
// stays as it was. It knows the same looks as scan.mjs, so a cleaned text passes the scan. It never prints a value.
//
//   node <skill folder>/checks/clean.mjs <file>…          each file is rewritten in place, and the count is printed
//   node <skill folder>/checks/clean.mjs <file> --out <f>  written to <f> instead («-» as the file reads stdin, and
//                                                          without --out writes the cleaned text to stdout)
//   … --error                   the text is a tool's or a server's words: EVERY address becomes <address> (a link in an
//                               error can be a sign-in by itself), and so do e-mail and machine addresses
//   … --keep <address start>    with --error, leave addresses that begin so (the repository's, the test site's); repeatable
//   … --values NAME,NAME        also take out the values these environment variables hold (8+ chars)
//
// Exit: 0 cleaned (also when nothing had to change) · 2 it could not run.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ADDRESS_PASSWORD, BEARER, findingsIn, JWT, NAMED, PLACEHOLDER, PLAIN_NAME, PRIVATE_KEY, PROVIDER_KEY, REFERENCE, SECRET_NAME, SERVICE_KEY, SETTING, SIGNED_QUERY } from "./scan.mjs";

const ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`«»]+/gi;
// a whole private key, or what is left of one that was cut off
const KEY_BLOCK = new RegExp(`${PRIVATE_KEY.source}(?:[\\s\\S]*?-----END [A-Z0-9 ]*-----|(?:\\s*[A-Za-z0-9+/=]{16,})*)`, "g");
// a link whose path is itself the sign-in: /reset/<long word>, /magic-link/<long word>
const SIGN_IN_PATH = /\/(?:verify|confirm|reset|invite|invitation|magic|magic-link|token|callback|sign-?in|log-?in|auth|unsubscribe)[\w-]*\/[\w.~-]{12,}/i;
const HEADER = /\b((?:proxy-)?authorization|x-api-key|api-key)(["']?\s*:\s*["']?)(?:(?:basic|bearer|token|digest)\s+)?[^\s"'<]{8,}/gi;
const COOKIE = /\b((?:set-)?cookie)(["']?\s*:\s*["']?)[\w.-]+=[^\r\n"'<]+/gi;
const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const MACHINE = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g;

const has = (re, text) => {
  re.lastIndex = 0;
  const yes = re.test(text);
  re.lastIndex = 0;
  return yes;
};

/** Does this address carry a sign-in or a token? */
export function isSigned(address, { values = [] } = {}) {
  if (values.some((v) => v.length >= 8 && address.includes(v))) return true;
  if ([SERVICE_KEY, PROVIDER_KEY, JWT, SIGN_IN_PATH].some((re) => has(re, address))) return true;
  for (const m of address.matchAll(ADDRESS_PASSWORD)) if (!REFERENCE.test(m[1])) return true;
  for (const m of address.matchAll(SIGNED_QUERY)) if (!PLAIN_NAME.test(m[2]) && m[3][0] !== "=" && !REFERENCE.test(m[3]) && !PLACEHOLDER.test(m[3])) return true;
  return false;
}

/** The cleaned text, and how many things were taken out: { text, values, addresses }. */
export function clean(input, { values = [], error = false, keep = [] } = {}) {
  const known = values.filter((v) => typeof v === "string" && v.length >= 8).sort((a, b) => b.length - a.length);
  let taken = 0;
  let addresses = 0;
  const value = () => {
    taken++;
    return "<value>";
  };
  const address = () => {
    addresses++;
    return "<address>";
  };
  let text = String(input ?? "").replace(KEY_BLOCK, value);
  text = text.replace(ADDRESS, (whole) => {
    const end = /[),.;:!?\]]*$/.exec(whole)[0]; // the sentence's own marks after an address
    const at = whole.slice(0, whole.length - end.length);
    const signed = isSigned(at, { values: known }) || isSigned(whole, { values: known });
    return signed || (error && !keep.some((k) => k && at.startsWith(k))) ? `${address()}${end}` : whole;
  });
  for (const v of known) text = text.split(v).reduce((a, b) => `${a}${value()}${b}`);
  for (const re of [SERVICE_KEY, PROVIDER_KEY, JWT]) text = text.replace(re, value);
  text = text.replace(HEADER, (_, name, sep) => `${name}${sep}${value()}`).replace(COOKIE, (_, name, sep) => `${name}${sep}${value()}`);
  text = text.replace(BEARER, () => `Bearer ${value()}`);
  text = text
    .split("\n")
    .map((line) => {
      let l = line;
      const set = SETTING.exec(l);
      if (set && SECRET_NAME.test(set[1]) && !REFERENCE.test(set[2]) && !PLACEHOLDER.test(set[2]) && !/^(["'])\1\s*$/.test(set[2])) {
        l = `${l.slice(0, l.indexOf("=") + 1)}${value()}`;
      }
      l = l.replace(SIGNED_QUERY, (whole, mark, name, v) => (PLAIN_NAME.test(name) || v[0] === "=" || REFERENCE.test(v) || PLACEHOLDER.test(v) ? whole : `${mark}${name}=${value()}`));
      // the last look, as the scan has it: only where the scan would still find one
      if (findingsIn(l, { kind: "words" }).length) {
        l = l.replace(NAMED, (whole, name, quote, v) => (REFERENCE.test(v) || PLACEHOLDER.test(v) || (!quote && !/\d/.test(v)) ? whole : whole.replace(v, () => value())));
      }
      return l;
    })
    .join("\n");
  if (error) text = text.replace(EMAIL, address).replace(MACHINE, address);
  return { text, values: taken, addresses };
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function main(argv, { env = process.env } = {}) {
  const files = [];
  const keep = [];
  let out = null;
  let error = false;
  let names = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out = argv[++i];
    else if (a === "--keep") keep.push(argv[++i]);
    else if (a === "--values") names = argv[++i] ?? "";
    else if (a === "--error") error = true;
    else if (a.startsWith("--")) throw new Error(`what is «${a}»? See the first lines of clean.mjs`);
    else files.push(a);
  }
  if (!files.length) throw new Error("say which file to clean");
  if (files.length > 1 && (out || files.includes("-"))) throw new Error("--out and «-» take one text");
  const values = names.split(",").map((n) => env[n.trim()] ?? "").filter(Boolean);
  for (const file of files) {
    const r = clean(readFileSync(file === "-" ? 0 : file, "utf8"), { values, error, keep });
    const to = out ?? file;
    if (to === "-") process.stdout.write(r.text);
    else writeFileSync(to, r.text);
    console.error(`clean: ${file === "-" ? "the text" : file}: ${r.values} value(s) and ${r.addresses} address(es) taken out${to === file ? "" : `, written to ${to}`}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`clean: it could not run — ${e.message}`);
    process.exitCode = 2;
  }
}
