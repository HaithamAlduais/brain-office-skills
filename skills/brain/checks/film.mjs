#!/usr/bin/env node
// The film of an order: its accepted checks, walked in a real browser on a running product, recorded by Playwright's own
// recordVideo, once at 390x844 and once at 1280x900. Run it in the product's repository.
//
//   node <skill folder>/checks/film.mjs --site <address> --steps <steps.mjs> --out <folder> [options]
//
//   --site <address>   the test site, or the product started on this machine. Never the live site
//   --steps <file>     export default [{ say: "A reader lends a book", do: async (page, { site, width, lang }) => { … } }, …]
//                      one step for each accepted check; `do` ends by seeing the result (page.getByText(…).waitFor())
//   --out <folder>     where the films go: outside the repository, because a film is never committed
//   --name <name>      the films' first word (default «film»): order-12 gives order-12.390.webm
//   --role <role>      sign in as it first, by the product's own brain/readers/signin.mjs (pages.md, 5.7)
//   --lang <language>  by the cookie or the storage key that brain/office.json names (langCookie, langStorage)
//   --commit <sha>     first wait until the site's /brain/version.json names a commit that contains this one
//   --wait <minutes>   how long to wait for that (default 15), then give up
//   --minutes <n>      how long one film may take (default 5), then it ends there
//
// Playwright is the product's own, or the one in a folder that NODE_PATH names. A step that fails ends its film: the
// film is kept, and the failure is said. Beside the films, <name>.md says each step, its time in the film and its result.
//
// Exit: 0 both films, every step seen · 1 filmed, and a step failed · 2 called wrongly · 3 no film, with the reason.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { clean } from "./clean.mjs";

const SIZES = { 390: { width: 390, height: 844 }, 1280: { width: 1280, height: 900 } };
class NoFilm extends Error {}

export function parse(argv) {
  const o = { site: null, steps: null, out: null, name: "film", role: null, lang: null, commit: null, wait: 15, minutes: 5 };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, "");
    if (!argv[i].startsWith("--") || !(k in o)) throw new Error(`what is «${argv[i]}»? See the first lines of film.mjs`);
    if (argv[i + 1] === undefined) throw new Error(`--${k} wants a value`);
    o[k] = ["wait", "minutes"].includes(k) ? Number(argv[i + 1]) : argv[i + 1];
  }
  for (const k of ["site", "steps", "out"]) if (!o[k]) throw new Error(`--${k} is needed`);
  if (!/^[\w.-]+$/.test(o.name)) throw new Error("--name has letters, digits, «.», «_» and «-» only");
  if (!(o.wait >= 0) || !(o.minutes > 0)) throw new Error("--wait and --minutes want a number");
  o.site = o.site.replace(/\/+$/, "");
  return o;
}

const jsonOf = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
};

function playwright(root, app) {
  for (const from of [join(root, app, "package.json"), join(root, "package.json")])
    for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
      try {
        return createRequire(from)(name);
      } catch {
        // the next place
      }
    }
  throw new NoFilm("no Playwright here: not in the product, and in no folder that NODE_PATH names");
}

/** Does the commit the site serves contain the wanted one? */
function contains(root, wanted, served) {
  if (!/^[0-9a-f]{7,40}$/i.test(served)) return false;
  const ask = () => {
    execFileSync("git", ["merge-base", "--is-ancestor", wanted, served], { cwd: root, stdio: "ignore" });
    return true;
  };
  try {
    return ask();
  } catch {
    try {
      execFileSync("git", ["fetch", "--quiet", "origin"], { cwd: root, stdio: "ignore" });
      return ask();
    } catch {
      return false;
    }
  }
}

async function served(context, o, root, print) {
  const until = Date.now() + o.wait * 60_000;
  for (;;) {
    const answer = await context.request.get(`${o.site}/brain/version.json`).catch(() => null);
    const sha = answer?.ok() ? String((await answer.json().catch(() => ({}))).sha ?? "") : "";
    if (contains(root, o.commit, sha)) return;
    if (Date.now() >= until) throw new NoFilm(`the site did not serve ${o.commit.slice(0, 7)} in ${o.wait} minutes (it serves ${/^[0-9a-f]+$/i.test(sha) ? sha.slice(0, 7) : "no commit it names"})`);
    print(`waiting for the site to serve ${o.commit.slice(0, 7)}`);
    await new Promise((ok) => setTimeout(ok, Math.min(15_000, until - Date.now())));
  }
}

const clock = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

