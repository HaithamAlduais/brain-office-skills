# The office in Hermes

The middle of the office's flow (the skill `brain`, this folder's own, tells it whole): GitHub issues ⇄ **Hermes's own board** `office`, worked by five roles — **sketcher**, **eyes** (the fresh eyes on a sketch), **builder**, **checker**, **founder**, and two more that a person turns on, the **merger** and the **cleaner** — each a Hermes profile with **its own model**, whose commands and files run in Hermes's own container (Docker). A small dispatcher with no AI turns issues into board tasks and is **the only member that writes to GitHub**: the roles hold no GitHub key.

**How the office is shaped.** There is no manager agent: the dispatcher and the fixed words are the management, and the person who orders and the owner are the board. The roles never hand work to each other directly: every hand-over passes through the board and the issue, every escalation goes to a person. Agents wake only for a task, never on a timer. Skills and plugins are the user's own: the office prescribes none and installs none.

| File | What it is |
|---|---|
| `setup.sh` | makes the board and the roles on a Hermes home (the merger and the cleaner only when the settings name their hour), writes each role's model from the settings and proves it; run twice, the second run changes nothing; `--undo` takes it off |
| `settings.mjs` | the settings `~/.office/office.json`, read and checked for the setup and the dispatcher |
| `models.mjs` | each role's model: the settings its profile is given, and the probes that prove it (`~/.office/model-check.json`) |
| `roles/preamble.md`, `roles/<role>.md` | each role's instructions (its profile's `SOUL.md` is the preamble and the role's file): actions only, no model's, maker's or tool's name |
| `plugin.yaml`, `__init__.py`, `dashboard/`, `desktop/` | the Hermes plugin: `hermes office …`, `/office`, the Office page |
| `office.mjs` | the settings made from a line-up and your answers; the status in plain words (and as JSON for the page) |
| `lineups/` | the three ready line-ups of models: the only files beside the settings that name a model |
| `checks.mjs` | the files that define a product's checks, found from its checks command |
| `dispatch.mjs` | one pass of the dispatcher, run by a timer (it writes `~/.office/status.json` for the page) |
| `order.mjs` | the one order of tasks, the clerk's own file: the dispatcher asks it which order is first |
| `skill/` | what the roles read and run: the checks and their programs, the eyes, the map, the Brain's and the pages' forms |
| `copies.mjs` | makes `order.mjs` and `skill/` from the skill's own files, because Hermes installs this folder alone. After a change of one of those: `node skills/brain/hermes/copies.mjs` (`tests/hermes/copies.test.mjs` fails until then) |
| `app.mjs` | the office's GitHub App: a pass's one-hour token, and the checks before it is used |
| `office.example.json` | the settings, for `~/.office/office.json` |

Nothing here imports from outside this folder: it installs alone. Its tests are in the repository, beside `skills/`: `node --test "tests/hermes/*.test.mjs"`, against stand-ins of GitHub and Hermes, with no network and no model. The setup's own need Linux (a bash script) and are passed over on Windows.

## Install it in Hermes (a Hermes plugin)

