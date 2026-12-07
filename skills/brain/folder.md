# The Brain's own files: who may change which, and the fixed forms

Read by the master (SKILL.md) when the Brain is built, and each time you write one of these: a goal, the test site's page, a memory, a decision, a word of the product, the state at the end of a sitting. The whole list of files is `setup-brain.md`, 4.1.

## 1. Three kinds of file, never confused

| Kind | The files | How it changes |
|---|---|---|
| **Written by hand: the why** | `goals.md`, `journeys.md`, `roles`, `rules.md`, `design.md`, `structure.md`, `voice.md`, `db.md`, `test-site.md`, `decisions/`, `skills/`, `AGENTS.md` | only by a pull request into `<test>` that a person says yes to; you write it from their words, and merge on their word. `AGENTS.md`, `decisions/`, `office.json` and `checks.json` the owner merges by their own hand (`gates.md`, 3) |
| **Made by a program: the what** | `map.json`, `start.mjs`, `guard.mjs`, `clerk/order.mjs`, `brain-ui/`, the pages' data | never by hand: run the program again, or copy the newer one. What the code says (a route, a table, a permission) is never copied into a hand-written file |
| **Kept as seen: the proof** | `shots/` with their records, an accepted order's pictures, `missions/`, `found/` after its stage was accepted | never edited. A picture is taken again, with a new record; a report that was wrong gets a new one that says so |

`memory/` is yours to write, by the rules of section 4.

## 2. `brain/goals.md`: its fixed form