async function film(browser, width, steps, o, { how, cookie, storage, say }) {
  const raw = mkdtempSync(join(tmpdir(), "office-film-"));
  const file = join(o.out, `${o.name}.${width}.webm`);
  const rows = [];
  const context = await browser.newContext({ viewport: SIZES[width], deviceScaleFactor: 1, recordVideo: { dir: raw, size: SIZES[width] } });
  let late = null;
  let over = false;
  try {
    await how.prepare?.(context, o.site);
    if (cookie && o.lang) await context.addCookies([{ name: cookie, value: o.lang, url: o.site }]);
    if (storage && o.lang) await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [storage, o.lang]);
    // the sign-in's own page has a recording of its own, which is never kept
    if (o.role) await how.default(context, o.site, o.role);
    const page = await context.newPage();
    const from = Date.now();
    page.setDefaultTimeout(15_000);
    late = setTimeout(() => {
      over = true;
      context.close().catch(() => {});
    }, o.minutes * 60_000);
    for (const step of steps) {
      const at = clock(Date.now() - from);
      try {
        await step.do(page, { site: o.site, width, lang: o.lang });
        await page.waitForTimeout(900); // a person's eyes need a moment on the result
        rows.push({ at, say: step.say, result: "seen" });
      } catch (e) {
        rows.push({ at, say: step.say, result: `FAILED: ${over ? `the film was stopped after ${o.minutes} minutes` : say(e)}` });
        break;
      }
    }
    for (const step of steps.slice(rows.length)) rows.push({ at: "-", say: step.say, result: "not reached" });
    const video = page.video();
    await context.close();
    await video.saveAs(file);
    return { width, file, rows };
  } finally {
    clearTimeout(late);
    await context.close().catch(() => {});
    rmSync(raw, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

export async function main(argv, { cwd = process.cwd(), print = (s) => console.log(s) } = {}) {
  const o = parse(argv);
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" }).trim();
  o.out = resolve(cwd, o.out);
  mkdirSync(o.out, { recursive: true });
  const within = relative(realpathSync(root), realpathSync(o.out));
  if (!within.startsWith("..") && !isAbsolute(within)) throw new Error("--out is inside the repository: a film is never committed, so give a folder outside it");
  const steps = (await import(pathToFileURL(resolve(cwd, o.steps)).href)).default;
  if (!Array.isArray(steps) || !steps.length || steps.some((s) => typeof s?.say !== "string" || typeof s?.do !== "function")) throw new Error("--steps: its default export is a list of { say, do }, one for each accepted check");
  const office = jsonOf(join(root, "brain", "office.json"));
  const reader = join(root, "brain", "readers", "signin.mjs");
  const how = existsSync(reader) ? await import(pathToFileURL(reader).href) : {};
  if (o.role && !how.default) throw new Error("--role needs brain/readers/signin.mjs, which says how to sign in");
  if (o.lang && !office.langCookie && !office.langStorage) throw new Error("--lang needs langCookie or langStorage in brain/office.json");
  // an error's words, with no address and none of the values the reader holds
  const held = ((await how.secrets?.()) ?? []).map(String).filter(Boolean);
  const say = (e) => clean(held.reduce((s, v) => s.split(v).join("<value>"), String(e?.message ?? e)), { error: true }).text.split("\n")[0].slice(0, 200);
  let browser;
  try {
    const { chromium } = playwright(root, office.app ?? ".");
    browser = await chromium.launch().catch((e) => {
      throw new NoFilm(`no browser starts here: ${say(e)}`);
    });
    if (o.commit) {
      const context = await browser.newContext();
      await how.prepare?.(context, o.site);
      await served(context, o, root, print);
      await context.close();
    }
    const films = [];
    for (const width of [390, 1280]) {
      films.push(await film(browser, width, steps, o, { how, cookie: office.langCookie, storage: office.langStorage, say }).catch((e) => {
        throw new NoFilm(`at ${width}: ${say(e)}`);
      }));
    }
    const text = [`# ${o.name}`, "", ...films.flatMap((f) => [`## ${f.width}: ${o.name}.${f.width}.webm`, "", "| At | Step | Result |", "|---|---|---|", ...f.rows.map((r) => `| ${r.at} | ${r.say} | ${r.result.replaceAll("|", "/")} |`), ""])].join("\n");
    writeFileSync(join(o.out, `${o.name}.md`), text);
    print(text);
    return films.every((f) => f.rows.every((r) => r.result === "seen")) ? 0 : 1;
  } catch (e) {
    if (!(e instanceof NoFilm)) throw e;
    print(`film not made: ${e.message}`);
    return 3;
  } finally {
    await browser?.close().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (e) => {
      console.error(`film: it could not run — ${clean(String(e.message), { error: true }).text}`);
      process.exitCode = 2;
    },
  );
}
