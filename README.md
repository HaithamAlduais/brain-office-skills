# The Brain and the office: two skills

Two skills for an AI coding session (Claude Code, Codex, or any app that reads `SKILL.md` files). Each is one self-contained file that a session reads and carries out step by step.

What the steps really need:
- **Both skills:** `git`; `gh`, signed in to GitHub with write access to the project; and `node` 20 or later.
- **The `/brain` pages:** a framework the brain skill has a route for. Today that is Next.js with the App Router. For any other framework, the skill says so and asks you for the router's file.
- **The sketches' pictures:** a headless browser. Without one, the brain skill writes the sketch in words and says the pictures were not made.
- **The office on Hermes:**
  - Hermes Agent (by Nous Research), with Docker;
  - systemd user units with lingering on, and `flock`, on a Linux machine or WSL that stays on.

## Install

```sh
npx skills add HaithamAlduais/brain-office-skills
```

This installs both skills into the current project, for the apps you choose. The skills tool's own documents also give `-g` (for every project) and `--skill brain` or `--skill office` (only one); those flags were not tried here.

## What each skill does when a session reads it

### `brain`

The session gives the project a **Brain**: its memory, and a way of taking orders.

1. **The questions:** it asks only what the project cannot tell it. These are: is this an existing app or a new one, which branch is the test branch and which is the live one, and where the test site is.
2. **GitHub:**
   - it sets the default branch to the test branch;
   - it tells you the clicks for branch protection;
   - it makes 22 labels with exact names and colours;
   - it adds the issue form.
3. **The `brain/` folder:** the session writes it from the real project. It holds the goals, roles, journeys, rules, decisions, design, data notes, structure and memory, and a generated map of the screens. For a new app, the session walks you through founding instead.
4. **The `/brain` pages:** the session lays down the pages on the test site, from the page bundle shipped in `skills/brain/brain-ui/`.
   - It writes the route for Next.js.
   - It adds a guard that keeps the pages off the live site.
5. **One draft pull request** into the test branch holds all of it.
6. **A closing table** lists what exists, what the session saw with its own eyes, and what it did not see.

After that, every wish goes the same way: it is questioned, written as an issue, sketched (pictures before and after, at phone and desktop width), accepted by a person, built, checked by another session, and merged into the test branch. Only the owner releases to the live branch.

### `office`

The session becomes the office's **master** at once. Say an order and it starts: there is no setup first.
- The master writes the order as an issue.
- It starts a separate worker for each role in turn, each in a fresh context: the sketcher, the fresh eyes, then (after you accept the sketch) the builder, and a checker that is never the builder.
- It holds the GitHub writes, and tells you where the order stands as it goes.

Say «set up the office» at any time for a background office, which works ready orders while you are away. It comes in two kinds:
- Claude Code's routine or Codex's scheduled task;
- Hermes, as a plugin (in `skills/office/hermes/`) with a dispatcher that has no AI, on a machine that stays on.

The office needs a project that already has a Brain.

## What was proven, and what was not

- **Neither skill has been run by a fresh session on a fresh project.** The steps come from work done by hand on real projects, but no session has yet carried out either file from start to end.
- **The Hermes plugin has never run on a real Hermes with a real model.** It was tested against stand-ins of `gh` and `hermes`. Its tests are not published here yet.
- **In Codex,** a person ran the office skill as far as five role profiles launching. A whole order through the master has not been run in any app.
- The page bundle (`brain-ui/`, version 0.2.8) has served real pages on the author's own test site, for one product. It has not been tried on any other.
- The bundle's tests and the plugin's tests are not published here yet.
- The costs and limits in the office skill are estimates from list prices, read on 2026-11-29. Check them before relying on them.

**Use them first on a scratch project,** never on a real product. Watch one order go through end to end before you trust either skill.

## Licence

MIT: see `LICENSE`.
