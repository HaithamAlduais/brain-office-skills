# The checks: every `office/<check>`, who runs it, and what its result means

Read by the master before it pushes, before it starts the checker, and before it merges. Read by the checker at step 1 of its role. How a change is judged beyond its checks is `reviewers.md`.

`<S>` is the skill's folder (the one this file is in), `<R>` is `owner/name`, `<test>` the test branch, `<pr>` the pull request's number, `<n>` the order's.

## 1. The programs

They need Node 20 and git (the last two also `gh`), install nothing, and run from the skill's folder on a project that has none of them: run them **in the project**, by their path in the skill. A change therefore cannot weaken the program that judges it.

| Program | What it does | Uses a GitHub key |
|---|---|---|
| `checks/scan.mjs` | looks for secrets in added lines, in every commit of a branch, or in a text. Says file, line and kind, never the value | no |
| `checks/clean.mjs` | takes secrets and signed-in addresses out of a text before it is written anywhere (section 7) | no |
| `checks/run.mjs` | runs the product's checks and the two scans at one commit, in a fresh copy of it; with `--baseline`, shows what also fails on the test branch | no |
| `checks/voice.mjs` | finds, in the words a change adds, those that `brain/voice.md` says are never used (section 11) | no |
| `checks/film.mjs` | films an order's accepted checks on a running product (section 10) | no |
| `checks/one-change.mjs` | computes `office/one-change` | yes, reads |
| `checks/post.mjs` | posts results as statuses; with `--read`, says whether a head may merge | yes |

The program that runs the product's code and the program that holds the key are never the same one. A worker runs all but the last two. Only the master runs those.

## 2. The product's own commands: `brain/checks.json`

`run.mjs` reads the commands from the **test branch's** `brain/checks.json`, never from the change's. Write it when you build the Brain (or with the first order, as a change of its own), from the commands the product already has:

```json
{
  "folder": ".",
  "setup": "npm ci",
  "minutes": 30,
  "checks": {
    "lint": "npm run lint",
    "types": "npm run typecheck",
    "build": "npm run build",
    "unit": "npm test",
    "journeys": "npm run e2e",
    "brain": "node brain-ui/brain.mjs check"
  }
}
```

- **`folder`** is where the commands run, from the repository's root (`apps/web`). `brain` alone runs at the root.
- **`setup`** makes a fresh copy ready. Leave `""` when there is nothing to install.
- **A name** is one of section 3's, or the product's own (lowercase, `-`). Leave out a check the product does not have. Never map a check to a command that does nothing.
- **Any language works:** `"unit": "pytest -q"`, `"lint": "ruff check ."`.
- **One command for several checks:** give each name the same command. It runs once, and must print one line per check, `office/<check>: passed|failed|blocked <words>`. A check it prints no line for «did not run».
- **Without the file,** the scripts of `package.json` are read: `lint` · `typecheck`, `type-check` or `types` · `build` · `test:unit`, `unit` or `test` · `e2e`, `test:e2e` or `journeys`.
- `node <S>/checks/run.mjs --base origin/<test> --list` prints what would run, and runs nothing.

## 3. Every status

| Status | What it proves | Who produces it, when | With |
|---|---|---|---|
| `office/lint` | the product's lint rules, with no warning let through where the product says so | the checker, at the pull request's head | `run.mjs lint` |
| `office/types` | the types agree | the checker | `run.mjs types` |
| `office/build` | the product builds from a fresh copy | the checker | `run.mjs build` |
| `office/unit` | the unit and database tests | the checker | `run.mjs unit` |
| `office/journeys` | the product's own browser tests | the checker | `run.mjs journeys` |
| `office/brain` | the Brain's files have their shapes. A stale map is a warning and passes | the checker; on a sketch, the master | `run.mjs brain` |
| `office/secret-scan` | no added line, no commit on the branch and no added file's name holds a secret | **the master before every push** (nothing pushed can be taken back), then the checker at the head | `scan.mjs --diff origin/<test>` before a push; `run.mjs secret-scan` at the head |
| `office/text-scan` | the pull request's title and text and the commits' messages hold no secret | the master, before it opens the pull request and at the head | `run.mjs text-scan --words title.txt pr.md` |
| `office/voice` | no added word is one the product never says. It is there only where `brain/voice.md` on the test branch has its list (section 11) | the checker | `run.mjs voice` |
| `office/one-change` | no earlier open pull request touches a screen this one lists on its line `Screens touched:`. When one does, it is `pending`: a wait, not a fault. Run it again on the same head when that one has landed | the master, at the head | `one-change.mjs` |
| `office/verdict` | the checker's yes or no on this commit | the master, from the checker's hand-back. Never printed by a command | `post.mjs` |

