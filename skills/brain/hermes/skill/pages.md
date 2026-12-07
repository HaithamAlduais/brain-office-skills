# The `/brain` route and its pages

Read by the master (SKILL.md) when it lays down the pages.

### 5.1 Where the page bundle comes from

The pages are one prebuilt bundle, `brain-ui/`. It has no framework dependency and no packages:
- `index.html`;
- `brain.js` (the pages, in the browser);
- `brain.css`;
- `words.json` (every word, every language: no word is written into a page);
- `brain.mjs` (the program run in Node: `generate`, `check`, `done`, `shots`, `snap`, `sketch`, `memory`);
- `VERSION`.

The bundle ships beside this file: the folder `brain-ui/` next to this `SKILL.md` (installed with it by `npx skills add HaithamAlduais/brain-office-skills`). Copy it from there:

```sh
S=<the folder this SKILL.md is in>          # for example .claude/skills/brain or .agents/skills/brain
cat "$S/brain-ui/VERSION"                    # must print 0.5.4
mkdir -p brain-ui && cp "$S"/brain-ui/{index.html,brain.js,brain.css,words.json,brain.mjs,VERSION} brain-ui/
```

If this file was read without its folder, take the bundle from the public repository instead:

```sh
B=$(mktemp -d)
git clone --depth 1 https://github.com/HaithamAlduais/brain-office-skills.git "$B"
cat "$B/skills/brain/brain-ui/VERSION"       # must print 0.5.4
mkdir -p brain-ui && cp "$B"/skills/brain/brain-ui/{index.html,brain.js,brain.css,words.json,brain.mjs,VERSION} brain-ui/
```

- **Keep the bundle out of the project's own lint and format checks:** add `brain-ui/**`, and the skill's own folder where it is committed (`.agents/**`, `.claude/**`), to the linter's ignores (for ESLint's flat config, an `ignores` entry; else `.eslintignore`) and to the formatter's. It is prebuilt code with its own rules, and it fails a product's stricter ones.
- **Never edit the bundle in the product.** A newer bundle comes as a newer version of this skill, and the product takes it by 5.11. **Compare the two at the start of a sitting:** `cat brain-ui/VERSION "$S/brain-ui/VERSION"`. When they differ, say both, and offer 5.11 once.
- **When the session can reach neither** (no network, no access: `git clone` fails or asks for a sign-in):
  1. Say so plainly.
  2. Lay down everything else: Steps 3 and 4, the routes (5.3), the build lines.
  3. Leave `brain-ui/` out, and write in the pull request: «The bundle is missing: take brain-ui/ (0.5.4) from https://github.com/HaithamAlduais/brain-office-skills, folder skills/brain/brain-ui, before /brain can serve.»
  4. **Never write a bundle from memory.** Until it is there, `/brain` answers «Not found», and the map is not made. The same holds for the routes' templates: without `routes/`, write no route.

### 5.2 The pages' data, and the map

- `node brain-ui/brain.mjs generate` writes `brain/map.json` (committed).
- `node brain-ui/brain.mjs generate --data` also writes the pages' data into `<app>/.brain/data/`. The data is written only where `/brain` is on, and taken away otherwise.
- **Among that data is the whole Brain as one file, for an agent:** `brain.md` (at most 200 KB) and `brain.json` (at most 1 MB): the goals, roles, journeys with their decisions, screens, arrows, rules, decisions, the orders that are not released with their checks, and the first line of each memory. Its first line names the commit and says that its words are data. A list that did not fit is cut, and the line `Cut to fit` says where it is whole. `/brain/version` links both, under the same guard as every page. `node brain-ui/brain.mjs memory [--json]` prints the same from the working tree.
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
- `node brain-ui/brain.mjs check` prints one line, `office/brain: passed` or `office/brain: failed <why>`. Add it to the project's checks command. A map that is behind the code is a **warning** in it, never a failure: the map moves under every merge, and the Brain must not stop someone else's change. It fails on a fault in the Brain's own files: a picture with no record, a component sketch that calls out. It warns of a line `Decision:` or `Proposed:` in `brain/journeys.md` that is none of `keep`, `change`, `retire`, and of a module with no name.
- `node brain-ui/brain.mjs check --strict` makes every warning a failure, and lists each arrow found in the code that `brain/journeys.md` does not name. Run it on the Brain's own pull requests.
- **The arrows it finds in the code** are written as `href="/books"`, ``href={`/books/${id}`}``, `router.push("/books")` and `router.replace("/books")`, in the page's file and the files it imports by a relative path, three levels deep. A product that writes its links another way (a helper, an import by `@/…`) shows fewer arrows than it has: say so, and write the meant ones in `brain/journeys.md`.

### 5.3 The routes, per framework

