#!/usr/bin/env node
// Hermes installs this folder alone, so what the office needs of the rest of the skill is copied into it:
//   order.mjs   the one order of tasks, the clerk's own (clerk/order.mjs): the dispatcher and the clerk never disagree
//   skill/      what the roles read and run at the line «Skill folder:» of their task (the dispatcher puts it there)
// The files beside this folder are the true ones. After one of them changed:
//
//   node skills/brain/hermes/copies.mjs            write the copies again
//   node skills/brain/hermes/copies.mjs --check    say which are old (exit 1); tests/hermes/copies.test.mjs does the same
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const text = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

/** Each copy, from this folder, and the file of the skill it is a copy of. */
export function copies(skill = join(HERE, "..")) {
  const checks = readdirSync(join(skill, "checks")).filter((f) => f.endsWith(".mjs")).sort();
  return { "order.mjs": "clerk/order.mjs",
    ...Object.fromEntries(["checks.md", "reviewers.md", "map.md", "setup-brain.md", "folder.md", "founding.md", "pages.md", ...checks.map((f) => `checks/${f}`), "hermes/checks.mjs"].map((f) => [`skill/${f}`, f])) };
}
/** What is in skill/, as paths from this folder. */
function there(dir = "skill") {
  return existsSync(join(HERE, dir)) ? readdirSync(join(HERE, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? there(`${dir}/${e.name}`) : [`${dir}/${e.name}`])) : [];
}
/** The copies that are missing, differ, or have no file of the skill any more. */
export function old() {
  const all = copies();
  return [...Object.entries(all).filter(([to, from]) => !existsSync(join(HERE, to)) || text(join(HERE, to)) !== text(join(HERE, "..", from))).map(([to]) => to), ...there().filter((f) => !(f in all))];
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  if (!existsSync(join(HERE, "..", "SKILL.md"))) { console.error("✗ this folder is installed alone: its copies are made in the skill's own repository"); process.exit(2); }
  const list = old();
  if (process.argv.includes("--check")) {
    console.log(list.length ? `old: ${list.join(", ")}\nrun: node skills/brain/hermes/copies.mjs` : "every copy is its file");
    process.exit(list.length ? 1 : 0);
  }
  const all = copies();
  for (const to of list) {
    if (!(to in all)) { rmSync(join(HERE, to)); continue; }
    mkdirSync(dirname(join(HERE, to)), { recursive: true });
    writeFileSync(join(HERE, to), text(join(HERE, "..", all[to])));
  }
  console.log(list.length ? `written: ${list.join(", ")}` : "every copy is its file");
}
