# Release: from the test branch to the live site

Read by the master (SKILL.md) when an order reached the test site (section 2 alone), when the person asks for a release in their own words («release», «put it live», «ship»), and when something is broken on the live site (sections 7 and 8).

**One rule over all of it: the owner alone moves the live branch.** You may open the release's pull request, only **as a draft**, and only in the sitting where the owner asked for a release in their own words. You never mark it ready and never merge it. No worker, background office, routine, timer or program opens one at all.

Reason: opening a draft changes nothing for anyone, and it gives the owner one page with everything on it. A release pull request that stands ready, opened by nobody's word, is one tap away from real users. A release is a decision, never a check, so nothing here starts by itself.

`<S>` is the skill's folder, `<R>` is `owner/name`, `<test>` the test branch, `<live>` the live branch.

## 1. Read how THIS product releases

Read, and do not guess: the README; the root `AGENTS.md`, `brain/AGENTS.md`, `brain/test-site.md` and `brain/decisions/`; the workflows under `.github/workflows/`; the deploy settings (`vercel.json`, `netlify.toml`, `fly.toml`, a `Dockerfile`, a deploy script); `gh release list --repo <R>` and `git tag --sort=-creatordate | head`.

Then say the path in four lines: what moves the code to live (a pull request, a tag, a deploy command); what moves the database; who merges; what a push of a branch or a tag starts by itself.
- **If the product has a path, use only that one,** with its names for versions. Never invent a second way to live. Sections 2, 3, 4 and 6 still hold: they change nothing of a path.
- **If it has none,** recommend section 5's, and write it into `brain/decisions/` on the person's yes, before the first release.

## 2. Every order on test waits for the person's word

A checker says an order was built as accepted. Only the person can say it is what they wanted, so **nothing is released before they said it, order by order.**

**Give them steps to follow.** When an order reaches the test site, its `office:on-test` comment and your message to them hold this. Follow the steps yourself first, on the served site:

```text
Test this, as a reader · about 2 minutes
1. Open <test site>/loans. Press «Sign in as reader».
2. On «The Blue Door», press «Renew».          You should see: the date is 14 days later.
3. Press «Renew» again.                        You should see: «You can renew a book once.»
4. The same at phone width.                    You should see: «Renew» under the title, nothing cut off.
Not seen on the test site: the reminder e-mail (it sends none) · proven by its test «one reminder per loan».
Made up for this look: the loans 4107 and 4108. Loan 4108 was renewed by my own look.
Your word: «#12 is right» · «#12 back: what is wrong» · «#12 remove: why»
```

- One step for each accepted check: where to go, what to press in the screen's own words and language, and what must show. One list for each role the order touches, and one of the steps is what must be refused.
- A step they cannot do there (a payment, a message, the live data) is said as «not seen», with what proved it instead, or «nothing proved it».
- **Rows made so that there is something to look at** are shaped like those the product's own flow writes, and named by their ids. Else somebody later reads them as real, or takes what your look changed for a fault.
- The sign-in is the test site's own button, never a link that holds a value.

**Write their word** as a comment on the order, also on a closed one: first line `right`, `back: <what is wrong>` or `remove: <why>`; then `@<login>` and the merge's commit. The one who ordered it says it; else the owner.

| They say | You do |
|---|---|
| **right** | nothing more: it goes out with the next release |
| **back: …** | a follow-up order for its builder (`github.md`, 3.14), built on top of `<test>`. The order waits until the mend is on test too and they said «right» |
| **remove: …** | take it out of `<test>`: a branch `fix/<n>-remove`, `git revert -m 1 <its merge commit>` (a squashed one: without `-m 1`), its own pull request, checked and merged like a build. Take off `on-test`, and write the stage `not-ready` in its `order.json`. A revert takes back code, never a database change: say what stays. To bring it back later, revert the revert; merging the old branch again brings nothing |

**A release is refused while an order in it has no word,** or has a «back» or a «remove» that is not done. «Release it all» is not the word for each: show the list and ask for each that is open. «It goes out as it is, because …» is a word; write it as said.

## 3. The candidate: one commit, all of it checked together, all of it walked

Changes that each passed can fail together, so the whole is looked at once. Do it the evening before, or at the start of the sitting. A background office is paused meanwhile (Hermes: both switches of `office-background.md`, C8).