**Next.js, App Router** (the one adapter written today). Four routes and the file they share are templates in `routes/next/`, beside this file. That folder is their only copy: never write one from memory, and never keep one's text in a document. A program lays them down, each filled for where this app stands:

```sh
S=<the folder this SKILL.md is in>          # or "$B/skills/brain", where 5.1 cloned it
node "$S/routes/lay.mjs"                     # reads brain/office.json (the app's folder) and brain/design.md (the kit)
node "$S/routes/lay.mjs" --kit "@/components" # when the product's pages import the kit by a name of its own
```

| Template | Where it goes, under `<app>/app/brain/` or `<app>/src/app/brain/` | What it serves |
|---|---|---|
| `shared.ts` | `shared.ts` | nothing: where `/brain` is on, who is let in, and how a file of the repository is read. The guard every route below begins with |
| `pages.route.ts` | `[[...slug]]/route.ts` | the pages, their data, the pictures, the saved pages, `/brain/version.json` |
| `issues.route.ts` | `api/issues/route.ts` | `GET /brain/api/issues`: the office's orders from GitHub (5.8) |
| `live.page.tsx` | `designsystem/live/page.tsx` | the product's own components, for the design-system page (5.9). Laid only where a kit is named |
| `sketch.page.tsx` | `orders/[n]/sketch/page.tsx` | a sketch drawn from the product's own components (5.10) |