- **A build** needs each check the product has (and `voice` where it has the list), plus `secret-scan`, `text-scan`, `one-change` and `verdict`.
- **A sketch's pull request** needs `secret-scan` (and `brain` where the product has the pages; `run.mjs brain secret-scan` then installs nothing, because the Brain's program needs no package), and then `office/verdict` as success with the words «sketch: no build», posted only after you saw that its files are all under `brain/orders/<n>/`.
- **`Screens touched:`** is a line of the build's pull request, with screen ids from `brain/map.json`: `Screens touched: books, loans/new`, or `Screens touched: none`. The later of two changes on one screen waits for the earlier. Bring it to the person as a question with «wait for #<m>» recommended; when that one has landed, bring the test branch in and check the new head.

## 4. What a state means

| The line says | Posted as | It means |
|---|---|---|
| `passed` | `success` | it ran to its end at this commit and found nothing |
| `failed` | `failure` | it ran and found something |
| `pending` (`one-change` alone) | `pending` | it waits for another change to land. Not green, and no failure: a later `success` on this head makes it green |
| `blocked` | `error` | **the surroundings stopped it, so it says nothing about the change:** the setup did not finish, a program or a service is not there, a registry or a proxy refused, the time ran out, or its command printed no line for it |
| nothing | `error`, «it did not run» | a check that did not run is never green (`post.mjs --expect lint,types,unit` posts these) |

- **Blocked is not passed and not failed.** Say what stopped it, mend that, and run it again **before** posting. When it cannot be mended here, post it, tell the person what is not proven, and let them decide.
- **One failure stops a head for good.** A later success of the same name on the same commit does not undo it, because a check that passes on the second try has proven nothing about why it failed. A new result needs a new commit (an empty one is enough).
- **`pending` with 0 statuses and 0 check runs** is «no checks ran here», which is neither green nor red: see `github.md`, 3.5 G.

## 5. One build, from its hand-back to its merge

1. **Before the push,** in the builder's branch:
   ```sh
   node <S>/checks/scan.mjs --diff origin/<test>        # 1 = found: nothing is pushed
   node <S>/checks/clean.mjs title.txt pr.md            # the words you are about to write
   node <S>/checks/scan.mjs --text title.txt pr.md
   ```
   A value that is found is never read aloud or repeated. A value that was ever committed goes out of the branch's history before the push; one that was ever pushed is named to the person, who revokes it first.
2. **The checker's place.** After the push, fetch, and make it a folder of its own outside the project, never the builder's. In the project:
   ```sh
   git fetch origin <test> <branch>
   HEAD_SHA=$(gh api repos/<R>/pulls/<pr> --jq .head.sha)
   BASE_SHA=$(git rev-parse origin/<test>)
   W=<a new folder outside the repository, with a short path>
   git clone --quiet --shared --no-checkout -c core.longpaths=true -c core.autocrlf=false . "$W/head" && git -C "$W/head" checkout --quiet --detach "$HEAD_SHA"
   git clone --quiet --shared --no-checkout -c core.longpaths=true -c core.autocrlf=false . "$W/base" && git -C "$W/base" checkout --quiet --detach "$BASE_SHA"
   git -C "$W/head" rev-parse HEAD && git -C "$W/base" rev-parse HEAD      # the two full commits, for its task
   ```
   Its task names `$W`, the full head, the base's full commit and `<S>`.
   - **Copies, not `git worktree`:** a worktree shares its settings with the project, so a setting the change's own setup makes would reach the person's repository; and on Windows git cannot remove one with packages in it («Filename too long»).
   - `core.longpaths` is for Windows, whose paths end at 260 characters without it; `core.autocrlf=false` keeps each file as it was committed. Both do no harm elsewhere.
   - **Remove it** when the verdict is written, and after its processes ended. With Node, which has no limit on a path's length there:
     ```sh
     node -e 'require("fs").rmSync(process.argv[1], { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })' "$W"
     ```
     «EBUSY» or «EPERM» at its end means that a program still runs in there: end that one, by its id, and run it again.