1. **The ground:** `gates.md`, 5, step 1, from the last release. A commit nobody's pull request put there stops the release. The same list, without `-v 1`, is what goes out. The newest release:
   ```sh
   git fetch --quiet --tags origin
   last=$(git describe --tags --abbrev=0 --match 'v[0-9]*' origin/<test> 2>/dev/null || git merge-base origin/<live> origin/<test>)
   ```
2. **The deep clean first, when the person wants one:** the cleaner's work, `batch.md`. It lands on test like any change, so it is inside what follows.
3. **Fix the commit and its name:**
   ```sh
   candidate=$(git rev-parse origin/<test>)
   day=$(date +%Y.%m.%d)
   n=$(git ls-remote --tags origin "refs/tags/v$day-*" | sed -n 's/.*-\([0-9][0-9]*\)$/\1/p' | sort -n | tail -1)
   name="v$day-$(( ${n:-0} + 1 ))"                     # v2026.12.05-1; the day's second is -2
   test "$(git merge-tree --write-tree origin/<live> "$candidate")" = "$(git rev-parse "$candidate^{tree}")" && echo "nothing on live is missing from test"
   ```
   No such line: the live branch holds something the test branch lacks, usually an urgent mend. Bring it in first (section 8, step 6), and begin again.
4. **The full checks, on the candidate, against the live branch:**
   ```sh
   git show "$candidate:brain/checks.json" > checks.json
   node <S>/checks/run.mjs --base origin/<live> --head "$candidate" --config checks.json --baseline --out release-checks.json
   ```
   - With no `brain/checks.json`, leave out the first line and `--config`.
   - A failure is «not ours» only when the same test fails by name on `<live>` (`checks.md`, 6). **`blocked` is said as blocked, never as green.**
   - Red and ours: run that one check at each landing, oldest first (`git rev-list --reverse --first-parent "$last..$candidate"`), and name the first red one. That order is «back». Propose its revert; never do it unasked.
   - It prints which existing tests and which files that define the checks were changed since the last release. Show the person that list, with each budget that was raised: it is what was made quieter.
5. **Every database change, as a dry run,** in the order it will run on live, by the product's own command or against a copy of the live schema with made-up data.
6. **The walk of every order,** by a worker who built none of them (the checker of `roles.md`, with `reviewers.md`, 7, and this task): on the test site, as each order's own role, at 1280 and 390, in each language, through the steps of section 2 and every accepted check, with a scripted browser where there is one. Read `<test site>/brain/version.json` before and after: both times the candidate, or the walk is of something else and is done again. It hands back one line an order:
   ```text
   #12 · walked · 6 of 6 lines
   #14 · failed at line 3: «Renew» does nothing at 390 · <picture>
   #15 · not walked: it needs a real payment
   ```
   A failed one is «back», with its picture. A not walked one goes into the list of what only the person can look at (section 6).

When anything lands on test after this, there is a new candidate, and steps 3 to 6 are done again for it.

## 4. The note: what goes out, and the way back

Write `note.md`, and show it to the person before anything that touches live. It is the pull request's text, the release's note, and afterwards `brain/releases/<name>.md`. Clean it like any text (`checks.md`, 7): on a public repository everybody reads it.

1. **What goes out,** in plain words: each order by its number and title, with the person's word and its line of the walk.
2. **Every database change,** and whether it can be undone.
3. **Every change that touches** money, a price, a reward, permissions, sign-in or real users' messages.
4. **What is on test and must not go live yet.** Name it, and ask whether to hold the release or take that change back («remove»).
5. **The checks and the dry run,** as they came out, the blocked ones too.
6. **The film:** the orders' films since the last release (`checks.md`, 10; `gh release download films-<YYYY-MM> --pattern 'order-<n>.*'`), or in words why there is none.
7. **The way back:**
   - the live commit now (`git rev-parse origin/<live>`) and how to put it back: the hosting's own rollback, a revert pull request, or a redeploy of that commit;
   - for each database change its undo, or «cannot be undone» with what that means for real users;
   - who can do each step, and where.

If any step has no way back, say so plainly, and go on only on a yes the person gives after reading it.

## 5. The release itself

On the person's yes at each step that touches live:

