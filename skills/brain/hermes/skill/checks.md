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
| `checks/one-change.mjs` | computes `office/one-change` | yes, reads |
| `checks/post.mjs` | posts results as statuses; with `--read`, says whether a head may merge | yes |

The program that runs the product's code and the program that holds the key are never the same one. A worker runs the first three. Only the master runs the last two.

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
| `office/one-change` | no earlier open pull request touches a screen this one lists on its line `Screens touched:` | the master, at the head | `one-change.mjs` |
| `office/verdict` | the checker's yes or no on this commit | the master, from the checker's hand-back. Never printed by a command | `post.mjs` |

- **A build** needs each check the product has, plus `secret-scan`, `text-scan`, `one-change` and `verdict`.
- **A sketch's pull request** needs `secret-scan` (and `brain` where the product has the pages), and then `office/verdict` as success with the words «sketch: no build», posted only after you saw that its files are all under `brain/orders/<n>/`.
- **`Screens touched:`** is a line of the build's pull request, with screen ids from `brain/map.json`: `Screens touched: books, loans/new`, or `Screens touched: none`. The later of two changes on one screen waits for the earlier. Bring it to the person as a question with «wait for #<m>» recommended; when that one has landed, bring the test branch in and check the new head.

## 4. What a state means

| The line says | Posted as | It means |
|---|---|---|
| `passed` | `success` | it ran to its end at this commit and found nothing |
| `failed` | `failure` | it ran and found something |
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
2. **The checker's place.** After the push, fetch, and make it a folder of its own outside the project, never the builder's:
   ```sh
   git fetch origin <test> <branch>
   W=<a new folder outside the repository>
   git clone --quiet --shared --no-checkout . "$W/head" && git -C "$W/head" checkout --quiet --detach <the pull request's head>
   git clone --quiet --shared --no-checkout . "$W/base" && git -C "$W/base" checkout --quiet --detach "$(git rev-parse origin/<test>)"
   ```
   Its task names `$W`, the full head, the base's full commit and `<S>`.
3. **The checker runs the checks** in `head/`:
   ```sh
   node <S>/checks/run.mjs --base <the base's commit> --baseline --out ../results.json
   ```
   It copies the lines into its hand-back's `checks`. The program gives the product's commands no GitHub key.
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
- **The budget is in a file on the test branch.** A change that raises a budget, narrows where a check looks, or edits the script that counts goes to a person (`run.mjs` lists such files as «touches what defines the checks»).
- **What is worth counting first,** when the person asks for quality: imports between parts that `brain/structure.md` forbids (a lint rule); a function's and a file's size; per screen, the largest paint (2.5 s), the layout shift (0.1), the page's weight; and, with test data of a real user's size, the slowest read of a screen (3 s).
- A rise under the budget is advice: the checker writes both numbers.

## 9. A database change: what is shown before its merge

1. **The way in is proven first:** from the place the change will be applied, the product's own command, as a dry run, lists **exactly this one change**. More than one, or none, is a finding: stop.
2. **Apply it to the test database by that command,** which records it. Applied any other way, it is one checked step in one transaction: refuse when it is already recorded, compare the text's hash with the file in the branch, keep the old definitions, and write the record in the same shape. Without the record, the next run refuses.
3. **Prove it twice:** the second run changes nothing.
4. **Prove a permission as the role,** through the product's API with that role's real grants, never as the owner or a service account.
5. **The code that runs today still works on it.** A table in use changes in three orders: add, move, remove.
6. **The person's yes for one database change is not a yes for the next.**

## 10. The film of an order (where the product has Playwright)

A film shows a person, in a minute, that the accepted checks work on the test site. **Unrun as a recipe: try it once on the product before you promise it.**

1. The builder puts `@order-<n>` in the title of each test of an accepted check.
2. The product's Playwright configuration reads two variables, once, by an order of its own: `outputDir: process.env.FILM_DIR ?? "test-results"`, and in `use`: `video: process.env.FILM_DIR ? "on" : "off"` and `baseURL: process.env.FILM_SITE ?? <what it is today>`.
3. After the merge, when the test site serves it, in a clean copy of the merge:
   ```sh
   FILM_DIR=<a folder outside the repository> FILM_SITE=<test site> npx playwright test --grep "@order-<n>"
   ```
4. Look at each video before you give it: made-up data only, the right role, no sign-in's value on the screen. Attach them to the order's `office:on-test` comment, or name in words why there is no film. A failure in a film is never cut out.