3. **The checker runs the checks** in `head/`:
   ```sh
   node <S>/checks/run.mjs --base <the base's commit> --baseline --out ../results.json
   ```
   It copies the lines into its hand-back's `checks`, and reads the notes under them: which files that define the checks, and which tests that were there, the change touches, and whether it only adds (`reviewers.md`, section 3). The program gives the product's commands no GitHub key.
4. **You add your two,** which need GitHub or its words:
   ```sh
   gh api repos/<R>/pulls/<pr> --jq .title > title.txt && gh api repos/<R>/pulls/<pr> --jq '.body // ""' > pr.md
   node <S>/checks/run.mjs text-scan --base origin/<test> --head <head> --words title.txt pr.md --out text.json
   node <S>/checks/one-change.mjs --repo <R> --pr <pr> --out one.json
   ```
5. **Post them,** with the checker's hand-back saved as `handback.json`:
   ```sh
   node <S>/checks/post.mjs --repo <R> --pr <pr> handback.json text.json one.json --expect lint,types,unit
   ```
   It refuses results of another commit. It posts `office/verdict` from the hand-back's `yes` or `no`, and none when the checker handed the order to a person. After that person's yes, in their words, you post it: `gh api repos/<R>/statuses/<head> -f state=success -f context=office/verdict -f description="a person decided: @<login>"`.
6. **Before the merge,** ask what the head says:
   ```sh
   node <S>/checks/post.mjs --repo <R> --pr <pr> --read
   ```
   0 is green. 1 lists what is not. 3 is «no checks ran here».
7. **What was checked is what merges:** `--match-head-commit <head>`. When the test branch has moved, bring it into the branch first and check the new head, or the two were never tested together (how, and the short road: `gates.md`, 5). Several builds at once: batch.md, 2, whose one trial does this for all of them.

**On this machine, with no GitHub Actions,** this is the whole gate: the same names, the same states, run here.

## 6. A failure is «not ours» only when shown on the base, by name

- `--baseline` runs each failed check again on the test branch's commit, in its own fresh copy, and compares the **names** of what fails (a test's title; a type or lint error's file and rule, with no line number).
- **«Not ours»** is true only when every name that fails here fails there too. One more of the same name is a new failure. «It was already red» with no names, or a number that happens to be equal, shows nothing.
- **When no name can be read** from the tool's words, the program says so. Then run the one failing test by hand in `base/`, and write its name and its last lines.
- **«Not ours» is still not green.** The status stays `failure`, its words say «not ours: …», the checker's verdict is `human` when nothing else stops it, and the person is told the names before their yes. Write a `kind:fault` order for each, once.
- **A test that fails once and passes once** is not «not ours» either. Run it alone 20 times on the base: failing there, it is a fault order; never failing there, it is this change's.

## 7. Clean a text before it is written

`clean.mjs` rewrites the file in place: an address with a sign-in, a token or a signed query becomes `<address>`, a key's or a setting's value becomes `<value>`, and every other word stays.

```sh
node <S>/checks/clean.mjs body.md
node <S>/checks/clean.mjs error.txt --error --keep https://github.com/<R>/ --keep <test site>
```

Run it on the file, right before the command that sends the file, at each of these:
- an issue's title and body, and the person's words in it (say it when something was taken out);
- every comment: the sketch's, the build's, the verdict's, the status comment;
- a pull request's title and text;
- a worker's hand-back, before any part of it is written to GitHub or `brain/`;
- **any error's words, a log or a tool's output: with `--error`,** where every address goes but the ones you keep, with e-mail and machine addresses. Reason: an error often carries the whole signed-in link it failed on.