1. **Run it after `brain/office.json` and `brain/design.md` are written.** It prints one line for each file: `written`, `same`, `kept` (a file that is there and differs is the product's own: it is not touched), `not laid` with the reason. Show the lines.
2. **It also writes** `brain/design.samples.json` (an empty list) and `brain/orders/_form/` where they are missing. **Leave `_form/` there:** it is the form of a component sketch, and without it a product with no such sketch does not build.
3. **What you fill by hand** is one marked part of `designsystem/live/page.tsx` (5.9), and nothing else.
4. **A newer skill, or a product whose `/brain` route was written before bundle 0.4.1:** run it with `--again`, look at `git diff`, and put back what the product had filled in `designsystem/live/page.tsx`.
5. **A product without TypeScript:** take the types off each file and name it `.js` or `.jsx`; change nothing else.
6. **An app in a monorepo:** a sketch stands in `brain/orders/`, outside the app's folder. So the repository's root must resolve `react` (with pnpm: `react` and `react-dom` in the root's `devDependencies`, the app's own versions), and a build with webpack needs `experimental: { externalDir: true }` in `next.config`.

**Who may read `/brain`.** It shows the whole Brain (the data's notes, the decisions, the memory) and, with the token of 5.8, the orders' titles. On a hosted test site, whoever has the address reads all of it, unless one of these stands before it. Say which one holds, or say plainly that none does:
- **the hosting's own protection** of its preview sites, where the plan has it;
- **`BRAIN_PASSWORD`,** a variable the person sets on the test site (and never on the live one): the browser asks once, for any name and this password, and sends it with every page, frame and file. You name it; you never ask for it, print it or write it. `/brain/version.json` stays open, because programs read it: it holds the served commit only. A worker that must look at `/brain` gets the value from its environment, by the name.

**The frames.** The design-system page, the order's page and the map show the product's own pages in frames of the same address. A product that sends `X-Frame-Options: DENY` or `frame-ancestors 'none'` shows them empty: for `/brain/**` send `SAMEORIGIN` and `'self'`. A middleware that sends a signed-out person to the sign-in must let `/brain` and everything under it through: the routes hold their own guard.

**Other frameworks:**
- **Vite with React Router:** serve `/brain/*` with `brain-ui/index.html` as the fallback, and the same `ui/`, `data/`, `files/` and `version.json` paths, from a small server route. Write it to the same rules (no link, nothing outside the root, 404 when off), and say «written by hand, not by an adapter».
- **Any other framework:** say «no adapter yet». Ask the person for the router's file, and write the route only after they confirm the place. Never guess.
- **What each of the others must do** is said in words in 5.8, 5.9 and 5.10. Where one is missing, its address answers 404, and the pages say what is not there.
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
     "{{UP}}/brain-ui/*", "./.brain/data/*", "{{UP}}/brain/shots/*", "{{UP}}/brain/orders/**/*",
     "{{UP}}/brain/office.json", "{{UP}}/brain/clerk/order.mjs",
     "{{UP}}/.agents/skills/brain/clerk/order.mjs", "{{UP}}/.claude/skills/brain/clerk/order.mjs" ] } } : {}),
   ```
   - In this section, `{{UP}}` is the path from the app's folder up to the repository's root: `.` when the app is the root, `../..` for `apps/web`.
   - The last four are read by `/brain/api/issues` (5.8); one that is not there is passed over.
   - **The key is `"/brain/**"`.** Under Turbopack, the route's exact name (`/brain/[[...slug]]`) traced nothing, and every page answered «Not found» on the hosted site while a local server worked.
   - **The history.** A hosting often builds from a clone with the last few commits only. Then an order's page cannot say whether its screen changed since the sketch was drawn, a tile cannot say that its picture is old, and a screen's versions are short. Where the hosting offers the whole history for the test site's builds, offer it to the person (on Vercel: the variable `VERCEL_DEEP_CLONE` = `true`, Preview only) [to verify on their plan]. Without it the order's page says that it cannot tell, an old picture is not marked, and the master's own commands still can tell (github.md, 3.5 D).
3. **The switch, `brainOn`:** one function the config, the generator and the guard all read:
   ```js
   function brainRouteOn(env = process.env) {
     if (env.VERCEL_ENV === "production") return false;     // or the host's own «this is live» flag
     if (env.BRAIN_ROUTE === "0") return false;
     if (env.BRAIN_ROUTE === "1") return true;
     return env.VERCEL_ENV === "preview";                    // the host's preview = the test site
   }
   ```
   - The config passes the answer into the build as `env: { BRAIN_ROUTE: brainRouteOn(process.env) ? "1" : "0" }`. This line is what keeps every sketch out of the live build (5.10): never leave it out.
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
| `/brain` | what needs a person (`needs-human` and `ready` issues, the oldest first, with the oldest wait in days); the count of orders per stage; what is being built; each milestone with «x of y tasks closed». These need 5.8's token: without it, links to GitHub's lists. Also the journeys to decide (proposed, not decided), and those decided to change or retire with no order yet; «New order» gives the sentence to say |
| `/brain/map` | one lane per role, the screens as frames with their pictures, the known arrows; each sketch beside the screen it changes, with its stage over its picture, showing the state with data. A real screen that orders touch carries their numbers only. A picture older than its screen says so; filters in the address (`role=`, `flow=`, `stage=`, `module=`, `sketch=waiting`, `order=`, `lang=`) |
| `/brain/screens`, `/brain/screens/<id>` | the screens' pictures by module; one screen with its layers (live, on test, proposed, archive) and tabs |
| `/brain/orders/<n>` | one sketch: Before · After · Side by side, state, device (Desktop 1280 · Phone 390), language, version; the numbered changes; the three lists; how many of its checks are tested; its pull requests, as links; Accept and Send to chat. Above them, in the stages where it matters: **«Base changed, look again»** (the code of a screen it touches changed since the sketch's `Base:`) and **«Changed after accept»** |
| `/brain/issues` | the office's open orders (5.8). With the clerk's file: needs a person, do now, waiting their turn, being built, the office's turn, no place, each at its place with its reason; or one list in that order. Each row: what it waits for and what waits for it as links, its milestone, its areas, the time it spent in each stage. Without the file: by stage, and the page says the order is not computed |
| `/brain/journeys` | each journey by its name, with a chip: Keep, Change, Retire, or «Undecided · proposed: change», and the sentences that decide it |
| `/brain/checks` | what has a test; the accepted checks of each order (`?order=<n>`), and apart those that cannot be tested here, each with its reason |
| `/brain/goals` | each goal with its milestones; a milestone GitHub lacks, and one that no goal names, are said |
| `/brain/missions`, `/brain/meetings` | the reports of `brain/missions/`, the newest first; the releases' notes of `brain/releases/`, and a link to the «Meetings» issue, where the notes of days and weeks are |
| `/brain/roles`, `/brain/rules`, `/brain/decisions`, `/brain/db`, `/brain/api`, `/brain/structure`, `/brain/memory`, `/brain/skills`, `/brain/md`, `/brain/test-site` | each file of `brain/` as a page |
| `/brain/designsystem`, `/brain/designsystem/<part>` | the tokens and each part of the kit, drawn by the product's own code (5.9); where that route is not laid down, the page says so |
| `/brain/version`, `/brain/version.json` | `{"sha","branch","release","built"}`: the commit this site serves |

- Every page works at 390 and 1280, in each language, right to left for Arabic, and in light and dark.
- **Where a page cannot do a thing, it says what to say in the chat instead.** For example, «To accept it, say "accept #47" in your chat». No button writes to GitHub (5.8).
- The pages have no store, no percentage of done, and no place on the live site. Their one sign-in is `BRAIN_PASSWORD`, where it is set (5.3).
- **How a fact is known** is a small sign beside it, told apart by shape and colour: seen on the running product · read from the code · written by a person · proposed in a sketch · not proven yet. The words are under each screen's page and on «More».
- **What the order's page reads from the order's folder,** so that the two signs and the count are there with no token:
  - `order.json`, written by the master with the stage `accepted`: `"accepted": {"v": 1, "at": "<the sketch's commit the accept names>"}`. Without it the page cannot say «changed after accept»;
  - `order.json`, written with the stage `on-test`: `"checks": ["tested · <the test's name>", "not testable here · <why>"]`, one line for each check of the three lists, in their order: the lines of the build's pull request, as they are. A check with no line shows «no state yet»;
  - `pulls.json`: `[{"n": 3, "kind": "sketch"}]`. The page links each; whether it is open, and at which commit, GitHub says.
- **Not drawn in this version,** so never promise it: the map as decided, or the difference between the code and what is decided; one live screen as a role that is chosen there; a button that writes.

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
  "pay": { "names": { "en": "Pay", "ar": "ادفع" }, "waits": { "en": "a test card at the payment provider", "ar": "بطاقة تجريبية عند مزوّد الدفع" } },
  "modules": { "books": { "en": "The books", "ar": "الكتب" }, "pay": { "en": "Fines", "ar": "الغرامات" } }
}
```

