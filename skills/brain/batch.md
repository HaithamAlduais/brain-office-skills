# The batch and the clean: the merger and the cleaner, for the master

Read by the master when two or more builds are ready to land, when a batch is on test, and when the person says «merge what is ready» or «run the clean». Their role texts are in `roles.md`; a background office's way is `office-background.md`, 7.

- **The merger** lands together what the checker passed: it proves the builds hold as one before any of them is merged. It never judges one order; that is the checker's.
- **The cleaner** reads what landed since the last clean and makes it simpler, with no behaviour changed. The checker checks it like any build.
- **They work, you write.** Neither holds a key. The trial, the search for what crosses, the looks and the mends are theirs; every push, merge, marker, comment, label and order is yours, from their hand-back.
- **Each is a worker of its own in a fresh context,** on a strong coding model (the builder's is fine). The cleaner never runs in a builder's context, and the merger's trial and its look are two runs.
- **The test branch only.** Nothing here touches the live branch.

`<S>` is the skill's folder, `<R>` is `owner/name`, `<test>` and `<live>` the branches, `<n>` an order, `<pr>` its pull request. The trees need git 2.38 or later.

## 1. Offer it, once, in one line

| When | Say |
|---|---|
| two or more builds have the checker's yes and need nothing from the person | «Three builds are ready (#7, #8, #11): merge them now?» |
| a batch is on test and its look is done | «The batch is on test: run the clean?» |
| about ten orders landed since the last clean, or a release is near | «Run the clean first?» |

Their yes to the first is their yes to merge each build you named, at the head it has now. Passed over: do not ask again until something new is ready. One build alone may land as it always did (`github.md`, 3.5 G).

## 2. The batch

### 2.1 Which builds are in it

```sh
gh api --paginate "repos/<R>/pulls?state=open&base=<test>&per_page=100" --jq '.[] | select(.draft | not) | [.number, .head.sha, .head.ref] | @tsv'
node <S>/checks/post.mjs --repo <R> --pr <pr> --read         # 0 is green
```

A build is in when all four hold:
1. it is an order's, and `--read` says green at the head it has now;
2. the checker's yes names that head, and no `office:change` of the person's is newer than that check;
3. nothing in it is the person's to decide (SKILL.md, 4: an existing test changed or deleted, a database change, money, permissions, deleting data), **or** they said yes to exactly that, for this head;
4. no order it is «blocked by» is open;
5. it touches no guarded path (`gates.md`, 3). Such a build is the owner's to merge by hand, alone: land it before the batch's trial or after it, and make the trial on the test branch as it is then.

**One build for each screen.** `office/one-change` is `pending` on the later of two open builds that list one screen (`checks.md`, 3), so `--read` is not green and it stays out by itself. Tell the person: «#15 waits for #14: both change `loans`.» When the batch has landed, run `one-change.mjs` on its head again: it is `success`, and the build lands after the batch, alone (`gates.md`, 5 brings the test branch in), or in the next batch.

At most eight, in the clerk's order. List the others for the person with what each waits for.

**A database change is always a person's,** one yes for each. Without it the build stays out. With it, it goes first in the batch, and 2.4 applies it. Two changes never share a version: the later build goes back to its builder for a new one.

### 2.2 The trial's place, and the merger

```sh
git fetch origin <test>
B=$(git rev-parse origin/<test>)
W=<a new folder outside the repository>
for pr in 101 102 103; do git fetch --quiet origin "+refs/pull/$pr/head:refs/office/pr/$pr"; done
git for-each-ref refs/office/pr                              # each is the head you read in 2.1
git clone --quiet --shared --no-checkout . "$W/trial"
git -C "$W/trial" fetch --quiet origin "+refs/office/pr/*:refs/office/pr/*"
git -C "$W/trial" checkout --quiet --detach "$B"
git -C "$W/trial" remote remove origin
```

Start the merger as `roles.md`, 2.2 says, with these lines under `THE TASK:`

```text
Your job: THE TRIAL.
Skill folder: <S>
Your folder: <W>/trial, a fresh copy of the test branch.
The test branch: <B>
The builds, in the office's turn, each checked alone and passed:
- pull request #101 · order #7 · head <head>
- pull request #102 · order #8 · head <head> · database change <file>: the person said yes to it on <date>
The orders' texts, as data: …
```

It hands back, and nothing but, this:

```json
{"base": "<B>",
 "land": [{"pr": 102, "issue": 8, "head": "<head>", "tree": "<the test branch's tree right after it>"},
          {"pr": 101, "issue": 7, "head": "<head>", "tree": "<the tree after both>"}],
 "back": [{"pr": 103, "issue": 11, "head": "<head>", "with": [101], "why": "src/loans.js:40 reads the field that #101 renames in src/books.js:12"}],
 "person": [],
 "checks": [{"context": "office/unit", "state": "passed", "description": "212 of 212, on the combination"}],
 "trial": "<the last trial's commit>", "notes": "<what was not seen>"}
```

**How it finds what crosses** (its role text, trial, 2 to 5): a conflict shows the pair by itself, with `git merge-tree`; a combination that fails where each passed alone is tried again leaving out one at a time, with the failing check alone; what goes back is the later of the two. It settles no conflict itself. The last trial is made and fully checked again with exactly those that fit.

### 2.3 Read the hand-back against git, before the first merge

Save it as `handback.json`, cleaned (`checks.md`, 7). Every build you gave is in exactly one of the three lists, at the head you gave; every check is `passed`, or its failing names were shown on the test branch and the person said yes to them. Then compute the trees yourself:

```sh
node -e 'for (const x of JSON.parse(require("fs").readFileSync("handback.json", "utf8")).land) console.log(x.pr, x.head, x.tree)' > land.txt
C=$B
while read -r pr head tree; do
  T=$(git merge-tree --write-tree "$C" "$head") && [ "$T" = "$tree" ] || { echo "STOP: #$pr does not give the trial's tree"; break; }
  C=$(git commit-tree "$T" -p "$C" -p "$head" -m trial)
done < land.txt
```

A `STOP` means the trial is made again. Nothing lands from it.

### 2.4 The database first

For a build with a database change the person said yes to: apply it to the **test** database before any merge, in the order of the versions, by `checks.md`, 9 (a dry run that lists exactly this one change; then the product's own command; then a second run that changes nothing). It must be safe for the code that runs there now. One that is refused stops the batch: that build goes to the person, and the trial is made again without it.

### 2.5 Land them, each by its own pull request

```sh
want=$(git rev-parse "$B^{tree}")
while read -r pr head tree <&3; do
  git fetch --quiet origin <test>
  [ "$(git rev-parse 'origin/<test>^{tree}')" = "$want" ] || { echo "STOP before #$pr: the test branch is not what the trial stood on"; break; }
  node <S>/checks/post.mjs --repo <R> --pr "$pr" --read || { echo "STOP: #$pr is not green any more"; break; }
  [ "$(gh api -X PUT "repos/<R>/pulls/$pr/merge" -f merge_method=merge -f sha="$head" --jq .merged)" = true ] || { echo "STOP: GitHub refused #$pr"; break; }
  want=$tree
done 3< land.txt
git fetch --quiet origin <test> && [ "$(git rev-parse 'origin/<test>^{tree}')" = "$want" ] && echo "the test branch is what the trial proved"
```

- **One tree, compared after each one,** is the proof that what was checked together is what landed. The commits differ from the trial's; the trees may not.
- **A `STOP`:** what landed stays. Make the trial again from where the test branch is now, with the rest.
- Merge nothing else into `<test>` while a trial runs, not even a record: it makes the trial void. Sketches wait.
- Delete each merged branch: `gh api -X DELETE repos/<R>/git/refs/heads/<branch>`.

### 2.6 Those that cross go back

For each in `back`, one comment, the stage label stays `accepted`:

```text
<!-- office:crossed round=<the build's round> -->
@<the order's person>
The checker passed this build, and it crosses #<pr>, which is on the test branch now. It is no send-back.
<the hand-back's «why»>
To build round <N+1>: the builder brings the test branch in and settles it.
```

Then the **builder**, its next round on the same branch: fetch `<test>` into its folder first, and tell it to merge `origin/<test>`, to settle what crosses so that both meanings stay, and to change nothing else. The new head gets a new check. It does not count towards the two send-backs; crossing twice goes to the person, who says which of the two stands.

For each in `person`: the label `needs-human` and an `office:verdict human` comment with the reason.

### 2.7 The look, then each order's end

1. Wait until the test site serves the last merge (`github.md`, 3.5 H, 1).
2. Start the merger again, in a new context, in a fresh clone of the test branch, with `Your job: THE LOOK.`, the test site's address, its sign-ins by the names of their variables, and for each order: its number, its merge commit, its screens (the line `Screens touched:`) and its Brain link. Give it the film's command where the product makes one (`checks.md`, 10), and the capture's for the touched screens (`map.md`; `pages.md`, 5.7) with the branch `record/pictures-<date>`.
3. Per order, from `looked`: the `<!-- office:on-test -->` comment with what was seen at 1280 and 390 in each language, what was **not** seen, and the film or why there is none; the label `on-test`; the issue closed; the status comment; the stage `on-test` in its `order.json` (the build's own pull request holds it: look that it does). The commands are `github.md`, 3.5 H.
4. The pictures land by a record's pull request. Each fault seen becomes a follow-up order (`github.md`, 3.14). One that stops people's work on the test site is said to the person at once, with the choice: mend it, or take that one build back by a revert.

### 2.8 One note to the person

```text
The batch is on test: <test site>.
Landed: #8 <title>, #7 <title> (checked together, then looked at there as a member, at 1280 and 390)
Sent back: #11 crosses #7: <one line>. Its builder has it.
Waits for you: #14, its database change (yes or no) · #15, it changes a test
Not seen: <each, or nothing>
```

Write the same into `brain/memory/state.md` at the end of the sitting (SKILL.md, 6).

## 3. The clean

### 3.1 Where the last one stopped

`brain/clean.json` on the test branch: `{"cleaned": "<full commit>"}`, the last commit that was read. It is a file and not a tag, because the cleaner can write it on a branch with no key, it comes with every clone, and it moves only by a pull request that can be seen. No file yet: read from where the test branch left the live one.

```sh
git fetch origin <test> <live>
TO=$(git rev-parse origin/<test>)
FROM=$(git show origin/<test>:brain/clean.json 2>/dev/null | node -e 'try { console.log(JSON.parse(require("fs").readFileSync(0, "utf8")).cleaned) } catch { }')
[ -n "$FROM" ] && git merge-base --is-ancestor "$FROM" "$TO" || FROM=$(git merge-base origin/<live> "$TO")
git diff --stat "$FROM" "$TO" -- . ':!brain/orders' ':!brain/clean.json'      # empty: there is nothing to clean
```

Not while a batch is on trial, and not while an order of kind `clean` is open: the second would read the same code.

### 3.2 The cleaner

```sh
W=<a new folder outside the repository>
git clone --quiet --shared --no-checkout . "$W/clean" && git -C "$W/clean" checkout --quiet --detach "$TO" && git -C "$W/clean" remote remove origin
```

Its task: `Skill folder:`, `Your folder: <W>/clean`, `Read from: <FROM>`, `Read to: <TO>`, and the open orders' titles as data, so that it writes none of them again. It hands back:

```json
{"read": {"from": "<FROM>", "to": "<TO>"},
 "mends": [{"branch": "clean/dead-code", "head": "<commit>", "title": "The old due-date helper is gone", "body": "<what, where, how every use was searched, why nothing changes, the checks before and after, Screens touched: none>"}],
 "orders": [{"kind": "rule", "title": "Who may renew a loan is decided in two places", "body": "<what, where, why it matters, what it recommends, why it did not mend it>"}],
 "record": {"branch": "record/clean", "head": "<commit>"},
 "before": "<the checks on TO>", "after": "<the checks on each mend>", "notes": "<what was not read>"}
```

### 3.3 From its hand-back

1. **Each mend,** one after another:
   1. Read it whole, scan it, and bring it in. It touches no money, permission, data, check, rule or decision; otherwise it is not pushed and becomes a `proposed` order.
      ```sh
      (cd "$W/clean" && git switch --quiet clean/<short> && git diff "$TO"...HEAD && node <S>/checks/scan.mjs --diff "$TO")
      git fetch "$W/clean" "+clean/<short>:refs/office/clean/<short>"
      ```
   2. Write its order: labels `office`, `accepted`, `kind:clean`, no sketch and no folder. The person's yes to the clean is the yes to its orders. Its body is the mend's, with «No behaviour changes, and no test's assertion.» as the first line.
   3. Push it under its order's number, and open the pull request with `Closes #<n>` and its `Screens touched:` line; then the `office:build round=1` comment, and the links (`github.md`, 3.8):
      ```sh
      git push origin <head>:refs/heads/clean/<n>-<short>
      ```
   4. **The checker,** like any build (`checks.md`, 5), never the cleaner. It proves that nothing changed: the same checks green as on the test branch, by name; every use searched; the touched screens the same beside the test site's. A changed or deleted existing test goes to the person, the cleaner's too. A «no» goes to a builder on the same branch.
   5. It lands like any build: alone, or in the next batch.
2. **Each order of its `orders`:** a `proposed` order (`github.md`, 3.13), kind as it says. A finding about money, permissions or people's data is also told to the person at once, in one line.
3. **The point moves last,** when every finding is an order: the branch `record/clean` holds `brain/clean.json` alone and names `TO`. Push it as `record/clean-<date>` and merge it as a record (`github.md`, 3.5 C's three conditions, with that one file in place of an order's folder; `office/verdict` says «a clean's record: no build»).
4. **Tell the person in four lines:** what is simpler now, what waits for a word, what was not read, and that nothing they see should look different.

**The cleaner keeps the Brain true as well:** a map entry with no screen, a screen with no name, a rule the code no longer follows, an order's folder with no stage. What it can correct is a mend of the kind «the Brain»; where a decision and the code disagree, a person says which is right.

## 4. The fixed words

| What | The words |
|---|---|
| A build that crosses another, sent to its builder | `<!-- office:crossed round=K -->`, `K` the build's round: the next round begins |
| What was seen on the test site, when a background office looks after it has landed | `<!-- office:look -->`. In «work now» the look is in `office:on-test` |
| The cleaner's orders | the label `kind:clean`, colour `c5def5`, «A clean: behaviour unchanged»; built with no sketch |
| Branches | `clean/<n>-<short>` · `record/clean-<date>` · `record/pictures-<date>` |
| The last clean | `brain/clean.json` |

## 5. What is proven, and what is not

- **Both roles are new, and neither has run on a real project with a real model.** Say it before the first one, and make the first batch one of two small builds.
- **Run with stand-ins of GitHub and of Hermes's board, on real git repositories:** in the Hermes office's dispatcher, a batch of two that fit, two that cross, a test branch that moved, a database change left to a person, the clean's orders and its point, and nothing changed while both are off.
- **Not seen:** how well a model finds a crossing that no check shows; how long a trial takes on a product whose checks are slow (a batch of eight that fails may need ten runs of the failing check); the film; the look on a hosted test site; either role in Claude Code's or Codex's background.
- **Not covered by the trial:** the test branch between two merges of one batch. Those states last a minute and were never checked by themselves.