For a secret the program cannot know by its look (the test sign-in's value), name the variable that holds it: `--values LIBRARY_TEST_SIGN_IN`. You never need to read the value.

**Habits that keep the scan quiet,** because it reads every added line and a false alarm stops a pull request:
- a made-up key in a test is joined from two pieces at run time (`"sk" + "_live_" + …`);
- a placeholder says it is one: `<your token>`, `changeme`, `example…`;
- no line of a doc or a commit's message begins with `SOME_TOKEN=` and a value: write the variable's name alone.

## 8. Numbers and budgets

A quality word is a number or it is a wish: «fast», «light» and «simple» are checked only where the product has a command that counts them.

- **A number is a check like the others:** a command in `brain/checks.json` that counts, compares with its budget and ends with 0 or not. A command that counted nothing fails: «not counted» is not green.
- **The number is in the check's own line,** so that it reaches the pull request: the command prints `office/weight: passed books 212 kB of 250` (section 2).
- **The budget is in a file on the test branch.** A change that raises a budget, narrows where a check looks, or edits the script that counts goes to a person (`run.mjs` lists such files as «touches what defines the checks»). A new number with its budget only adds.
- **What is worth counting first,** when the person asks for quality: imports between parts that `brain/structure.md` forbids (a lint rule); a function's and a file's size; per screen, the largest paint (2.5 s), the layout shift (0.1), the page's weight; and, with test data of a real user's size, the slowest read of a screen (3 s).
- **No new warning:** give the linter today's number as its limit (`eslint . --max-warnings 14`), and lower it whenever it falls. A product with none has 0.
- **No new copy of a block of code:** a copy finder with today's share as its limit, such as `jscpd src --threshold 2`, which ends badly above it. **[unrun here: run it once, and write today's number]** The package goes in by an order of its own.
- **A function's size and its branches:** the linter's own rules (`complexity`, `max-lines-per-function`), with a limit that today's code meets, so that only what grows past it is stopped.
- **The slowest read with a real user's amount of data.** Ask the person how much the fullest account holds (books, loans). A seed for the test database fills one made-up account to that size; a browser test opens each main screen as it, three times, and prints the middle time until its data is there. Above 3 s it fails; never there after 20 s is «failed», not «not counted». An empty account proves nothing about speed.
- **Beside the last release's:** for each screen a change touches, its number now and at the last release, in the pull request: `git describe --tags --abbrev=0 --match 'v[0-9]*' origin/<test>` names the release, and `node <S>/checks/run.mjs weight --base origin/<test> --head <that tag>` counts it with the same command, on the same machine, right after the new one. No release yet: the test branch. Times of two machines are never compared.
- A rise under the budget is advice: the checker writes both numbers. Over it, the check fails.

## 9. A database change: what is shown before its merge

1. **The way in is proven first:** from the place the change will be applied, the product's own command, as a dry run, lists **exactly this one change**. More than one, or none, is a finding: stop.
2. **Apply it to the test database by that command,** which records it. Applied any other way, it is one checked step in one transaction: refuse when it is already recorded, compare the text's hash with the file in the branch, keep the old definitions, and write the record in the same shape. Without the record, the next run refuses.
3. **Prove it twice:** the second run changes nothing.
4. **Prove a permission as the role,** through the product's API with that role's real grants, never as the owner or a service account.
5. **The code that runs today still works on it.** A table in use changes in three orders: **add** the new beside the old; **move** every reader and writer, and carry the rows over; **remove** the old, when a search of the code and the last release both show that nothing reads it.
6. **What goes with it.** A function the change edits that runs at the database or the hosting (a server function, a job) is put on the test site in the same sitting, and read back as that version; or the pull request says, on a line of its own, `Not on test: <function> · <why>`, and the person reads it before their yes. A file of types made from the schema is made again **from the test database, after the step was applied,** by the product's own command, and `git diff --exit-code <the file>` prints nothing: otherwise the code and the database do not agree.
7. **The person's yes for one database change is not a yes for the next.**

## 10. The film of an order

A film shows a person, in a minute, that the accepted checks work on the test site: one at 390×844 and one at 1280×900, by Playwright's own recording. It proves nothing the checker did not; it lets the person see it. `film.mjs` was run on a small page (both widths, played to their end). **On a real product, with a sign-in, it is unrun: try one before you promise it.**