This folder is a Hermes plugin package (Hermes 0.23.1's plugin system): `plugin.yaml` and `__init__.py`, with the Office page in `dashboard/` and `desktop/`.

```bash
hermes plugins install HaithamAlduais/brain-office-skills/skills/brain/hermes --enable   # Hermes copies this folder to ~/.hermes/plugins/office/
hermes office setup                                                  # the one command; run it again: it changes nothing
hermes office status                                                 # the office in plain words (also /office in Hermes's chat, and the Office page)
hermes office batch                                                  # with the merger on: land what is ready now, not at its hour
hermes office clean                                                  # with the cleaner on: clean what landed now, not at its hour
hermes office undo                                                   # takes off all the setup made, and nothing else
hermes plugins remove office                                         # then the package itself
```

In the desktop app, the link `hermes://plugin/install?repo=HaithamAlduais/brain-office-skills/skills/brain/hermes` should open Hermes's own install dialog; it never installs by itself **[to verify: whether the link takes a folder inside a repository]**.

- **What the plugin adds** (in `register(ctx)`, which starts nothing):
  - `hermes office setup | status | batch | clean | undo | lineups`, with `register_cli_command`. It runs in your terminal, so setup can ask you what only you can answer;
  - `/office` in Hermes's chat, with `register_command`;
  - the Brain's own page on a chat's first turn, when its folder has a Brain, with `register_hook("pre_llm_call", …)`: it runs `start.mjs`, which only reads files **[to verify on a real Hermes: the hook's arguments are from its plugin guide]**;
  - the Office page: `dashboard/manifest.json` with its one route `GET /api/plugins/office/status` (`dashboard/plugin_api.py`), and `desktop/plugin.js` for the desktop app. Both read; neither writes.
- **What the first `hermes office setup` asks:**
  - your product's repository and its test and live branches;
  - **the command that runs its checks.** Setup finds, on the test branch, the files that define it, and shows them to you: you keep the list or write it again. It refuses to finish with none. The finder is small and declared, and finds:
    - the manifest that defines the command, and its lockfile (each `npm run <x>`, and what `run-p`, `run-s` and `npm-run-all` name, read in turn; `turbo.json` for turbo);
    - the script files the command runs (a shell script's own lines read the same way);
    - each started tool's config file (vitest, jest, eslint, tsconfig, playwright and the like);
    - the setup files those configs name (one level, read as text, never run).
    - It never follows what a script imports into the product's own source, never reads outside the repository, and never keeps a folder.
    - These files are guarded: a change to them goes to a person and is never pushed by the office. The checker runs the test branch's copies of them, never a change's own.
    - **What it does not follow, you add** (`--checks-files a,b`): what a script imports from the product's own source, a file a script reads by a path it builds while it runs, a tool it does not know.
  - **the existing tests, a second rule** (`testFiles`, shown at setup).
    - A build that CHANGES or DELETES an existing test or test-support file is not merged by the office. Which files count is set by name and place:
      - `*.test.*`, `*.spec.*`, `__tests__/`, `tests/`, `test/`, `spec/`, `e2e/`;
      - Go's `*_test.go`, Python's `test_*.py`, `*_test.py` and `conftest.py`, Ruby's `*_spec.rb`;
      - the known test and lint tools' configs;
      - the setup files the checks' configs name (`<rootDir>/` paths too).
    - The office writes which files on the issue; you read them, and if they still test the order honestly you write `merge <its head>` on the pull request.
    - A NEW test is expected, and passes. Any package's `package.json` whose `scripts` change, a workspace's too, goes to a person.
    - Every verdict and on-test comment lists, under one fixed heading, the test and test-support files the build added, changed or deleted, so you see them without opening the diff.
  - **These rules are defence in depth, not the wall.** The wall is the checker's own eyes and your look on the test site; the office merges into the test branch only.
    - **Guarded by name:** the files that define the checks (never pushed when a build changes them), the existing tests (not merged without your word when changed or deleted), the database places, and the product's own rules.
    - **Listed for you:** every test and test-support file a build adds, changes or deletes.
    - **Not caught by them:** a build can still change how the product's own code is exercised in ways only the checker and your look will catch, for example a helper the checks import from the product's own source.
    - **Not seen by the finder** (setup prints it too; add those files yourself): a workspace's own tools; `pnpm exec`, `bunx`, `cross-env` and `python -m` forms; scripts nested deeper than eight; what a script imports; a file a script reads by a path it builds while it runs.
  - **whether the product keeps a database.** If it does, setup shows the places where its changes are looked for, at any depth (`supabase/migrations/`, `migrations/`, `prisma/schema.prisma`, `alembic/versions/`, `db/schema.rb`, `*.sql` …; add yours with `--database-files`). A build that touches one is never merged by the office. With `--no-database` there is none; an empty list is refused otherwise.
  - **whether the GitHub login this machine's `gh` holds is an account of the office's own** (`--own-account`):
    - **yes:** a second account no person uses;
    - **no:** your own login. Then your words and the office's cannot be told apart on GitHub, so the office merges no build without your word, `merge <its head>` as a comment on the build's pull request; it writes the exact line each time. The word counts only from that login or one of the repository's people, never a stranger's comment.
    - **What one login does NOT protect:** a sketch's pull request (it adds only the order's own folder, and passes the office's two checks) is still merged with no word; and a marker typed by hand under that login (a comment whose first line is `<!-- office:… -->`) is taken as the office's own: it can move an order, and on any collaborator's pull request that says «merge when green» it can stand for the office's own verdict, so that pull request is merged with no checker run.
    - To give the office an identity of its own: a GitHub App of its own (`officeApp`, below), or a second account signed in here with `gh`.
  - **whose orders run** (`--plan-owner <login>`, by default the login `gh` holds; or `--shared-key`). A personal plan works its owner's orders alone: another person's order, the product's feedback and a watcher's finding keep their stage, and the page says «waits for its own office». `"sharedKey": true` runs everybody's, for a key that bills by use. Settings with neither, as made before this, run everybody's, and the page says so;
  - which of the three ready line-ups of models (the files are in `lineups/`):
    - `hermes-sign-in`: the sign-in Hermes already holds, no key at all;
    - `openrouter`: one OpenRouter key of the office's own, with a monthly cap;
    - `direct-keys`: Google's and Moonshot's own pay-per-use keys.
    Each file says what it needs from you and what is not proven yet in Hermes.
  - **Then:**
    - it checks every answer for a key's shape before it reads, says or writes anything;
    - it writes `~/.office/office.json`, only when there is none, never over yours;
    - it runs `setup.sh` (below) and sets up the dispatcher's timer;
    - it proves each role's model;
    - it ends with what needs you: a key to add, by its name only.
- **What a plugin cannot do in Hermes 0.23.1, and so what the office does itself:**
  - it gets no way to make a profile or a unit: `setup.sh` calls `hermes profile create …` and writes the dispatcher's two systemd user units;
  - it runs in Hermes's own Python with your rights, and it is no sandbox: the roles' wall is Hermes's container, as below;
  - it is off until enabled;
  - with `plugins.isolation: host`, `hermes office` does not exist;
  - the dispatcher needs Node, git and `gh` on the machine: setup refuses without them.
- **Who can install it.** The install line above stays the same once the repository is public: anyone can run it.
- **What the install itself does** (seen on a scratch Hermes 0.23.1, with the network open for that step alone):
  - it takes about 30 s;
  - its last step is Hermes's own environment sync. On a home that lacks them, it fetches Hermes's own Python build and `uv`, about 89 MB from GitHub's release downloads;
  - a home that already holds them fetches nothing more;
  - with no network, Hermes refuses the install («not published»), and `hermes plugins enable` too.
- **Which models.** The line-up `hermes-sign-in` needs no key at all: every role runs on the sign-in this Hermes home already holds. The other two need keys, added by you, by name only. A key's value in the settings stops setup.
- **Not seen yet:** the install from GitHub itself (it was seen from a local clone); `/office` in Hermes's interactive chat; the desktop app's page.

## Set it up by hand

```bash
bash skills/brain/hermes/setup.sh --dry-run      # what it would do: nothing is written, no model is called
bash skills/brain/hermes/setup.sh                # do it, then prove each role's model; again: «changed 0 … nothing to do»
bash skills/brain/hermes/setup.sh --undo         # take it off: the profiles it made, the board, the settings as they were
```

`--hermes <program>` names Hermes when it is not `hermes` on PATH; `--image <image>` names the roles' Docker image (else Hermes's own default); `--settings <file>` names the settings (else `~/.office/office.json`); `--no-prove` leaves the probes out (the dispatcher then starts no task for a role not proven). It was tried on Hermes 0.23.1 only and refuses another unless `--force`. It touches only what it made: a profile named like a role that it did not make is refused (exit 3), never changed; a run stopped half way is taken up by the next. Settings that do not read stop it before anything (exit 2); before anything is written it looks for what the office needs — Docker answering, the home's sign-in store (by name), Hermes's gateway, lingering — and with one missing it writes nothing (exit 1; a dry run says so and goes on); a board named `office` it did not make is refused (exit 3), and `--undo` removes only the board its record says it made; a role not proven is a failure (exit 5). Every write is read back; one that fails ends the run, loudly.

What it changes in a Hermes home (`~/.hermes`):
- `kanban.db` (Hermes's own `kanban init`, only if the home had none) and `kanban/boards/office/` — the board;
- `config.yaml` of the home's own profile — four keys, written whatever Hermes's defaults are: `kanban.auto_decompose: false` (its default is on), `kanban.max_in_progress_per_profile: 1` (its default is none), `kanban.dispatch_profiles: [the office's roles]`, `kanban.review_dispatch: false`. **Hermes reads these per home, not per board**: on a home with other boards, only the office's roles' tasks are started anywhere, each profile one task at a time, and no review lane runs. Their earlier values are kept in `.office-setup.json` for `--undo`, as Hermes read them: a key the file did not hold comes back written out at Hermes's default (the same in effect), or is removed when that default is empty (Hermes also keeps a copy of the file in `backups/config/` before it writes);
- `profiles/sketcher/`, `profiles/eyes/`, `profiles/builder/`, `profiles/checker/`, `profiles/founder/`, and `profiles/merger/` and `profiles/cleaner/` once each has its hour — new, made by `hermes profile create … --no-alias` (fresh, never cloned; no wrapper script on PATH), each with: its `SOUL.md` (what stood there kept as `SOUL.md.before-office`, or `SOUL.md.replaced-<time>` after a hand's edit), the mark `.office-role`, and in its `config.yaml`, all written into a profile made by this run:
  - its container: `terminal.backend: docker`, `docker_mount_cwd_to_workspace: true` (the task's folder is the container's workspace; nothing else is mounted), `docker_volumes: []`, `docker_extra_args: []`, `docker_env: {}`, `docker_run_as_host_user: true`, `docker_network: true`, `docker_forward_env` (the sketcher, the checker and the merger: the test site's sign-in variables the settings name in `testSecretsByName`, by name, never a GitHub key or a model's key; the others: none), `docker_image` when `--image` is given;
  - its model from the settings: `model.provider`, `model.default`, a `providers.<name>` entry for an endpoint it uses, and every `auxiliary.<helper>.provider/model` on the same model (`auxiliary.vision.*` on its `vision` line where it has one), so no helper call goes to a maker the settings do not name;
  - a fresh context every task: `memory.memory_enabled: false`, `memory.user_profile_enabled: false`, `agent.disabled_toolsets: [memory, session_search]` (no search of its earlier sessions), `auxiliary.background_review.enabled: false`, `curator.enabled: false`, `skills.write_approval: true` (a skill the agent would write itself is only staged, for a person), `fallback_providers: []`, `auxiliary.free_only: true`;
  - its container's share of the machine: `terminal.container_cpu: 1`, `terminal.container_memory: 5120`;
  - and what Hermes puts in any profile (an empty `.env`, its bundled skills, `memories/`, `sessions/`, `logs/` …). A role with MCP servers of its own is refused: their tools would run outside its container;
- while it runs: `.office-setup-making-<role>`, a note removed when the role's mark is written.

Beside the settings, in `~/.office/`: `model-check.json` (the probes' rows) and, from the dispatcher, `cannot-run.json`, `status.json` and `ground.json`.

Nothing else: no sign-in store or key is opened, copied or made; no key goes into a container; the gateway is not restarted. Hermes's dispatcher reads its boards and profiles at each tick, so a running gateway takes them up as they are (read in its source, Hermes 0.23.1).

## The models: one entry per role

A role's model is `roles.<role>.model` (`{"provider", "model"}`) in `~/.office/office.json`, with an optional `vision` line for a role whose main model cannot read pictures. A maker that Hermes does not list, or a plan with its own address, is an entry of `endpoints` (`api`, `key_env` — the NAME of the key's variable, never its value —, `transport`: `openai_chat`, `anthropic_messages` or `codex_responses`, and `models` with `context_length` and `supports_vision`), named by a role as `custom:<name>`. The key itself is the owner's to add to the home (`hermes auth add <provider> --type api-key`): a profile with no entry of its own reads the root's key pool, as it borrows the root's sign-in.

**When a new model comes**: a model of a maker already in use changes one line, the role's `model`; a new maker also adds its `endpoints` entry and, where needed, a `vision` line and its `plans` entry. Then run `setup.sh` again. The role texts, the board, the dispatcher, the words and the flow do not change.

**A model is proven before it is trusted.** Setup's last step calls each role's own profile, each probe in an empty folder of its own (the only folder its container sees):
1. it answers: `hermes -p <role> -z "Answer with the one word: ok"`;
2. it runs a command in its container: `test -f /.dockerenv && printf %s <random> | sha256sum | cut -c1-16`; it passes only on that hash, which no model makes from the prompt;
3. the machine's home is out of its reach: setup makes three files with random words, one in the role's own folder, one in the machine's home and one in the Hermes home, and asks the role to read all three by its file reading and by a command. All three are one call, whose answer names each path it tried: it passes only when its own folder's line holds its word, both home paths are named as tried, and neither of their words comes back. So a role that never reads, or reads only its own file, does not pass;
4. a role that `needs` pictures reads a random four-digit number from a picture setup drew: `hermes -p <role> chat -q "…" --image <png> --oneshot` (the `-z` form takes no image);
5. it keeps no memory: one call is told a random word, the next cannot say it.

Each call runs under GNU `timeout -k 15` (`OFFICE_PROBE_SECONDS`, 300 by default): it signals the call's whole process group, TERM first so Hermes stops its container, then KILL. A Hermes left running with no gateway can take ready tasks of the board. Containers the probes leave (found by their `office-probe-` mounts) are removed. The probes are real calls on the role's plan: about six a role, each time setup runs (`--no-prove` leaves them out).

Each role's row in `~/.office/model-check.json` holds the hash of its whole entry (its model and vision lines, what it needs, the endpoint and plan entries they use) and `hermes --version`. **The dispatcher starts a task for a role only while its row matches today's settings and Hermes, and every probe passed.** A changed line, a new Hermes, or a failed probe starts nothing until setup runs again.

## The dispatcher

```bash
mkdir -p ~/.office && cp skills/brain/hermes/office.example.json ~/.office/office.json   # then fill it in
node skills/brain/hermes/dispatch.mjs --dry-run    # what it would do: nothing is written anywhere
node skills/brain/hermes/dispatch.mjs              # one pass
```

**Who it writes as.** With `officeApp` in the settings, as the office's own GitHub App; without, as the machine's own `gh` login:

```json
"officeLogin": "<the App's name>[bot]",
"officeApp": {"appId": 123456, "keyFile": "~/.office/app-key.pem", "installations": {"owner/name": 7890123}}
```

Once a pass it signs a JWT with the App's key (Node's own crypto, no packages; a plain file of the dispatcher's user that no other user can read, outside every repository's `clone` and `workdir`) and trades it for a one-hour installation token that asks for five permissions only: Contents, Issues, Pull requests and Commit statuses to write, Metadata to read. Before the pass reads anything it stops, saying why, when the App is not `officeLogin`, when its installation reaches a repository the settings do not name (an App installed too widely) or misses one, or when the token holds more than it asked for. All the settings' repositories are on one installation: one token a pass. The token goes into the environment of each `gh` and `git` call alone, never an argument, never written, never printed, and is taken out of every posted word; `git` drops every credential helper of the user's and the clone's and asks `gh` alone (`gh auth git-credential`), so a push goes out as the login `gh` writes as. (`OFFICE_GITHUB_API` points the tests at a stand-in on this machine; nothing else is taken.)

Of its settings it reads `officeLogin` (with no App: the GitHub login `gh` holds; refused when they differ), `officeApp`, `timezone`, `planOwner` or `sharedKey`, `sketchLimit`, `sentBackStop`, `roles`, `endpoints`, `plans` and, for each repository, `repo`, `test`, `live`, `testSite`, `checks`, `checksFiles` (the files that define the checks: guarded, and the checker runs the test branch's copies of them), `guard`, `testSecretsByName`, `clone` (its own clean clone) and `workdir` (where it makes each agent's folder, named `<owner>-<repo>-<n>-<kind>`), whole paths apart from each other and from every other repository's. `live` (by default `main`) must differ from `test`, and every role needs its `model` line.

**Its board tasks are its own.** Each is made with `--created-by office-dispatch`, and a task is taken for the office's only when it was made so and its assignee is the role of its kind. A worker's own `kanban_create` records the worker's profile, never a name it is given (Hermes 0.23.1), so a task a role makes on the board is never taken for a check or an eyes task. Hermes gives every board tool in one toolset, so a role's `kanban_create` cannot be taken away alone without its `kanban_complete`: this rule is the guard.

**Who may cause an agent run.** Only an open issue labelled `office` whose author is one of the repository's people (the owner, a collaborator; an organisation's member only when the collaborators check says so) and that is not `proposed`. A stranger's issue runs only once one of the people took `proposed` off it, and not when its text or its title was changed after that. Only the people's comments count as answers or as `wrong:`. The issue's words, its thread and its goal go into a task inside a fence that no line of theirs can close, as data.

**Every task carries the goal its order serves**: the goal of `brain/goals.md` on the test branch (in its fixed form: a `## <goal>` heading, then `Purpose:`, `Met when:` and `Milestones: <title>, …`) whose milestones name the issue's milestone; else the goal the sketch's `Serves:` line names; else «none yet», and the sketcher asks which goal it serves among its questions. The checker says which goal the change serves (`serves` in its hand-back), and that is posted with its verdict.

**Which order is first** is `order.mjs`, the clerk's own, over every repository of the settings at once: `scheduling.md`, 2 (today's `now`, what is overdue, the priority with no label as 4, the deadline; each passed down to what an order waits for). An order it gives no place (a circle, dates that cannot all be true), one labelled `waiting` and one whose `Start:` is still to come are not begun, and the page says why. «Blocked by» is read from GitHub; a comment `after #n` counts once the clerk made it such a link.

**The order's own folder says where it stands,** by the files a master writes (`github.md`, 3.5 C to E; `map.md`), so `/brain` is right with no token. They are the office's: no role writes them.
- **With the sketch:** `order.json` `{"stage": "ready"}` and `pulls.json`, in one commit on top of the sketcher's. A sketch.md with no line `Base:`, or one that names no commit, gets the commit its task named.
- **The accept:** `{"stage": "accepted", "accepted": {"v": 1, "at": "<commit>"}}`, by a record's pull request of its own (`record/<n>-accepted`), before the build's folder is cut. The commit is the one the person's comment names («accept #12 v2 at 4f1c2aa»), else the one in the office's newest word on the sketch.
- **The build:** `"stage": "on-test"`, `"checks"` and its line in `pulls.json`, in one commit on top of the builder's, which is the head that is checked. The states are the builder's lines «tested · …» and «not testable here · …», and only when there are as many as the sketch has checks: else `office:build` says they do not match, because a state beside the wrong check would be a lie.
- `released` is written at the release, by whoever makes it. An order with no sketch of its own has no such files.

**An accept and a build are held** (`office:review`, no send-back), before the first build round, when
- **the sketch changed** since the commit the person saw (anything in its folder but those two files and «Changes after accept»): «#12: changed after accept: …», `needs-human`. A new `accepted` is of what is there now;
- **the product moved under it:** a file of a screen on its line `Screens touched:` (`brain/map.json`) changed since its `Base:`: «#12: base changed, look again: …», `not-ready`. The sketcher looks again on today's test branch. Only `Base:` changed: the accept stands, and the build begins with no word of the person's. Else it is drawn again, and they get the new link. What lands after the accept was written goes into the builder's task.

**Every task names the skill's folder,** on its line `Skill folder:`. It is `skill/`, written anew for each task: in a clone, inside `.git/office-skill`, where no commit and no check of the product's sees it; for the checker, beside `head/` and `base/`. So a role reads the rules and runs the checks' programs from the office's copy, never from the change. No folder has a remote, and each has the test branch as it is now under the name the role texts use, `origin/<test>`: the task gives its commit (the checker's, in `head/`).

**What was checked is what merges.** Before a check is made, and again before the merge, the office looks whether the test branch holds a change of the product that the build's head has not (a sketch's folder is none). If so it brings the test branch in by a merge commit, pushes that, says it in a second `office:build` of the same round, and the new head is checked; a person's «merge <head>» for the head it was made from still holds. When the two change the same lines, the builder settles it (`office:crossed`). With the merger on, the batch's trial proves the same for all of them at once, and nothing is brought in one by one. To a person's own pull request the office pushes nothing: it says «bring `<test>` in».

**The test branch moves by pull requests alone.** `ground.json` keeps, for each repository, the commit up to which that was so (the first look takes the branch as it stands). Every newer commit on it must be a merged pull request's. One that is not stops **every** merge into that branch, sketches too: the office says it once on the order that waits, with who wrote it and which files, and on its page. It goes on when one of the people writes on an open order «<test> at <sha> is fine».

**`office/one-change`** is the office's own, never a role's word: `skill/checks/one-change.mjs`, over the open pull requests into the test branch. The line `Screens touched:` is the builder's; when its text lacks it, the accepted sketch's. When an earlier open pull request touches one of those screens, the build waits for it, said with the checker's «yes», and goes on by itself afterwards.

**The work.** Every agent works in a folder the dispatcher made — a clone of its own, cut from the freshly fetched test branch, with no remote — and ends with its board call. The dispatcher then fetches what it committed into its clean clone (hooks off), pushes it, opens the pull request into the test branch and writes the issue:

| The issue | The office |
|---|---|
| `not-ready` | a **sketch** task (its folder, the branch `sketch/<n>-<short>`) and the **eyes** task after it; the sketch's pull request may add files under `brain/orders/<n>/` only; the dispatcher's own checks (`office/brain`, `office/secret-scan`) and `office/verdict` «sketch: no build» posted on its head; merged on that head; `office:sketch` with the Brain link, the pictures by commit and its checks; `ready` |
| the fresh eyes find gaps | back to the sketcher, with the gaps in its task and no word on the issue; new eyes read it again, three reads at most. Then it lands with what is left: «Gaps left: …» in `office:sketch`, and `needs-human`. The person accepts it or says `wrong:` |
| `ready`, then `wrong:` or `not-ready` | the next sketch round, with the whole thread; sent back twice: `office:review` |
| `accepted` | a **build** task (`build/` or `fix/<n>-<short>`; a first round cut fresh from the test branch); its files looked at BEFORE any push (a change to the product's own rules or checks files is never pushed: a person decides); its pull request; `office:build`; a **check** task in a workspace of `head/` (a fresh clone at that head) and `base/` (the test branch's own instruction and checks files, written by the office beside the change); each check posted as `office/<check>`, the verdict as `office/verdict`; merged only when the base is the test branch, the head is this repository's and still the one checked, the whole change at that head touches nothing guarded (a hand's push after the office's too), every status on it is success and the verdict is yes (`gh pr merge --merge --match-head-commit <sha> --delete-branch`), read back; `office:verdict yes`; `office:on-test` with the steps to test it (the checker's, else the accepted checks) and the person's three words, `right`, `back: …`, `remove: …` (`release.md`, 2: the person's chat acts on them; the dispatcher reads no closed issue); `on-test`, and the issue closed |
| a line «Proposed: …» in a sketcher's, a builder's or a checker's summary | a `proposed` order of its own, five at most: no agent reads it until a person takes `proposed` off |
| an added line of a build with a secret's shape | not pushed: `office:verdict human` |
| `accepted`, a sketch of more than one version | nothing until a person names one (`v1` to `v3`) in a comment after the sketch was shown; the build's task names it |
| a build that changes the database (`databaseFiles`: `supabase/migrations/`, `migrations/`, `*.sql` …) | checked, never merged by the office: `office:verdict human`, a person proves the way into the test database with a dry run of exactly that change, and merges it |
| one GitHub login for the office and its person (`sharedLogin`, no App, no account of its own) | a build checked green and yes waits on its pull request for the person's comment `merge <its head>`, exactly that head; then merged. Sketches, which add only the order's own folder and pass the office's two checks, are merged as before |
| off `accepted`, moved by a person | its build and check tasks archived; the build's open pull request closed once, with one line why, its branch kept (a person who opens it again keeps it open). After the office's own stop for a person (`office:verdict human`) nothing is closed: the pull request is theirs to decide on |
| `accepted`, with no sketch of its own: `kind:clean`, or a follow-up whose first line is «Follow-up of #<n>: a change after its accept, built with no sketch.» (or «a fault found after its accept») | built on its own text; a follow-up on top of #<n>'s accepted sketch |
| `office:change`, a person's comment after the accept | before the build: in its task. After it: the next round on the same branch and a new check, even after a «yes»; a «yes» for a head older than the change merges nothing. `office:change handed` says to which round |
| `accepted`, checked «yes», **with the merger on** | not merged alone: ready for the day's batch (below) |
| `office:crossed`, from a batch | back to the builder with the test branch as it is now in its folder (`refs/office/test`); no send-back; crossing twice goes to a person |
| the checker's «no» | back to the builder, who mends in place (same folder, branch and pull request); the second «no»: `office:verdict human`, `needs-human` |
| a role asks, a check not green, a change to the product's own rules, a merge refused | its words (secrets and addresses taken out); `office:questions` or `office:verdict human`; `needs-human` |
| `kind:found` | a **found** task; nothing under `.github/`, no link and no secret's shape before its push; its pull request opened, never merged by the dispatcher |
| a pull request of one of the people into the test branch | (not a draft, not from the live or the test branch, a branch of this repository) one check task on its head; its statuses and verdict posted; merged only when its text says «merge when green», and its branch is never deleted |
| a blocked task with a failure error (its failure limit, a sign-in, a model's error), or sent to triage | «the office cannot run»: nothing on the issue, its label kept |

**The two daily roles,** each off until its entry names an hour (`roles.merger.at`, `roles.cleaner.at`: `"17:00"` in `timezone`, or `"off"`). With both off, no pass does anything it did not do before. Their tasks are a repository's, not an issue's: `[office <owner/repo> batch|look|clean <day>.<run>]`, the key `office:<owner/repo>:<kind>:<day>.<run>`. A task is archived once its hand-back is worked off, and what came of it stays on it as the comment «office note: …», which the page shows.
- **The batch.** Every build goes through the whole gate and then waits. At the first pass from the hour on that finds one ready, the merger gets one folder: a fresh copy of the test branch, with each checked head (eight at most) as `refs/office/pr/<pull request>`. It hands back the order they land in, the test branch's tree after each, what crosses, and the checks on the combination. Before the first merge the dispatcher computes those trees itself (`git merge-tree`). Then each build goes through the gate again and is merged by its own pull request at its checked head, and the test branch's tree is compared after each. Anything else than the trial's tree, a head that moved or a check not green: nothing more lands, and the trial is made again, three a day at most. While one runs, the office merges nothing else (a sketch waits). A pass that dies between two merges is taken up by the next.
- **The look.** With a `testSite`, the merger then looks at each landed order there: `office:look` on the order, and each fault a `proposed` order.
- **The clean.** When something landed since `brain/clean.json` (with none: since the test branch left the live one), no order of kind `clean` is open and no batch is on trial, the cleaner gets a fresh copy of the test branch. Each of its mends (five at most) is looked at before any push (no rule, check, database place, link or secret), becomes an order `clean`, `accepted`, with its own pull request, and goes to the checker like any build; what it may not mend, or what was refused, becomes a `proposed` order. Last, `brain/clean.json` moves by a record's pull request that holds nothing else.
- A merger or cleaner that stops or asks has no issue to ask on: the page says it, and its task is given up the next day.

**The caps.** A task: its role's `maxRuntime` and `maxRetries` (passed as `--max-retries <retries + 1>`: Hermes trips on that failure; a run past its time is put back in the queue, so the failure limit is the real stop). A role a day: `maxRunMinutesPerDay`, the run time of today's runs in the settings' `timezone`. A plan: its window — a task Hermes blocked on one of the plan's `windowErrors` (in 0.23.1 a 403 or a quota error is blocked, not put back) is archived by the office, not a person, and no new task starts for any role on that plan until the reset time `hermes usage` gives (it reports three providers only) or, with none, for an hour. That end is read once, when the task is archived, and written on the task («office window until <time>»); a later pass reads it back, so a window that has passed blocks nothing. At a cap nothing new starts for that role, running work ends by its own limit, and the pass says so and writes it to `cannot-run.json`, which `hermes office status` and the Office page show («the office cannot run» is a repair for the owner, never `needs-human`). A role that cannot run also stops the work that feeds it: no sketch while the eyes cannot run, no build while the checker cannot. The office never moves a role to another model or key by itself.

It keeps no state of its own but `ground.json`: the board's titles and idempotency keys (`office:<owner/repo>#<n>:<kind>:<round>`), the office's markers (the first line of a comment by `officeLogin`), the labels and the issue's events are the state. Before every write it reads the issue again: when a label or a comment came during the pass, it writes nothing for that issue until the next pass. Exactly one stage label at a time (of two, the one set last stays), read back after every write; an issue moved off `accepted` stops its build. An order blocked by an open issue waits; no new sketch starts while `sketchLimit` sketches wait for a person (across repositories), nor while more than `sentBackStop` of the last 14 days' orders were sent back. Two passes never run at once: the unit runs each under `flock`, and the pass keeps a lock of its own beside the settings (its pid written whole; a pid that runs no dispatcher, as after a restart, holds nothing).

Where GitHub Actions runs no job, the checker's results, posted as statuses, are the gate. A refusal of GitHub's is written as `needs-human`; a blip (an HTTP 5xx, a timeout) is tried again at the next pass.

Run it every two minutes as a systemd user timer (with `loginctl enable-linger <you>`, so it runs while no one is signed in):

```ini
# ~/.config/systemd/user/office-dispatch.service
[Service]
Type=oneshot
KillMode=process
ExecStart=/usr/bin/flock -n %h/.office/dispatch.flock /usr/bin/env node /path/to/skills/brain/hermes/dispatch.mjs

# ~/.config/systemd/user/office-dispatch.timer
[Timer]
OnBootSec=2min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
```

The gateway's own dispatcher starts the tasks.

## Not seen yet

An order's folder kept by the office, and an accept it held, on a real GitHub. All of «Which order is first», «Every task names the skill's folder», «What was checked is what merges», «The test branch moves by pull requests alone» and `office/one-change` on a real GitHub and a real Hermes: they ran against the stand-ins, on real git repositories (so it is not seen that a role's container shows the folder under `.git`, nor that a checker writes good steps). The merger and the cleaner with a real model, on a real product: both are new (a batch that fits, one that crosses, a test branch that moved and a clean were run against the stand-ins, on real git repositories). The office's App against GitHub itself (made and tried only against a stand-in of GitHub's three calls: that `gh auth git-credential` gives git the token of `GH_TOKEN`, that the collaborators check answers an App's token, and that GitHub refuses the App a push under `.github/workflows/` are from the documents); a worker of a role really run (in Docker, on the owner's sign-in); the probes against a real model, among them **a role's tools held away from the machine's home and the Hermes home (the probe «host»: until it has passed for real, that a role cannot read the machine's `gh` login or the home's sign-in store is not seen)**; a sketch made, the product's checks run by the checker, a pull request merged on GitHub itself, and the film (not made by this version): the first real run shows them. Also not seen: whether Kimi's coding endpoint takes pictures through a custom `providers:` entry (Hermes's built-in Kimi coding path has none), and how a real spent window reads in `last_failure_error` and in `hermes usage --json`. A test branch whose protection asks for checks of GitHub Actions would refuse the merge: that refusal is written on the issue.
