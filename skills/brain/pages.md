# The `/brain` route and its pages

Read by the master (SKILL.md) when it lays down the pages.

### 5.1 Where the page bundle comes from

The pages are one prebuilt bundle, `brain-ui/`. It has no framework dependency and no packages:
- `index.html`;
- `brain.js` (the pages, in the browser);
- `brain.css`;
- `words.json` (every word, every language: no word is written into a page);
- `brain.mjs` (the program run in Node: `generate`, `check`, `done`, `shots`);
- `VERSION`.

The bundle ships beside this file: the folder `brain-ui/` next to this `SKILL.md` (installed with it by `npx skills add HaithamAlduais/brain-office-skills`). Copy it from there:

```sh
S=<the folder this SKILL.md is in>          # for example .claude/skills/brain or .agents/skills/brain
cat "$S/brain-ui/VERSION"                    # must print 0.3.4
mkdir -p brain-ui && cp "$S"/brain-ui/{index.html,brain.js,brain.css,words.json,brain.mjs,VERSION} brain-ui/
```

If this file was read without its folder, take the bundle from the public repository instead:

```sh
B=$(mktemp -d)
git clone --depth 1 https://github.com/HaithamAlduais/brain-office-skills.git "$B"
cat "$B/skills/brain/brain-ui/VERSION"       # must print 0.3.3
mkdir -p brain-ui && cp "$B"/skills/brain/brain-ui/{index.html,brain.js,brain.css,words.json,brain.mjs,VERSION} brain-ui/
```