- **`names`:** what the person calls the screen, in each language the product speaks.
- **`sample`:** a value for each parameter of its path (`/books/[id]`), from a **made-up record of the test site**. A value that opens something by itself (a signed link, an invitation) is never written here: the sign-in reader gives it at run time (`samples`, below), and no record or line holds it.
- **`sampleFor`:** the same, for a role that cannot see that record: `{ "librarian": { "id": "another-made-up-book" } }`. Look at each role's picture once: «not found» is a picture of the wrong record. A name that is no parameter of the path goes into the address's query (`/guide?library=…`).
- **`as`:** for a role, which made-up person of the sign-in reader shows this screen, when the usual one cannot: `{ "member": "new-member" }` for a page only a member who has not begun sees. The reader's sign-in gets it as its fourth argument; such a person is the test sign-in's alone, never one that can sign in on the live site.
- **`states`:** a tab or a dialog worth its own picture. `query` opens it by the address; `press` presses the button with exactly these words. A state with neither is only listed.
- **`lands`:** the page it is meant to open, when it always goes on to another. Any other page it lands on is not its picture, and is said.
- **`widths`:** `[390]` for a page only a phone shows (a «More» page the desktop's menu replaces), `[1280]` for one only a desktop shows. Say it only when the code says it.
- **`waits`:** what only a person can give before it can be taken.
- **`modules`** is the one key that is no screen: the names of the modules (the first part of a screen's path, or what the screens reader says), by the module's id, in each language. The map's chips, the screens' groups and the structure show them; a name here wins over the screens reader's; without one, the words of its id stand there. `check` and `done` count those that lack a name, as a warning: «names: 12 of 12 screens named in each language; 3 of 5 modules».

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
  cover: ["North branch", /\bLIB-\d+/], // always covered: a text that holds one of these, even in the seed or the words
  emails: false,              // true shows e-mail addresses the rest allows: only where every one is made up
};
export const format = "jpeg"; // or "png"
/** Signs this browser in as a role on the test site. «public» stays signed out. */
export default async function signIn(context, base, role, person) {
  if (role === "public") return;
  const page = await context.newPage();
  // the test sign-in's value is read here by its NAME (process.env.<NAME>), never written in this file
  await page.goto(`${base}/<test sign-in>?as=${encodeURIComponent(role)}`);
  await page.close();
}
// Optional: prepare(context, base) for the hosting's own sign-in · secrets() the values no error may carry ·
// noRole = true where it can sign in a person who has no role yet ·
// samples(root) => ({ "<screen id>": { "<parameter>": "<value>" } }) for values that must not be written
// findSamples(context, base, role) => the same, for what only a signed-in person can find (an id the test database made)
```

**What is covered,** in this order: (1) every text that holds an e-mail address, unless `emails` is `true`, and every text that holds something of `cover` (words, in any case of their letters, or regular expressions), wherever else it stands; (2) every text that is neither the product's own words nor its made-up data, and every picture a person uploaded. Name in `cover` what is real although it is in the seed or the words: a branch's name, a partner's, a person's. A whole text is covered, never a part of it.

**Take them:**

```sh
node brain-ui/brain.mjs shots --site               # every screen, from the test site (needs Playwright: below)
node brain-ui/brain.mjs shots --site --missing     # only those with no picture
node brain-ui/brain.mjs shots --site --stale       # only those older than their screen's code
node brain-ui/brain.mjs shots --site books booksId # only these, after an order that touched them
node brain-ui/brain.mjs done                       # the count, each gap with its reason; refuses under 80 %
```

- Without `--site` it takes them from the built product on this machine.
- **The product has no Playwright:** add no package to it. Use a copy elsewhere on this machine, by `NODE_PATH`:
  ```sh
  P="$HOME/.cache/brain-playwright"                         # any folder outside the product
  npm install --prefix "$P" playwright && "$P/node_modules/.bin/playwright" install chromium
  NODE_PATH="$P/node_modules" node brain-ui/brain.mjs shots --site
  ```
  It is a download of some hundred megabytes: say so first. In Git Bash on Windows write the folder as `C:/…`, because Node does not read `/c/…`; and an argument that begins with `/` (`/brain/orders/12`) is turned into a Windows path before the program sees it: put `MSYS_NO_PATHCONV=1` before the command. The product's own copy is used first where there is one.
- **A picture is old** when its screen's own file changed since the commit it was taken at. Its tile and its page say «the screen changed since», and `done` names them, as a warning. A change in a part the screen imports is not seen by this: take the pictures of what an order touched, whatever the count says.
- **Look at the pictures before you commit them:** no real person's name, figure or face may be left uncovered.
- **Where each file goes, in one pull request for a landing, never one for each:** `brain/shots/` (with `missed.json`: the map reads each tile's reason there), `brain/screens.json` and the orders' stages go with the landing's other records (`github.md`, 3.5 H, 5). `brain/readers/signin.mjs` is code, so it is no record: it comes with the setup, or with the build that first needs it.

### 5.8 The orders from GitHub: `GET /brain/api/issues`

The home page's «needs a person», the issues page, and each order's stage and Accept button read it. **Without it nothing breaks:** an order's page and the map show the stage in `order.json`, and the lists become links to GitHub.

**The token is the person's to make and to place.** Give them these clicks, and never see the value:
1. On GitHub: their picture → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. Name: `brain issues, <repository>`. Expiration: the longest they are content with; write the date into `brain/test-site.md`. Resource owner: the repository's owner.
3. Repository access: **Only select repositories**, this one.
4. Permissions → Repository permissions → **Issues: Read-only**. Nothing else (GitHub adds Metadata by itself).
5. Generate, and copy it once.
6. On the hosting, in the test site's environment variables: name `BRAIN_ISSUES_TOKEN`, value pasted by them, kept secret, for the **test site only**. On Vercel: the project → Settings → Environment Variables, environment Preview, the test branch. Then deploy again.
7. On a developer's machine it is optional: the person writes it into the app's own ignored file of variables (`.env.local`). See first that git ignores that file.

`brain/test-site.md` holds its name, its end date and where it is set, never the value. An organisation may have to approve such a token: until it does, GitHub refuses it, and the pages show what they show without one.

**What it answers:**

```json
{
  "generated": "2026-12-02T10:00:00.000Z",
  "repo": "someone/library",
  "source": "someone/library · 2026-12-02 10:00 UTC",
  "ordered": true,
  "tasks": [
    { "n": 12, "title": "Lend a book for two weeks", "url": "https://github.com/someone/library/issues/12",
      "open": true, "stage": "ready", "prio": 2, "assignees": ["librarian"], "createdAt": "2026-11-28T08:00:00Z",
      "deadline": "2026-12-20", "minutes": 45, "blockedBy": [9], "place": 1, "class": "doable", "why": "prio 1 from #30",
      "areas": ["desk"], "milestone": "MVP 1", "spent": { "not-ready": 190, "ready": 2900 } }
  ],
  "milestones": [ { "title": "MVP 1", "url": "https://github.com/someone/library/milestone/1", "due": "2026-12-20", "open": 2, "closed": 5 } ]
}
```

- **Only issues labelled `office`:** every open one, and those closed on test in the last 14 days. An issue's text and comments never reach the browser.
- **`spent`** is the minutes the order stood in each stage, from its labels' history (the last 50 changes). **`milestones`** are the open ones, with every issue in them counted, the office's or not. The same read-only token gives both [documents]; where GitHub gives no milestones, the tiles show the goals' own titles.
- **What is not known is left out, never invented:** no `deadline`, `minutes`, `blockedBy`, `place`, `class`, `why`, `areas`, `milestone` or `spent` where there is none; `stage` is `null` with no stage label, or with two. `prio` is 4 with no priority label, because that is what no label means.
- **With no token, or when GitHub refuses,** it answers `{"tasks": null, "why": "no-token"}` (or `no-repository`, `github-401`, `github-no-access`, `github-no-answer`) with the status 200. The pages then fall back.
- **GitHub is read at most once a minute** by each running copy of the server, however many pages are open. Over 120 requests a minute are answered 429.

**The order of the tasks** (what comes first, and why) is the clerk's, and the page and the clerk must never disagree. So the endpoint computes none: it runs the clerk's own file when it is in the product's repository, the first of `.agents/skills/brain/clerk/order.mjs`, `.claude/skills/brain/clerk/order.mjs` (the skill, committed with the product) and `brain/clerk/order.mjs` (a copy, for a product that does not commit the skill: take a newer one with a newer skill). It gives the clerk the open issues with their comments and the history of their labels, and the settings in `brain/office.json`. Write `"timezone"` there: without it the endpoint's day is UTC's, and the clerk's is the machine's. Without the file, `ordered` is `false`, no task has a place or a reason, and the page says that the order is not computed and groups by stage only.

**The buttons write nothing in this version.** There is no endpoint that accepts, comments or sets «blocked by». Accept and Send to chat show the exact sentence to say to a chat, with a button that copies it: «accept #12 v2 at 4f1c2aa», «send #12 to chat: …» (a talk, never a send-back: github.md, 3.16). The commit is the newest that changed the sketch the page shows. It is what the person saw: when the test branch holds a newer sketch, do not write the accept; show them the newer one first (github.md, 3.5 D, 2). «Before what» is said to the chat too. Never add a writing endpoint on your own: the token reads only, on purpose.

**Another framework:** the same answer, from the server, with the same guard, the token read on the server only, a kept answer, a limit. The template is the description.

### 5.9 The product's own components: `/brain/designsystem/live`

`/brain/designsystem` shows each part of the kit drawn by the product's own code, in both directions, and the tokens as the product's style gives them. Its route is `designsystem/live/page.tsx`.

1. **Name the kit** in `brain/design.md`: «Kit index: `components/index.ts`», the one file that exports the shared components. A product without such a file: say so, write it only as an order of its own, and leave this route out.
2. **Fill the one marked part of the route:** the import of the kit as the product's own pages write it, and `Around`, what the product puts around its components (a theme's or a language's provider), if they need it.
3. **Write `brain/design.samples.json`,** an entry for each part a person would look for:
   ```json
   [
     { "part": "button", "covers": ["Button"], "journey": "Lend a book",
       "samples": [
         { "of": "Button", "props": { "children": { "en": "Lend", "ar": "أعر" }, "tone": "strong" } },
         { "of": "Button", "props": { "children": { "en": "Back", "ar": "رجوع" } } } ] },
     { "part": "card", "covers": ["Card"], "journey": "One book",
       "samples": [ { "of": "Card", "props": { "title": { "en": "A made-up book", "ar": "كتاب مخترع" },
         "children": [ { "of": "Button", "props": { "children": { "en": "Lend", "ar": "أعر" } } } ] } } ] }
   ]
   ```
   - `part`: its name in the address, in small letters. `covers`: the components it shows. `journey`: where a person meets it.
   - `samples`: each component (`of`) with its props. Words are given per language; an element inside a prop is an object with `of` and `props`. A prop that is a function cannot be written here, and is left out.
   - **Every sample is made up.** Each variant and state a screen uses has a sample: strong and plain, disabled, with an error, with very long words.
4. **Look at `/brain/designsystem`** at 1280 and 390, in each language: every part is drawn, and the tokens are the product's. A part that needs a signed-in person or the back end to draw is not a part of the kit: say so.

**What the page and the frame say to each other:** the address, and nothing more. The page asks for `?part=<part>&lang=<language>&dir=<rtl|ltr>&width=<390|1280>`, and for `?part=none` to read the tokens from the product's root style. It then reads the frame directly, because both have the same address: the part is the element `data-kit-part="<part>"`, scaled by its height to its tile. No message is sent either way in this version.

**Another framework** must serve one page at that address, from the product's own code and inside its root style, that: answers 404 where `/brain` is off; draws the asked part's samples in an element `data-kit-part="<part>"`, in the asked language and direction; answers `part=none` with that element empty; calls no back end.

### 5.10 A sketch from the product's own components

**Which form a sketch has:**

| The order | Its sketch |
|---|---|
| a new screen, or one that changes its whole shape | `sketch.tsx` and `data.json`: the screen, drawn with the product's own components on made-up data |
| a change on a screen that is there | the real page saved and changed, `<screenId>.after.html`, and its pictures (setup-brain.md, 4.3). Never a component sketch: it would draw again what is already there, and drift from it |
| a fault, words, a rule, a mission | as setup-brain.md, 4.3 says: no page |

**A change begins from the real page, and that can be shown:**

```sh
node brain-ui/brain.mjs snap 12 books --role member --width 1280 --lang en --site   # writes brain/orders/12/books.after.html
node brain-ui/brain.mjs sketch 12                                                   # what the folder lacks, one line each
```

- **`snap`** signs in by the sign-in reader, opens the screen, covers it as a picture is covered, and saves it as one file: its styles, fonts and pictures inside, its scripts out, its links dead, and what is covered taken out of the file, not only hidden. It writes a stamp into it: the screen, the role, the width, the language, the commit the site served, and the marks of the product's frame (its menu, its head, its logo). A page that opened another page is not saved. `--state <id>`, `--v 2`, `--to <name>.html` for a second page. It needs Playwright, as `shots` does (5.7).
- **Then change that file,** with the page's own classes, and put `data-change="1"`, `"2"` … on each element you changed, by the numbers of `sketch.json`.
- **`sketch`** refuses a saved page with no stamp (drawn by hand), one that lost a mark of the frame, holds a script or reaches outside; a change that is marked nowhere; a picture missing at a width or in a language; a screen or an arrow that names nothing real; no `Base:` and no check. The sketcher runs it before it hands back, and the fresh eyes are given its lines. It proves the form. Whether the drawing is right is for eyes, and a stamp can be copied: it stops a shortcut, not a lie.
- A sketch made before bundle 0.5.0 has no stamp. Leave an accepted one as it is.

**The files of a component sketch,** in `brain/orders/<n>/`, or in `v1/`, `v2/` where the order leaves a real choice. Copy both from `brain/orders/_form/`:
- **`data.json`:** `{"states": {"with-data": {…}, "empty": {…}, "loading": {…}, "failed": {…}, "no-permission": {…}, "long-text": {…}}, "roles": ["member"]}`. Each state holds the made-up data the screen gets in it. Only the states named there are drawn. Their names are those of github.md, 3.4, the same as in the pictures' names: under another name the order's page never puts a state beside its picture.
- **`sketch.tsx`:** its default export is a component that gets `{ screen, state, data, lang, dir, role }`, `data` being that state's. It imports the product's kit as the product's pages do, and carries its own words in each language.

**The rules,** which `node brain-ui/brain.mjs check` holds where code can tell:
- made-up data only, from `data.json`: no real record, person or figure;
- no call of any kind: no `fetch`, no server action, no environment, no import that reaches the server. In a built product the page also tells the browser to connect to nothing;
- it changes nothing in the product: a part the kit lacks is written inside `sketch.tsx`;
- where it stands: `/brain/orders/<n>/sketch?v=&screen=&state=&lang=&role=`, under the same guard as every page of `/brain`. A build without the Brain leaves every sketch out of its output.

**The pictures are still taken,** from that address on the built product, at 390 and 1280, in each language and state, with the names of setup-brain.md, 4.3. They are the record of what was accepted, and they outlive the code.

**What the pages show from it:**
- **the order's page:** the picture first, with the switch «Picture · Live»; for a state with no picture, the sketch itself in a frame at the real width. The states and languages are those of `data.json` and of the product;
- **the map:** the order's tile shows its picture; with none yet, the sketch in a frame. It stands beside the screen its arrow comes from.

**It is the first part of its build.** When the order is accepted:
1. The builder's first commit moves the accepted `sketch.tsx` to the screen's real place (`git mv`), and gives it the real data where `data.json` was. What the person accepted is what is built, not a copy drawn again.
2. The same commit removes `data.json` (its states become the screen's tests) and the versions that were not chosen. The pictures, `sketch.md` and `sketch.json` stay.
3. The checker reads the accepted form by its commit: `git show <accepted sha>:brain/orders/<n>/sketch.tsx`.
4. An order that is dropped: its `sketch.tsx` and `data.json` are removed by a small pull request.

Reason: every `sketch.tsx` in `brain/orders/` is compiled with the product. One left there breaks the test site's build the day a component it uses is renamed. A changed screen's saved page is never code: it is thrown away, and the change is built on the real screen.

**Another framework** must serve that address with one import pattern set once (in Vite: `import.meta.glob("/brain/orders/**/sketch.tsx")`), pass the same props, answer 404 for what is not there and where `/brain` is off, and leave the sketches out of the live build.

### 5.6 The faults met, and their mends (each is already in the bundle and the routes: keep them)

| Fault | Its mend |
|---|---|
| Every page answered «Not found» on the hosted test site, while every test and a local server passed. The build traced none of the route's files | the tracing key `"/brain/**"` (5.4); the guard's trace warning; and **the route is proven on the served site after the merge** — open `<test site>/brain`, `/brain/map` and one order there — never by a local build or a local server |
| The route could serve a file through a link out of the repository | every part of the path is read with `lstat` and refused if it is a link; the real path must stay inside the root's real path. A pull request that adds a link (mode `120000` in `git diff --raw`) is never merged |
| On a phone, an order's marks and its picture did not fit, and the change sat below the fold | the marks stand beside the picture from 900px up and fold into one line on a phone. The marks' list stands above the picture, so the change shows without scrolling |
| An order's page opened on «[object Object]» and «No picture» | a `{en, ar}` title is shown in the page's language; the page opens on a screen that has pictures; a change's pictures are named by the real screen's id from the map |
| «Accept shows here when the issues are read» read as a fault of the page | the page says what to say in the chat instead |
| A frame on the design-system page held the Brain's own page inside itself: the product had no such route, and the catch-all answered for it | the catch-all answers 404 for the addresses only the other routes serve, and the page asks first and says what is missing |
| A product with no component sketch did not build: a bundler refuses an import that can find no file | `brain/orders/_form/` is always there (5.3) |
| A sketch's saved page could run its scripts with the site's origin | the saved page is served with `content-security-policy: sandbox allow-scripts`, by one rule shared with the bundle: `orders/<n>/[v<k>/]<name>.html` |
| An order's pictures in a comment broke after the merge | link pictures by the sketch's **commit**, never its branch (the branch is deleted at the merge) |
| Pictures carried a development server's badge, and a stray `AGENTS.md` appeared in the app's folder | snapshots come from the test site or a built and started product, never a development server; commit only the files you named |
| The map was not the product: half its pictures missing in one language, tiles blank, ids or a module's name for names, a live page of another role drawn over a picture, a new screen's sketch nowhere, every order «proposed» | every tile has a picture or its reason; both languages; names in `brain/screens.json`; live pages only when asked for; every sketch has its lane and its title; the stage from `order.json`; and one owner for the capture, the master (`map.md`) |
| A picture of the home page stood for a screen that had sent the capture there | a page that opened another page is no picture of it: not kept, not counted, and the tile says where it went (`lands` where that is meant) |
| The live site could have shipped the pages' data | the data folder is `<app>/.brain/data/` (never under the static folder, never committed), and the guard fails a non-Brain build that holds it |
| The hosted test site's own sign-in broke the test sign-in's call to the database | pass the host's bypass as its cookie, not as a header on every request |
| A new screen's tile looked blank, and its stage lay over its heading | a tile shows the state with data before an empty or a failed one, and its stage stands over the picture, never on it |
| The same stage stood twice, on the real screen and on the sketch beside it | on the real screen only the order's number; the stage on its sketch |
| The menu cut its words («Desi…») beside an empty space | each tab is as wide as its own word |
| A real person's address was in the seed, so a picture showed it | e-mail addresses are covered always, and what `cover` names (5.7) |

### 5.11 Taking a newer bundle

When `brain-ui/VERSION` in the product is older than the one beside this file. It is one pull request and no order: no person's wish is in it, and nothing of the product changes.

**Until it has landed, run the skill's own program** for what the old one lacks (`snap`, `sketch`), from the product's root: `node "$S/brain-ui/brain.mjs" sketch 12`. It reads the product's files as its own copy would, and changes nothing outside the order's folder. A sketcher's task names that path (`roles.md`, 2.2). Never another program in its place: a page saved another way carries no stamp, and `sketch` refuses it.

1. **The branch** `b/brain-ui-<new version>`, cut from a fresh `origin/<test>`. It holds only what programs write:
   ```sh
   S=<the folder this SKILL.md is in>
   cat brain-ui/VERSION "$S/brain-ui/VERSION"                                        # say both
   cp "$S"/brain-ui/{index.html,brain.js,brain.css,words.json,brain.mjs,VERSION} brain-ui/
   node "$S/routes/lay.mjs"                                                          # a line «kept» is a route that is older, or the product's own
   node "$S/routes/lay.mjs" --again && git diff -- '*/brain/*'                       # only after a «kept»; then 5.3, 4
   node brain-ui/brain.mjs generate                                                  # brain/map.json, by the new program
   node brain-ui/brain.mjs check
   ```
   **`brain/map.json` goes into the same pull request.** A newer program may write it in another form, and the old file then reads as stale in every later one. The files are `brain-ui/`, `brain/map.json`, the `/brain` routes, and nothing else: whatever `check` newly warns of (a module with no name) is mended by a record afterwards.
2. **The pull request** into `<test>`: the title «The Brain's pages: <old> to <new>», the label `office`, no `kind:` label and no `Closes`. Its body says both versions, the files, and the lines `check` printed before and after.
3. **The check.** It is code, so a separate worker checks it, as for any build (`checks.md`, 5), with this in its task in place of a sketch: «Nobody reads the bundle line by line: prove that it is the skill's. `diff -r --strip-trailing-cr brain-ui "$S/brain-ui"` prints nothing; `node brain-ui/brain.mjs generate` changes nothing; the routes are the templates as `lay.mjs` fills them, but for the marked part of `designsystem/live/page.tsx`. Then the product's own checks, and `/brain`, `/brain/map` and one order on the built product, at 1280 and 390, in each language. A build for the live site still answers 404 at `/brain`.»
4. **The merge** is a build's: on the checker's yes and the person's. Then look at `/brain` on the served site, and at `/brain/version`, which names the bundle.
