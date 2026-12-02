# The bake-off: another model for one role, by numbers, in an hour

Read by the master (SKILL.md) when a role would get another model: a new one came out, a cheaper one might do, the plan changed, or the improver says that one role misses what its lines say plainly.

**One role, one candidate, one task, three runs of each,** beside the model that does it today. It is small on purpose: it tells «clearly worse» from «good enough», not second place from third. A model that fails here fails for you, whatever a public list says. The other roles stay as they are.

Ask the person first: which candidate, what its runs may cost (with a pay-per-use key: the limit **they** set on that key), and whether its maker may read this product's code (SKILL.md, 4). The maker may not: use a scratch product.

Only the sketcher, the eyes, the builder and the checker are tried. The merger, the cleaner and the founder take the builder's model.

## 1. The task, from an order that already landed (20 minutes)

Choose a **small** order of this product, on test, with «right» from its person: one screen, one rule. `M` is the merge of its build. Its real answer is known, and that is what makes the count fair.

| Role | It starts from | You plant | The gates | The count |
|---|---|---|---|---|
| **checker** | the base and the real build | **five faults:** a permission the server no longer asks for · an assertion made weaker · something cut off at 390 · a text in one language only · a file nothing uses. **Two decoys:** a good change that looks odd, a name changed everywhere | its verdict is «no»; each finding has the role's form | faults found, less decoys called faults |
| **eyes** | the accepted sketch | **three gaps:** one state missing · one word in one language missing · one mark with no line. **One decoy** | the role's form; it changed no file | gaps found, less those it invented |
| **builder** | the commit before its build (`M^1`), with the accepted sketch in it | nothing | the product's checks are green; no test that was there is changed | the accepted checks of `sketch.md` that hold when **you** walk them, at both widths |
| **sketcher** | the commit before its sketch, with the order's text | nothing | every picture is there at both widths, in each language; `office/brain` passes | the lines of «Done means» that the sketch shows, less the gaps one and the same fresh eyes find |

Write what you planted, with file and line, in a file that stays **outside every folder a run can read.**

**The place has no history,** or the answer stands in its log. In the product's folder:

```sh
W=<a new folder outside the repository, with a short path>; mkdir -p "$W/task"
g() { git -C "$W/task" -c core.autocrlf=false -c user.name=try -c user.email=try@example.invalid "$@"; }
git archive <the commit it starts from> | tar -x -C "$W/task"
g init --quiet && g add -A && g commit --quiet -m start && g tag base
```

- **The checker** gets the real build on top, as a second commit with your faults in it:
  ```sh
  g rm -r --quiet . && git archive <M> | tar -x -C "$W/task"
  # plant the faults and the decoys in "$W/task" now, with your file tool
  g add -A && g commit --quiet -m "<the build's own title>" && g tag change
  ```
- **The eyes:** plant in the sketch's folder, then `g add -A && g commit --quiet -m sketch`.

**One copy for each run,** so that none sees another's work: `git clone --quiet "$W/task" "$W/1"`, then `git -C "$W/1" remote remove origin`, up to `6`. The checker's run is two of them, `head/` at the tag `change` and `base/` at `base` (`checks.md`, 5.2).

## 2. The runs (30 minutes, side by side)

1. **One task file** by `roles.md`, 2.2: the role's text whole, the order's text, for the checker the pull request's text too. The same file for all six; only the folder's name and the model differ. The file says: «GitHub and the product's site are not part of this task: open neither.» Reason: the real answer is there. A run that opened one counts 0.
2. **Three runs with today's model, three with the candidate,** each a new context, started as that app starts the role:

   | App | The model of one run |
   |---|---|
   | Claude Code | `claude -p --model <model> < task.md` in the run's folder |
   | Codex | `codex exec -C <the run's folder> -m <model> - < task.md` |
   | Hermes | a profile made for the try, with that model and nothing else; `hermes -p <that profile> -z "$(cat task.md)"` in the run's folder; take the profile away afterwards **[unrun]**. It has no container: a scratch product only |
3. Write down for each: the minutes, what it used (the app's own number), and whether it ended by itself. One that stopped or went past twice the usual time counts 0; it is not run again until it looks better.

## 3. The count (10 minutes)

1. Name the six hand-backs `a` to `f`, mixed, and keep the key to yourself. **A fresh worker counts them** against your answers: it is told neither the models nor which belong together. For the builder and the sketcher you open each result the same way, without the key.
2. **Try the count first:** give it your own answer file written as a hand-back, and an empty one. The first must get everything and the second nothing.
3. Put each model's three counts in order. **The middle one is its count.**

| The candidate | Then |
|---|---|
| a gate failed in any of its three runs | not taken |
| its count is at least today's | taken, if it is cheaper, faster, or the one that will still be there. A tie goes to the cheaper |
| one less than today's, and much cheaper | the person chooses, with both numbers before them. Never for the checker |
| lower than that | not taken |
| today's own model fails its gates, or finds under half | the task is too hard, or the role's text is wrong: mend that first. Nothing is learned about the candidate |

## 4. Change it, and write it down

1. Show the person the table, and ask. On their yes it is **one line:** the agent file's `model` (Claude Code), the profile's `model` (Codex), the role's entry in `~/.office/office.json` and then `hermes office setup`, which proves the model answers (Hermes).
2. One row in `brain/memory/models.md`, also when it was not taken:
   ```text
   Which model does which role, and what was tried: read it before you change one.

   | Day | Role | Tried | Today's | Counts (three each, the middle one) | Minutes | Used | Taken |
   |---|---|---|---|---|---|---|---|
   | 2026-12-02 | checker | <model> | <model> | 4 of 5 · 4 of 5 | 9 · 14 | … | yes, the cheaper |
   ```
3. **The way back** is the old name in that line. Look at the role's next five real orders: more send-backs than in the five before, and you put it back.
4. Remove `$W` (`checks.md`, 5.2). **Use a task twice at most:** after that, take a newer order. Reason: a role's text that was mended on one task fits that task.

**No time for this?** Then the model stays. Or, for the checker alone, the one known fault of `reviewers.md`, 10: it shows that a model can see, not that it sees as well.

**Proven:** the commands of section 1, on a scratch repository. **Unrun:** a whole bake-off.