1. **The database first,** where the product's path allows it: a database change goes to live before the code that needs it, when the code already running works on it. Otherwise in the same sitting, in the order the path gives. Only the product's own command. You never hold the live database's address or password.
2. **Open the pull request from the candidate, as a draft:**
   ```sh
   git push origin "$candidate:refs/heads/release/$name"
   printf 'Release %s' "$name" > title.txt
   gh api repos/<R>/pulls -F title=@title.txt -F body=@note.md -f head="release/$name" -f base=<live> -F draft=true --jq .html_url
   ```
   Its branch is a copy of the candidate, so what was walked is what goes out while the test branch moves on, and deleting it afterwards costs nothing. Where the product's path is a pull request from `<test>` itself, open that, merge nothing into test until it is done, and **never let the test branch be deleted with it** (no `--delete-branch`; `gh api repos/<R> --jq .delete_branch_on_merge` is `false`, or a rule keeps the branch).
3. **The owner** reads it once with the film, presses «Ready for review», and merges it by **«Create a merge commit»**. Not squash, not rebase: those write new commits, and from then on neither branch knows what the other holds.
4. **Name it,** when it is merged:
   ```sh
   git fetch --quiet origin <live> && git merge-base --is-ancestor "$candidate" origin/<live> && echo merged
   gh release create "$name" <film files> --repo <R> --target "$candidate" --title "$name" --notes-file note.md
   ```
   What the note should hold, and what was sent back: `clerk.mjs meeting release <R> --dry-run` (`meetings.md`, 1). This makes the tag, **on the candidate**: the commit that was walked, which is in the history of both branches, so «since the last release» can be asked of the test branch and `/brain/version` names it. A file may be just under 2 GiB, and a release holds up to 1,000 [from GitHub's documents, December 2026]. Where a tag or a release is what deploys the product, this step **is** the release: the owner does it.

## 6. Look at the live site, then hand the person their list

1. **Without signing in,** look at the live site:
   - its home page and the public pages the release touched, at 1280 and 390;
   - its version line, if the product shows one, which must name the released commit;
   - `/brain` must answer «Not found» there.
2. Say what you saw, and what you could not see.
3. **Hand the person their list:** what only they can look at, because it needs a real sign-in, a real payment or a real user's view. For each line: where to go, as which role, and what they should see.
4. **Write it down,** in one pull request into the test branch that holds only files under `brain/` (`map.md`):
   - `brain/releases/<name>.md`: the note, then done, seen, not seen;
   - the stage `released` in the `order.json` of every order that went live;
   - the pictures of every screen, taken again (`pages.md`, 5.7).

## 7. If something is wrong on live

Say it at once, in one line, with what you saw. Then offer the note's way back as the first choice, and act only on the person's yes. When going back is not possible, or would lose more than it mends, take section 8.

## 8. The urgent lane: a mend that cannot wait for the test branch

**Only for an S0 or S1 that was shown on the live site** (`reviewers.md`, 1): data at risk, money wrong, a wrong person sees something, the product down, or a main journey broken with no way around. «Important» and «the customer waits» are not it. The person says «now».

It is short, and it is not unchecked:

1. **The order, in three lines:** now · expected · must stay unchanged. Labels `office`, `kind:fault`, `now` and the stage `needs-human`, so that a background office, which builds only for the test branch, leaves it alone. No sketch.
2. **The branch is cut from live:** `git switch -c hotfix/<n>-<short> origin/<live>`. A builder in a fresh context writes a test that fails for this fault first, then the smallest change that mends it, and nothing else.
3. **A database change stays away from the shared test database,** which serves the code ahead of live. Prove it on a fresh local database made as the live one is, and say in the pull request «Needs the database: <what>». It reaches live by the product's own command, on the owner's yes, and test with step 6.
4. **A checker who did not build it,** against the live branch: its task names `origin/<live>` as the base, and `run.mjs` gets `--base origin/<live>`. The statuses are posted as for any build. No `one-change`: nothing else is open against live.
5. **The pull request into `<live>`,** as a draft, with the way back (section 4, 7) in its text. The owner reads it and merges it as a merge commit. Then look at the live site as in section 6, and name it: the day's next number, by section 3's lines with `candidate` the hotfix's head, and section 5's step 4.
6. **The same sitting, into test,** or the next release takes the mend away again:
   ```sh
   git fetch --quiet origin && git switch -c hotfix/<n>-back origin/<test> && git merge --no-ff origin/<live>
   ```
   A conflict goes to its builder. Then a pull request into `<test>`, checked and merged like a build, its database change first.
7. **The order after it:** what happened and since when, the cause, why no check caught it, and the check that will (`reviewers.md`, 1).
