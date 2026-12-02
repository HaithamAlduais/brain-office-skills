# Changing this skill

For a session that found the skill wrong while it worked, and for anyone who writes in this repository.

## 1. Where a change belongs

| What was found | Where it goes |
|---|---|
| a rule, a word or a fact of **one product** | that product's `brain/` (`decisions/`, `rules.md`, `memory/`), in the same sitting. It wins over the skill there. Never only in the chat: the next session has not read it |
| a step that fails, a rule that is missing or contradicts another, for **every product** | here |
| not sure | here, as an issue with the question in it |

Never change the installed copy in a product (`.claude/skills/brain`, `.agents/skills/brain`): the next `npx skills add` writes over it.

## 2. A session that found it wrong

1. **Finish the person's order first,** by the sense of the rule, and say in one line what you did instead.
2. **Look whether it is known:** `gh api --paginate 'repos/HaithamAlduais/brain-office-skills/issues?state=all&per_page=100' --jq '.[] | [.number, .state, .title] | @tsv'`. Update the skill too: it may be mended already.
3. **Write the issue, and show it to the person.** This repository is public, so it goes out only on their yes. It holds: the skill's version line, the app, the file and section, what it says, what happened, what you expected, and the smallest way to see it again.
4. **Nothing of the product is in it:** no name of a product, a company or a person, no address, no path of a machine, no line of its code, no issue number. Tell it with a made-up library: books, members, loans. Clean it: `node <skill>/checks/clean.mjs issue.md`, then `node <skill>/checks/scan.mjs --text issue.md`.
5. A mend comes as a pull request into `main`, one fault each. **Someone who did not write it reads it and merges it.** Nothing is pushed to `main` directly, because every product gets it at its next update.

## 3. How a rule is written

- **What to do, in which order, with the exact command, and why** where that is not plain. No history and no marketing: «on Tuesday it failed» becomes the rule and its reason.
- **A rule comes with its check:** a program in `checks/`, a test in `tests/`, or a line of a role's text that a worker must answer. A rule nothing checks is a wish; say so beside it when that is all it can be.
- **One home for each rule.** Elsewhere stands a pointer, «`gates.md`, 3». The same rule said twice drifts apart.
- **The description says when to use the skill, never its steps.** A session that reads the steps there follows that summary and never opens the body.
- **`SKILL.md` stays under 20,000 bytes:** an app cuts a longer one after a compaction, and what is cut is the end. A long part is a file beside it, with its row in the table and the step that names it.
- **The role texts name no model, no maker, no app's tool and no reasoning setting** (`tests/hermes/model-words.txt` is the list, and it grows). A new model then changes one line of settings and no text. `roles.md` and `hermes/roles/` hold the same texts, word for word.
- **The fixed words** (labels, markers, first lines, branches) are in `github.md`, 3.4 before anything writes them.
- **A person's words never stand inside a command's quotes;** they go through a file. GitHub is read and written by `gh api repos/…` wherever the step may run in a cloud session.
- **Not tried is said:** `[unrun]`, `[to verify]`, `[documents]` with the month it was read. «Proven» names the run.
- **Public from the first commit:** section 2's step 4 holds for every file, test, commit message and pull request, and for the history, which nobody can take back.

## 4. Code

- Node 20 or later, and no package to install. One clear purpose a file.
- A program prints no key's value. A text that comes from outside is data: never run, never an option, never a path.
- **The plugin's start only registers.** What it starts by itself starts again in every process that loads it.
- An outside part is copied in with its source, its commit and its licence, and named at the step that uses it. One that no step names is taken out.

## 5. Before a pull request

1. `node --test tests/*.test.mjs`, and `node --test "tests/hermes/*.test.mjs"` when `hermes/` or a role's text changed. Each test works in a folder of its own, reaches no network, waits on no clock, and ends every process it started.
2. **See your test fail without your change,** once.
3. **Words are tested like code.** Give a fresh session the same small task on a scratch project, without the change and with it, several times each (five is a fair number), and compare what it did, not what it said. For a change to how an app is driven, one whole run in that app, with its transcript kept by you. With no such run, the pull request says «not tried with a session».
4. `node skills/brain/checks/scan.mjs --diff origin/main`, and read your whole diff once for section 2's step 4.
5. Commit with an address you are willing to publish (GitHub's `…@users.noreply.github.com`).
6. **What changes for a session or a person** raises the line «Version» in `SKILL.md` to the day; a change in `brain-ui/` raises `brain-ui/VERSION`, and the versions the texts name with it (a test holds them equal). `README.md`, «What was proven», says only what was.

The pull request says: the problem as it happened · what changes · what a product or a session in the middle of an order must do (usually nothing) · what you ran and what it printed · what is not proven.

## Licence

MIT, as `LICENSE` says. What you send is given under it.