- **Keep the bundle out of the project's own lint and format checks:** add `brain-ui/**` to the linter's ignores (for ESLint's flat config, an `ignores` entry; else `.eslintignore`) and to the formatter's. It is prebuilt code with its own rules, and it fails a product's stricter ones.
- **Never edit the bundle in the product.** A newer bundle comes as a newer version of this skill; the product takes it by a pull request that changes `brain-ui/` only. Say the old and new `VERSION`.
- **When the session can reach neither** (no network, no access: `git clone` fails or asks for a sign-in):
  1. Say so plainly.
  2. Lay down everything else: Steps 3 and 4, the route file below, the build lines.
  3. Leave `brain-ui/` out, and write in the pull request: «The bundle is missing: take brain-ui/ (0.3.4) from https://github.com/HaithamAlduais/brain-office-skills, folder skills/brain/brain-ui, before /brain can serve.»
  4. **Never write a bundle from memory.** Until it is there, `/brain` answers «Not found», and the map is not made.

### 5.2 The pages' data, and the map

- `node brain-ui/brain.mjs generate` writes `brain/map.json` (committed).
- `node brain-ui/brain.mjs generate --data` also writes the pages' data into `<app>/.brain/data/`. The data is written only where `/brain` is on, and taken away otherwise.
- `<app>/.brain/.gitignore` holds exactly:
  ```
  # the Brain's pages' data, made at each build: never committed
  *
  !.gitignore
  ```
- **What the generator reads, and what it says:**
  - It reads Next's `app/` folder or React Router's `<Route path=… element=…>`.
  - It does not read Vue, Svelte or Flutter. For those it says `notRead`: ask the person for the router's file, and never guess a route.
- **It runs your code only if the project has readers.** It runs none of the project's code unless the project has `brain/readers/`. If it does, run `generate` only after the person trusts that code, and say so.
- `node brain-ui/brain.mjs check` prints one line, `office/brain: passed` or `office/brain: failed <why>`. Add it to the project's checks command.

### 5.3 The route, per framework

**Next.js, App Router** (the one adapter written today). It lives at `<app>/app/brain/[[...slug]]/route.ts`, or under `src/app/` when the app uses `src/`. Write this file. Replace `{{UP}}` with the path from the app's folder up to the repository's root (`.` when the app is the root, `../..` for `apps/web`), and `{{APP}}` with the app's folder from the root (`.` for the root).

```ts
// /brain and every page under it: the Brain's bundle, served as its own document (brain-ui/index.html), so neither
// the product's styles nor the bundle's meet. Beside it, from the same route:
//   /brain/ui/<file>           the bundle's script, style and words
//   /brain/data/<name>.json    the pages' data, written by `node brain-ui/brain.mjs generate --data` before the build
//   /brain/files/<path>        a picture: brain/shots/*.png, brain/orders/<n>/[v<k>/][pictures/]*.png
//   /brain/version.json        the commit this site serves, for programs
// Served on a developer's machine, and on a production build only where BRAIN_ROUTE is 1 (the test site sets it;
// the live site does not). Everywhere else every address answers 404.
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

export const dynamic = "force-dynamic";

const repoDir = (): string => resolve(/* turbopackIgnore: true */ process.env.BRAIN_REPO_DIR || join(/* turbopackIgnore: true */ process.cwd(), "{{UP}}"));
const on = (): boolean => process.env.BRAIN_ROUTE === "1" || process.env.NODE_ENV !== "production";

const UI: Record<string, string> = { "brain.js": "text/javascript; charset=utf-8", "brain.css": "text/css; charset=utf-8", "words.json": "application/json; charset=utf-8" };
const PICTURE = /^(shots\/[\w.-]+|orders\/\d+\/(?:v\d+\/)?(?:pictures\/)?[\w.-]+)\.(png|jpg)$/;
const SAVED_PAGE = /^orders\/\d+\/(?:v\d+\/)?[\w.-]+\.html$/;
const headers = (type: string) => ({ "content-type": type, "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" });
const notFound = () => new Response("Not found", { status: 404, headers: headers("text/plain; charset=utf-8") });

function inside(root: string, rel: string): string | null {
  const full = resolve(root, rel);
  const back = relative(root, full);
  return back.startsWith("..") || isAbsolute(back) ? null : full;
}

// No part of the way from the repository's root may be a link, and the real path must stay inside the root's.
async function real(full: string): Promise<string | null> {
  const top = repoDir();
  const rel = relative(top, full);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  let at = top;
  for (const part of rel.split(sep)) {
    at = join(at, part);
    if ((await lstat(at)).isSymbolicLink()) return null;
  }
  const [r, rt] = await Promise.all([realpath(full), realpath(top)]);
  const back = relative(rt, r);
  return back.startsWith("..") || isAbsolute(back) ? null : r;
}

async function file(full: string | null, type: string, extra: Record<string, string> = {}): Promise<Response> {
  if (!full) return notFound();
  try {
    const safe = await real(full);
    if (!safe) return notFound();
    return new Response(new Uint8Array(await readFile(safe)), { headers: { ...headers(type), ...extra } });
  } catch {
    return notFound();
  }
}

export async function GET(request: Request, context: { params: Promise<{ slug?: string[] }> }): Promise<Response> {
  if (!on()) return notFound();
  const { slug = [] } = await context.params;
  if (slug.some((s) => s === "." || s === ".." || s.includes("/") || s.includes("\\"))) return notFound();
  const [head, ...rest] = slug;
  const tail = rest.join("/");
  const root = repoDir();
  const data = join(root, "{{APP}}", ".brain", "data");
  if (head === "ui") return UI[tail] ? file(inside(join(root, "brain-ui"), tail), UI[tail]) : notFound();
  if (head === "data") return /^[\w-]+\.json$/.test(tail) ? file(inside(data, tail), "application/json; charset=utf-8") : notFound();
  if (head === "files" && SAVED_PAGE.test(tail))
    return file(inside(join(root, "brain"), tail), "text/html; charset=utf-8", { "content-security-policy": "sandbox allow-scripts" });
  if (head === "files") return PICTURE.test(tail) ? file(inside(join(root, "brain"), tail), tail.endsWith(".jpg") ? "image/jpeg" : "image/png") : notFound();
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  if ((head === "version.json" && !rest.length) || (head === "version" && !rest.length && wantsJson)) return file(inside(data, "version.json"), "application/json; charset=utf-8");
  return file(join(root, "brain-ui", "index.html"), "text/html; charset=utf-8");
}
```

**Other frameworks:**
- **Vite with React Router:** serve `/brain/*` with `brain-ui/index.html` as the fallback, and the same `ui/`, `data/`, `files/` and `version.json` paths, from a small server route. Write it to the same rules (no link, nothing outside the root, 404 when off), and say «written by hand, not by an adapter».
- **Any other framework:** say «no adapter yet». Ask the person for the router's file, and write the route only after they confirm the place. Never guess.
- **A product's own, more specific route under `/brain`** wins over the catch-all.

### 5.4 The build lines (the person's own files: say each line, add it on their word)

1. **`package.json`** of the app: run the generator before the build, and the guard after it:
   ```json
   "prebuild": "node {{UP}}/brain-ui/brain.mjs generate"
   ```
   and after the build, the guard (item 4):
   ```json
   "postbuild": "node {{UP}}/brain/guard.mjs ."
   ```
   If the project already has a build script that chains steps, put both in it instead: `node {{UP}}/brain-ui/brain.mjs generate && next build && node {{UP}}/brain/guard.mjs .`.
2. **`next.config`:** for a hosted test site, trace the Brain's files into the route, **on Brain builds only**:
   ```js
   ...(brainOn ? { outputFileTracingIncludes: { "/brain/**": [
     "{{UP}}/brain-ui/*", "./.brain/data/*", "{{UP}}/brain/shots/*", "{{UP}}/brain/orders/**/*" ] } } : {}),
   ```
   - **The key is `"/brain/**"`.** Under Turbopack, the route's exact name (`/brain/[[...slug]]`) traced nothing, and every page answered «Not found» on the hosted site while a local server worked.
3. **The switch, `brainOn`:** one function the config, the generator and the guard all read:
   ```js
   function brainRouteOn(env = process.env) {
     if (env.VERCEL_ENV === "production") return false;     // or the host's own «this is live» flag
     if (env.BRAIN_ROUTE === "0") return false;
     if (env.BRAIN_ROUTE === "1") return true;
     return env.VERCEL_ENV === "preview";                    // the host's preview = the test site
   }
   ```
   - The config passes the answer into the build as `env: { BRAIN_ROUTE: brainRouteOn(process.env) ? "1" : "0" }`.
   - On the hosting, set `BRAIN_ROUTE=1` on the test site only, never on the live one.
4. **The build guard,** a small script run after the build. It does two things:
   - **It fails a build without the Brain that still holds the pages' data.** When `brainRouteOn` is off and `<app>/.brain/data/` exists, the build fails with «brain guard: this build has no Brain but .brain/data exists». So the data can never ship to the live site by mistake.
   - **On a Brain build, it warns, by name, when the route's trace lacks the bundle's files.** It reads the trace file, `<app>/.next/server/app/brain/[[...slug]]/route.js.nft.json`, and checks for `brain-ui/index.html`, `brain.js`, `brain.css` and `words.json`. A failed test-site build would hold back everyone's change, so this part is a warning only, never a failure. The look at the served site is the proof.

   Write it as `brain/guard.mjs`, exactly this text. Keep its switch the same as `brainRouteOn` in item 3; if the host's «live» flag is not `VERCEL_ENV`, change both together:
   ```js
   // The Brain's build guard: run after the app's build, from the app's folder: node <root>/brain/guard.mjs .
   // A build without the Brain that holds the pages' data fails; a Brain build whose /brain trace lacks the bundle warns.
   import { existsSync, readFileSync } from "node:fs";
   import { join, resolve } from "node:path";

   function brainRouteOn(env = process.env) {
     if (env.VERCEL_ENV === "production") return false;
     if (env.BRAIN_ROUTE === "0") return false;
     if (env.BRAIN_ROUTE === "1") return true;
     return env.VERCEL_ENV === "preview";
   }

   const app = resolve(process.argv[2] ?? ".");
   const data = join(app, ".brain", "data");
   if (!brainRouteOn()) {
     if (existsSync(data)) {
       console.error("brain guard: this build has no Brain but .brain/data exists: run the generator without BRAIN_ROUTE=1, then build again");
       process.exit(1);
     }
     console.log("brain guard: no Brain in this build, and no pages' data");
     process.exit(0);
   }
   const trace = join(app, ".next", "server", "app", "brain", "[[...slug]]", "route.js.nft.json");
   if (!existsSync(trace)) {
     console.warn("brain guard: warning: no trace of the /brain route was found; look at <test site>/brain after the deploy");
     process.exit(0);
   }
   const files = (JSON.parse(readFileSync(trace, "utf8")).files ?? []).map((f) => String(f).split("\\").join("/"));
   const must = ["brain-ui/index.html", "brain-ui/brain.js", "brain-ui/brain.css", "brain-ui/words.json"];
   const missing = must.filter((m) => !files.some((f) => f.endsWith(m)));
   if (missing.length) console.warn(`brain guard: warning: the /brain route's trace lacks ${missing.join(", ")}: add them to outputFileTracingIncludes (item 2)`);
   else console.log("brain guard: the /brain route's trace holds the bundle");
   ```

### 5.5 What the pages show (all read from `brain/` and the data; nothing is stored by the pages)

| Page | Shows |
|---|---|
| `/brain` | what needs a person (`needs-human` and `ready` issues, theirs first, oldest wait first); the milestones; the count of open orders per stage; the journeys to decide |
| `/brain/map` | one lane per role, the screens as frames with their pictures, the known arrows; sketch lanes under «Proposed»; filters in the address (`role=`, `flow=`, `stage=`, `module=`, `device=`, `order=`, `lang=`, `view=today\|decided\|difference`) |
| `/brain/screens`, `/brain/screens/<id>` | the screens' pictures by module; one screen with its layers (live, on test, proposed, archive) and tabs |
| `/brain/orders/<n>` | one sketch: Before · After · Side by side, state, device (Desktop 1280 · Phone 390), language, version; the numbered changes; the three lists; Accept and Send to chat |
| `/brain/issues` | the office's orders as a list, in order, or by screen |
| `/brain/journeys`, `/brain/roles`, `/brain/rules`, `/brain/decisions`, `/brain/db`, `/brain/api`, `/brain/structure`, `/brain/designsystem`, `/brain/checks`, `/brain/memory`, `/brain/goals`, `/brain/md`, `/brain/test-site` | each file of `brain/` as a page |
| `/brain/version`, `/brain/version.json` | `{"sha","branch","release","built"}`: the commit this site serves |

- Every page works at 390 and 1280, in each language, right to left for Arabic, and in light and dark.
- **Where a page cannot do a thing, it says what to say in the chat instead.** For example, «To accept it, say "accept #47" in your chat».
- The pages have no sign-in, no store, no percentage of done, and no place on the live site.

### 5.7 The screens' names, samples and pictures

**`brain/screens.json`** holds what the code cannot say about a screen, by the screen's id in `brain/map.json`. Every part is optional but the names:

```json
{
  "books": { "names": { "en": "Books", "ar": "الكتب" } },
  "booksId": {
    "names": { "en": "One book", "ar": "كتاب" },
    "sample": { "id": "a-made-up-book" },
    "states": [
      { "id": "loans", "en": "Its loans", "ar": "إعاراته", "query": "tab=loans" },
      { "id": "lend", "en": "Lend it", "ar": "أعره", "press": { "en": "Lend", "ar": "أعر" } }
    ]
  },
  "start": { "names": { "en": "Start", "ar": "البداية" }, "lands": "/books" },
  "pay": { "names": { "en": "Pay", "ar": "ادفع" }, "waits": { "en": "a test card at the payment provider", "ar": "بطاقة تجريبية عند مزوّد الدفع" } }
}
```

- **`names`:** what the person calls the screen, in each language the product speaks.
- **`sample`:** a value for each parameter of its path (`/books/[id]`), from a **made-up record of the test site**. A value that opens something by itself (a signed link, an invitation) is never written here: the sign-in reader gives it at run time (`samples`, below), and no record or line holds it.
- **`sampleFor`:** the same, for a role that cannot see that record: `{ "librarian": { "id": "another-made-up-book" } }`. Look at each role's picture once: «not found» is a picture of the wrong record.
- **`states`:** a tab or a dialog worth its own picture. `query` opens it by the address; `press` presses the button with exactly these words. A state with neither is only listed.
- **`lands`:** the page it is meant to open, when it always goes on to another. Any other page it lands on is not its picture, and is said.
- **`widths`:** `[390]` for a page only a phone shows (a «More» page the desktop's menu replaces), `[1280]` for one only a desktop shows. Say it only when the code says it.
- **`waits`:** what only a person can give before it can be taken.

**The language,** in `brain/office.json`: `"languages": ["en", "ar"]`, the first one the product opens in, and how a browser asks for another: `"langCookie": "<the cookie's name>"` or `"langStorage": "<the key in the browser's own storage>"`. Read it from the product's code. Without it only the first language can be taken, and the program says so for every other.

**The sign-in,** `brain/readers/signin.mjs`. The capture needs it even where the product has no sign-in, because it says which words may be shown:

```js
// How the capture signs in on the test site, and what a picture may show.
// Every text that is not the product's own word or its made-up data is covered before the picture is taken.
export const madeUp = {
  words: ["app/"],            // the files that hold the product's own words; a folder ends in "/"
  data: ["tests/seed.sql"],   // the files that hold its made-up test data
  code: [/^src\/.*\.tsx?$/], // code whose own sentences may be shown, each only whole (a help page, a list of questions)
  figures: false,             // cover every number too (sales, balances): leave it out where the numbers are made up
};
export const format = "jpeg"; // or "png"
/** Signs this browser in as a role on the test site. «public» stays signed out. */
export default async function signIn(context, base, role) {
  if (role === "public") return;
  const page = await context.newPage();
  // the test sign-in's value is read here by its NAME (process.env.<NAME>), never written in this file
  await page.goto(`${base}/<test sign-in>?as=${encodeURIComponent(role)}`);
  await page.close();
}
// Optional: prepare(context, base) for the hosting's own sign-in · secrets() the values no error may carry ·
// noRole = true where it can sign in a person who has no role yet ·
// samples(root) => ({ "<screen id>": { "<parameter>": "<value>" } }) for values that must not be written
```

**Take them:**

```sh
node brain-ui/brain.mjs shots --site               # every screen, from the test site (needs Playwright in the product)
node brain-ui/brain.mjs shots --site --missing     # only those with no picture
node brain-ui/brain.mjs shots --site books booksId # only these, after an order that touched them
node brain-ui/brain.mjs done                       # the count, each gap with its reason; refuses under 80 %
```

- Without `--site` it takes them from the built product on this machine.
- **Look at the pictures before you commit them:** no real person's name, figure or face may be left uncovered.
- Commit `brain/shots/` alone, on a branch of its own, by a pull request into the test branch. `brain/shots/missed.json` goes with it: the map reads each tile's reason there.

### 5.6 The faults met, and their mends (each is already in the bundle and route above: keep them)

| Fault | Its mend |
|---|---|
| Every page answered «Not found» on the hosted test site, while every test and a local server passed. The build traced none of the route's files | the tracing key `"/brain/**"` (5.4); the guard's trace warning; and **the route is proven on the served site after the merge** — open `<test site>/brain`, `/brain/map` and one order there — never by a local build or a local server |
| The route could serve a file through a link out of the repository | every part of the path is read with `lstat` and refused if it is a link; the real path must stay inside the root's real path. A pull request that adds a link (mode `120000` in `git diff --raw`) is never merged |
| On a phone, an order's marks and its picture did not fit, and the change sat below the fold | the marks stand beside the picture from 900px up and fold into one line on a phone. The marks' list stands above the picture, so the change shows without scrolling |
| An order's page opened on «[object Object]» and «No picture» | a `{en, ar}` title is shown in the page's language; the page opens on a screen that has pictures; a change's pictures are named by the real screen's id from the map |
| «Accept shows here when the issues are read» read as a fault of the page | the page says what to say in the chat instead |
| A sketch's saved page could run its scripts with the site's origin | the saved page is served with `content-security-policy: sandbox allow-scripts`, by one rule shared with the bundle: `orders/<n>/[v<k>/]<name>.html` |
| An order's pictures in a comment broke after the merge | link pictures by the sketch's **commit**, never its branch (the branch is deleted at the merge) |
| Pictures carried a development server's badge, and a stray `AGENTS.md` appeared in the app's folder | snapshots come from the test site or a built and started product, never a development server; commit only the files you named |
| The map was not the product: half its pictures missing in one language, tiles blank, ids or a module's name for names, a live page of another role drawn over a picture, a new screen's sketch nowhere, every order «proposed» | every tile has a picture or its reason; both languages; names in `brain/screens.json`; live pages only when asked for; every sketch has its lane and its title; the stage from `order.json`; and one owner for the capture, the master (`map.md`) |
| A picture of the home page stood for a screen that had sent the capture there | a page that opened another page is no picture of it: not kept, not counted, and the tile says where it went (`lands` where that is meant) |
| The live site could have shipped the pages' data | the data folder is `<app>/.brain/data/` (never under the static folder, never committed), and the guard fails a non-Brain build that holds it |
| The hosted test site's own sign-in broke the test sign-in's call to the database | pass the host's bypass as its cookie, not as a header on every request |