**It needs** a browser and Playwright: the product's own, or a copy elsewhere on the machine that `NODE_PATH` names (`NODE_PATH=<folder>/node_modules`). Add no package to the product for a film.

1. **The steps,** in a file outside the repository, one for each line of «Who may do it» and «What must be refused» that can be seen on a screen. Whoever looks at the order on test writes it (the master, or the merger's look):
   ```js
   export default [
     { say: "A reader lends a book", do: async (page, { site }) => {
       await page.goto(`${site}/books/a-made-up-book`);
       await page.getByRole("button", { name: "Lend" }).click();
       await page.getByText("On loan until").waitFor();        // each step ends by seeing its result
     } },
     { say: "A fourth book is refused", do: async (page, { site, width }) => { /* … */ } },
   ];
   ```
   A step finds things by the words a person sees. Where the phone's screen differs, it asks `width`.
2. **Make it,** in the product's repository, after the merge:
   ```sh
   node <S>/checks/film.mjs --site <test site> --commit <the merge> --role reader --steps <steps.mjs> --out <a folder outside> --name order-<n>
   ```
   - `--commit` waits until the site serves the merge (`/brain/version.json`). Leave it out for a product started on this machine.
   - `--role` signs in by `brain/readers/signin.mjs` (`pages.md`, 5.7), before the film begins. `--lang ar` asks for a language.
   - It walks as a person: it writes to the test data, so give it records it may change, and never the live site.
3. **What it says:** 0, both films show every step. 1, a step failed: the film ends there and is kept, because a failure is never cut out; it is a fault of the order (`now · expected · where`), not of the film, until you saw otherwise. 3, `film not made: <why>`.
4. **When to give up.** The site did not serve the merge in 15 minutes; a film takes over 5 minutes; no browser starts here; a step fails because of the steps' own words: mend them once, run it once more. Then stop, and write «No film: <the program's own words>» on the order. Nothing waits for a film.
5. **Look at each one before you give it** (a browser plays `.webm`): made-up data only, the right role, no sign-in's value, no real person's name.
6. **Where it is kept: never in git.** A film is a few hundred kilobytes to some megabytes, and a repository keeps every one for ever. It goes to a pre-release of the month in the product's own repository, where whoever may read the repository may see it. In a **public** one that is everybody: say so, and ask the person once.
   ```sh
   month=films-$(date -u +%Y-%m)
   gh release view "$month" --repo <R> >/dev/null 2>&1 || gh release create "$month" --repo <R> --prerelease --latest=false --target <test> --title "Films of $month" --notes "The films of the orders on the test site."
   gh release upload "$month" <out>/order-<n>.390.webm <out>/order-<n>.1280.webm --repo <R> --clobber
   gh release view "$month" --repo <R> --json assets --jq '.assets[] | select(.name | startswith("order-<n>.")) | .url'
   ```
   **[unrun]** Two links and the steps' table (`order-<n>.md`) go into the order's `office:on-test` comment. First look at `.github/workflows/`: where a tag or a release starts something by itself, or `gh release` is refused (a cloud session), keep the films on this machine and say in which folder; the person can drag them into the issue. A release takes its orders' films from there (`release.md`).

## 11. The product's words against its voice

`office/voice` is a check only where a person wrote down what the product never says. The list is in `brain/voice.md`, read from the **test branch:**

```
## Never say
Read in: `messages/`, `app/*.tsx`
Not read: `messages/legal/`
| Never | Say | Why |
|---|---|---|
| bring back | return | the word members use |
| overdu* | late | |
| /[٠-٩]/ | 0 to 9 | one kind of digits |
```

- **Put a row there when a person corrected a word for the second time,** never from your own taste. Start with no row.
- A word is found whole and in any case; `*` at its start or end stands for more letters, which a language that joins its small words to the next one needs; between two `/` it is a regular expression.
- **Only added lines are judged,** and in code only what a person could read. A person's own words, or legal words, on one line: a comment there says `voice: quote` or `voice: formal`. Whole files of them go under «Not read».
- `node <S>/checks/voice.mjs --base origin/<test>` in the branch; with files after it, it reads those whole (a sketch's `data.json`).
- **It finds words, not a voice.** Whether a sentence is plain, kind and clear is read by the eyes (tw-1 to tw-5), as advice.