Programs read it (a worker's task holds the goal its order serves), so each goal is written exactly so:

```text
# The goals

## Members borrow without a librarian
Purpose: the desk is closed half of the hours the building is open
Met when: 100 loans in one month were made by members alone, by 2027-03-01
Milestones: MVP 1, MVP 2
Budget: 40 a month for outside services
Out of bounds: payments
Can be undone: yes, the desk goes on as today
```

- **One `## ` heading is one goal,** and nothing else in this file has one. An order's `Serves:` line is this heading, word for word.
- **Each line begins with its name at the start of the line, and is one line long.** A sentence that goes on below is not read.
- **`Met when:`** is a result that is plainly met or not: a number and a date.
- **`Milestones:`** are the exact titles of GitHub's milestones, **with a comma between them**. So a milestone's title holds no comma. A milestone stands in one goal only. None made yet: leave the line empty after the colon.
- **No goal yet:** the file holds its first heading and «none yet», and no `## `.

**An order's goal is looked up, never guessed:** the goal whose `Milestones:` names the issue's milestone; else the `Serves:` line of its sketch; else «none yet», and the sketcher asks.

**Check:** every title the file names is a milestone there (a line printed is a title that is not):

```sh
gh api --paginate 'repos/<R>/milestones?state=all&per_page=100' --jq '.[].title' | sort > "$(git rev-parse --git-dir)/office/there.txt"
sed -n 's/^Milestones://p' brain/goals.md | tr ',' '\n' | sed 's/^ *//; s/ *$//; /^$/d' | sort | comm -23 - "$(git rev-parse --git-dir)/office/there.txt"
```

A milestone is made with `gh api repos/<R>/milestones -F title=@title.txt`.

## 3. `brain/test-site.md`: its form

**A product is ready for the office only when this page is true.** Fill what exists. Each missing piece is an order, and the page's first line says which: «Ready for the office: no: #4 (the test sign-in), #5 (the reset)».

| Heading | What it says |
|---|---|
| `## Address` | where `<test>` runs, updated by every merge; `/brain/version.json` there tells the commit it serves. Or «none yet», and the stand-in below |
| `## Stand-in` | while there is no address: the commands that build and start the product from `<test>`, with `$PORT` where the port goes. Never a fixed port |
| `## Data` | a test database, never the live one; made-up data only; the command that resets it to a known state |
| `## Sign-in` | the route (`<route>?as=<role>`), the roles, the exact words of any button, the **name** of its value. It stands only in builds with a test flag, and **answers 404 on the live site** (open it there once, and write the date). The value goes to whoever sketches, checks and takes the pictures, never to the builder; the person puts it there. **When it leaks, it is changed at once,** before anything else |
| `## Setup` | the one command that makes a fresh copy ready |
| `## Database changes` | how one reaches the **test** database, one at a time; that they only add (a column is taken away by a later order, when nothing reads it); the way back, written before the first |
| `## Checks` | the one checks command; which of its steps is which `office/<check>` (`checks.json`) |
| `## Film` | the film's command (`checks.md`, 10), or «none: pictures only» |
| `## Names` | each **set** or **not set**, where, and never a value: `BRAIN_ROUTE` (`1` on the test site and on developers' machines, never on the live one) · `BRAIN_ISSUES_TOKEN` (the orders on `/brain`; its end date) · `BRAIN_PASSWORD` (who may read `/brain`) · the sign-in's value · the product's own keys (`pages.md`, 5.3, 5.4 and 5.8) |
| `## Out of bounds` | the live site, the live database, payments, real users' messages |

**The stand-in's address is made each time,** because a port that was free yesterday may be another program's today. Ask the machine for a free one, start the product on it, and prove that what answers is yours:

```sh
export BRAIN_ROUTE=1
export PORT=$(node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})')
<the build command> && <the start command, with $PORT>      # in Next.js: npx next start -p "$PORT"
curl -s "http://localhost:$PORT/brain/version.json"         # its sha is the commit you built, or it is not your program
```

- Where each command runs in a shell of its own, write the port down once and put the number in each.
- **Never stop a program you did not start** to free its port. Take another port.
- **A product that only works on one port** (an outside sign-in that returns to a fixed address): say it, name the program that holds the port, and ask the person.
- `testSite` in `brain/office.json` stays empty, and no `localhost` address goes into a file, a comment or a sketch's link. The comment on an order then links the pictures by their commit, and says «/brain/orders/<n> on the product started here». A program you started dies when your turn ends, and you end your turn each time you wait for the person: **never send an address that will not answer.** Send the pictures, linked by their commit, and the two commands that start it on their machine (the build, and the start with a free port, as above). Stop the program before you end the turn.
- The stand-in proves the code. It does not prove the hosting: say so each time.

## 4. Memory, decisions and words

**`brain/memory/<short-name>.md`:** one fact a file. Its first line says when it is useful, because a session is shown only that line and decides by it whether to open the file. There is no index to keep: `brain/start.mjs` prints the first lines itself.
- Only what a model cannot work out from the code: what the product is, what a person asked or corrected (their words, the date), what went wrong and why. Short, by hand. Files a machine writes in bulk cost every session and help none.
- No key's value, no real user's data. Clean the text first (`checks.md`, 7). Never write or read it through a link.
- «Remember that …» is a file here; «what do we know about …?» is a search here, in `decisions/` and in `rules.md`. A fact that stopped being true is removed in the change that made it untrue.

**A decision gets a file of its own when all three hold:** it is hard to undo; someone who comes later would be surprised without it; there was a real other choice. Everything smaller is one line with its date in `0000-owner-decisions.md`, when it is a standing rule, or stays on its order.
- A bigger one holds: the root cause · a table of question, decision, why · **the check that keeps it,** which fails on the code as it was before.
- A number is never used again. A decision that changes gets a new file, and the old one's status says `replaced by NNNN`.
- **What was sent back once becomes a rule or a check,** so that nobody says it twice.

**`## Terms` in `brain/voice.md`** is the product's one list of words. One idea has one word in each language:

```text
| The idea | en | ar | Never | What it is |
|---|---|---|---|---|
| a book a member has at home | loan | إعارة | borrow, rental | from the day it is taken until it is back; a renewal is the same loan |
```

When a person, the code and the list use different words for one thing, or one word for two, name it in the questions and write what was decided here, in the same change.

## 5. The state: `brain/memory/state.md`

It is written over at the end of each sitting (SKILL.md, 6), never added to. Its form, and what you lay down at set-up with «none yet» in each part:

```markdown
Where the open work stands: read it at the start of every session, then look at GitHub, which is right when they differ.
Written: <YYYY-MM-DD HH:MM, time zone> · by @<login> · <test> was at <short sha>

## Open orders
| Order | Stage | Its branches, each with its head | The last step done | The next step |
|---|---|---|---|---|
none yet

## Applied where
none yet (a database change on the test database; the merge the test site serves; a setting a person switched on)

## Waits for a person
none yet (each word, as a question that can be answered in a word)

## Left running or lying
none yet (a program started here, a work folder, a branch with work that is not pushed)

## The test branch was last known right at
<the full commit>
```
