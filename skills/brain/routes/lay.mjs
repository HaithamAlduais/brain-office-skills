// Lays the /brain routes down in a Next.js app (App Router), each filled for where this app stands:
//   node <this folder>/lay.mjs [--kit <import or file>] [--again]      run in the product's repository
// It writes, under <app>/app/brain/ (or <app>/src/app/brain/):
//   shared.ts · [[...slug]]/route.ts · api/issues/route.ts · orders/[n]/sketch/page.tsx
//   designsystem/live/page.tsx, only with --kit, or where brain/design.md names the kit («Kit index: `path`»)
// and brain/design.samples.json and brain/orders/_form/ where they are missing, because the build reads both.
// A file that is there and differs is the product's own: it is left, and said. --again writes it anew.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "next");
/** Each template and the place it goes to, from the app's router folder. */
export const ROUTES = {
  "shared.ts": "brain/shared.ts",
  "pages.route.ts": "brain/[[...slug]]/route.ts",
  "issues.route.ts": "brain/api/issues/route.ts",
  "sketch.page.tsx": "brain/orders/[n]/sketch/page.tsx",
  "live.page.tsx": "brain/designsystem/live/page.tsx",
};
const text = (p) => (existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n/g, "\n") : null);
const way = (from, to) => {
  const r = posix.relative(from, to) || ".";
  return r.startsWith(".") ? r : `./${r}`;
};

/** A template filled for a file at `at` (a path from the root) of the app at `app` ("." for the root). */
export function fill(template, { app, at, kit = "" }) {
  return template
    .replaceAll("{{UP}}", posix.relative(app === "." ? "" : app, "") || ".")
    .replaceAll("{{APP}}", app)
    .replaceAll("{{BRAIN}}", way(posix.dirname(at), "brain"))
    .replaceAll("{{KIT}}", kit);
}

/** No part of the way from the root may be a link: nothing is written through one. */
function refuseLinks(root, rel) {
  let at = root;
  for (const part of rel.split("/")) {
    at = join(at, part);
    if (existsSync(at) && lstatSync(at).isSymbolicLink()) throw new Error(`refused: ${relative(root, at).split(sep).join("/")} is a link`);
  }
}

export function lay(root, { kit = "", again = false } = {}) {
  let office = {};
  try {
    office = JSON.parse(text(join(root, "brain", "office.json")) ?? "{}");
  } catch {
    throw new Error("brain/office.json could not be read: write it first (setup-brain.md, 4.1)");
  }
  const app = posix.normalize(String(office.app ?? ".").replaceAll("\\", "/")).replace(/\/+$/, "") || ".";
  if (app.startsWith("..") || app.startsWith("/") || /^[A-Za-z]:/.test(app)) throw new Error(`brain/office.json: the app's folder ${app} is outside the repository`);
  const under = (p) => (app === "." ? p : `${app}/${p}`);
  const router = [under("app"), under("src/app")].find((p) => existsSync(join(root, p)));
  if (!router) throw new Error(`no App Router here: neither ${under("app")}/ nor ${under("src/app")}/ is there (for another framework, pages.md 5.3 says what each route must do)`);
  const index = kit || (/Kit index:\s*`([^`]+)`/.exec(text(join(root, "brain", "design.md")) ?? "")?.[1] ?? "");
  const said = [];
  const write = (rel, body, own = false) => {
    const full = join(root, rel);
    refuseLinks(root, rel);
    const there = text(full);
    if (there === body) said.push(`same     ${rel}`);
    else if (there !== null && (own || !again)) said.push(own ? `kept     ${rel}` : `kept     ${rel} (it differs from the template: compare it, or run again with --again)`);
    else {
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, body);
      said.push(`${there === null ? "written " : "replaced"} ${rel}`);
    }
  };
  for (const [from, to] of Object.entries(ROUTES)) {
    const at = `${router}/${to}`;
    if (from === "live.page.tsx" && !index) {
      said.push(`not laid ${at}: no kit is named. Name it in brain/design.md («Kit index: \`path\`»), or pass --kit, and run this again`);
      continue;
    }
    // a file of the repository is imported by its way from the page; anything else is an import the product already uses
    const file = index && existsSync(join(root, index)) ? way(posix.dirname(at), index.replace(/\.(tsx?|jsx?)$/, "")) : index;
    write(at, fill(text(join(HERE, from)), { app, at, kit: file }));
  }
  if (index) write("brain/design.samples.json", "[]\n", true);
  // the form of a sketch, to copy into an order's folder; and the one file the sketch route's import finds where no order
  // has such a sketch, without which the build fails
  for (const f of ["sketch.tsx", "data.json"]) write(`brain/orders/_form/${f}`, text(join(HERE, "form", f)), true);
  return said;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--kit");
  try {
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
    for (const l of lay(root, { kit: at < 0 ? "" : (args[at + 1] ?? ""), again: args.includes("--again") })) console.log(l);
  } catch (e) {
    console.error(`brain routes: ${e.message}`);
    process.exitCode = 1;
  }
}
