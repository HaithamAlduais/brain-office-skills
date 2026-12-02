# The Brain and its office: one skill

One skill for an AI coding session (Claude Code, Codex, or any app that reads `SKILL.md` files). It gives a product a **Brain**, its memory and its way of taking orders, and runs every order through an **office** of AI workers, with the session as their lead.

## Install

```sh
npx skills add HaithamAlduais/brain-office-skills
```

This installs the skill `brain` into the current project, with its parts beside it. Run the same line again to update it. **If you installed the earlier two skills, remove the old `office` skill** (`.claude/skills/office` or `.agents/skills/office`): it is now part of `brain`.

## What a session does with it

Say what you want. The session reading the skill is the **master** from the start.

- **No Brain in the project yet:**
  1. It says so in one line, reads the project, and shows what it decided from it in one table you may correct: an existing app or a new one, the branches, the test site, the roles. It asks at most three questions, only where it would have to guess.
  2. It sets up GitHub: the default branch, 23 labels made beside any of your own, and the issue form.
  3. It writes the `brain/` folder from the real project. For a new app, it walks you through founding first.
  4. It lays down the `/brain` pages for Next.js, kept off the live site by a build guard.
  5. It opens one draft pull request, and merges it on your yes.
  6. Then it goes on with your order in the same sitting.
- **Each order:**
  1. The master questions it and writes it as a GitHub issue.
  2. It starts a separate worker in a fresh context for each role: a sketcher (pictures before and after, at 390 and 1280), fresh eyes, then, after you accept, a builder, and a checker that is never the builder.
  3. Every pull request is linked to its order (`Refs` / `Closes`), with its labels, milestone, assignee and reviewer. One status comment on the issue stays current.
  4. Where GitHub Actions cannot run, the checks run on the machine and are posted as statuses.
  5. The work is merged into the test branch on your word, after the checker's yes.
- **You may draw it yourself,** or say «let us change the sketch together»: your drawing stays as you drew it, and the office adds what the build needs.
- **An order half done** is taken up by the next session from what GitHub shows, in any app.
- **Several builds ready:** a merger proves them together, finds the ones that cross, and lands the rest as one batch; then a cleaner makes what landed simpler, with no behaviour changed.
- **«Set up the office»:** a background office that works ready orders while you are away. It can be Claude Code's routine, Codex's scheduled task, or Hermes, as the plugin in `skills/brain/hermes/` with a dispatcher that has no AI.
- **«Release»:** it follows your product's own path to live. It writes the way back first, and gives you the list of what only you can check.

A team's own issues and labels are never touched: the office works only on issues labelled `office`.

| File | Holds |
|---|---|
| `skills/brain/SKILL.md` | the spine: the master's rules, the entry, one order end to end |
| `setup-brain.md` | the decisions, the `brain/` folder, the closing check |
| `folder.md` | who may change which file of `brain/`, and the fixed forms of those written by hand |
| `founding.md` | a new app, from an idea to its first release |
| `questions.md` | from a wish to an order: how it is questioned, argued and written whole |
| `github.md` | branches, labels, the issue form, the fixed words, the exact commands, everything you may say, taking up an order someone began |
| `scheduling.md`, `clerk/` | the order of tasks with its reasons, and the program that computes it |
| `meetings.md` | the note of a day, a week and a release: facts, what waits for the person first |
| `business.md`, `watch.md`, `bake-off.md` | goals and rivals; the watcher and the improver; trying another model for a role |
| `pages.md`, `routes/` | the `/brain` pages, and their routes for Next.js as templates |
| `map.md` | the screen map: every screen named, pictured and kept current |
| `roles.md` | starting a worker in each app, and every role's text in full |
| `checks.md`, `checks/` | the checks by name, the programs that run and post them |
| `reviewers.md` | the severities, the eyes and their rules |
| `gates.md`, `templates/` | what must hold before a merge, guarded paths, GitHub's own rules ready to send |
| `batch.md` | the merger and the cleaner: the batch and the clean, step by step |
| `office-background.md` | the background office in Claude Code, Codex or Hermes |
| `release.md` | trying what is on test, and taking it to live |
| `lessons.md` | every rule learned, with its reason |
| `brain-ui/` | the page bundle, version 0.5.1 |
| `hooks/` | what a new session in the product is told first |
| `hermes/` | the office as a Hermes plugin |
| `tests/` (beside `skills/`, not installed) | the skill's own tests: `node --test tests/*.test.mjs` |
| `CONTRIBUTING.md` (not installed) | how the skill itself is changed, and what a session does when it finds it wrong |

## What the steps really need

- `git`.
- `gh`, signed in with write access to the project.
- `node` 20 or later.
- For the pages: Next.js with the App Router. Any other framework is named, never guessed.
- For pictures: a headless browser. Without one, the sketch is written in words and says so.
- For a background office in Hermes: Hermes Agent (by Nous Research), Docker, systemd user units with lingering, and `flock`, on a Linux machine or WSL that stays on.

## What was proven, and what was not

- **One order ran from its sentence to the test branch** on a scratch Next.js project, with earlier versions of this skill (up to bundle 0.3.1) and fresh sessions that had only the skill. The Brain was laid down, and a small change was sketched, read by fresh eyes, accepted, built, checked by a worker that did not build it, merged into `test`, looked at on a local build and pictured. The session that finished it asked the person 4 questions, in one message. Every place where the skill failed it was written down; most are mended here, and the mended text has not been run again yet.
- **The Hermes plugin has never run on a real Hermes with a real model.** It is tested against stand-ins of `gh` and `hermes` (`node --test "tests/hermes/*.test.mjs"`; the setup's need Linux).
- **The merger and the cleaner are new,** and unrun on a real project.
- **In Codex,** a person ran the master way on their own product: the role profiles launched, and one order went from its sketch through an independent review to a merge. The lessons of that hour are in `lessons.md`.
- **The page bundle** (an earlier version, 0.2.8) has served real pages on the author's own test site, for one product. The pictures of that product's screens were taken with 0.4.1.
- **Written and tested here, not used on a real product yet:** the clerk, the checks' programs, the routes' templates (a Next.js app was built and started with them, against a stand-in of GitHub), GitHub's rules, the release and the urgent lane.
- **The costs and limits** in `office-background.md` are estimates from list prices, read on 2026-11-29. Check them before relying on them.

**Use it first on a scratch project,** never on a real product, and watch one order end to end before you trust it.

## Licence

MIT: see `LICENSE`.
