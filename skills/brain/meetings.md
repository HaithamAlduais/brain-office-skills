# Meetings: the day, the week, a release, and looking back

Read by the master (SKILL.md) when the person asks «what happened today?», «this week?», «how is it going?», when they want the notes kept for them, and once a week when you look back together.

A note holds **facts a program counted**: no AI writes it, so it costs nothing, says the same to everybody, and flatters nobody. You add what you see beside it, as yours. Below, `<S>` is the skill's folder and `<R>` is `owner/name`.

## 1. What they say, and what you do

| They say | You run | You tell them |
|---|---|---|
| «what happened today?» | `node <S>/clerk/clerk.mjs meeting daily <R> --dry-run` | first what waits for **them**, the oldest first, each with its link; then what landed; then what is late or stands still. Three to six lines, not the whole note |
| «what happened this week?», «how is it going?» | `… meeting weekly <R> --dry-run` | what landed for each goal; the one number that moved most; where orders waited longest |
| «what went out?», right after a release | `… meeting release <R> --dry-run` | what the newest tag holds, and what was sent back on the way, in the person's own words |
| «keep these on GitHub», «write me a note every day» | the same without `--dry-run`, once; then section 3 | say first that it opens and pins one issue, «Meetings», where the team can read it |
| «stop the notes» | close «Meetings» on their word | `due` writes nothing while it is closed |

**`--dry-run` writes nothing and needs no login of the office's,** so it answers as often as they ask, also in a cloud session. Without it, each note is one comment on «Meetings», never the same one twice.

**At a sitting's start** read the newest note when «Meetings» is there, then `now <R> --for <their login>`: the note is of its hour, `now` is of this one. Where they differ, `now` is right.

## 2. What a note holds

A section with nothing in it is not written; the last line names them together, so «nothing is late» is said and not guessed.

**Daily,** in this order:
1. **What waits for a person:** every `ready` and `needs-human` order, the oldest first, whom it waits for and since when. The age of the oldest is the first number to watch each day: nothing the office does is faster than the person it waits for. `proposed` orders stand apart in one line, because they cost nothing until the owner says «take #n».
2. What landed on test, with its link; what was closed and is not on test.
3. Overdue and at risk, each with its reason from booking the days (`scheduling.md`, 6).
4. **Being built, and nothing moved** for three days: no label and no comment. Ask for one of three words: go on, give it to somebody else, or drop it. An order nobody decides on holds its screens shut for the others.
5. Circles, conflicts, waits for something outside, and follow-ups whose day has come.
6. **Where the open orders stand,** the fullest stage first. That stage is cleared before anything new is started: many at `ready` means look and accept, not sketch more. Beside it how many sketches wait, of the limit, and how many orders were sent back in 14 days (`scheduling.md`, 3).

**Weekly,** the same, with these before the rest:
- **The five numbers,** speed beside quality, from the orders that landed in the seven days: days from order to test (the middle value) · the share sent back, and sent back twice · the share that mends an earlier order · how many landed · how long a person was waited for, for each.
- **What landed for each goal** of `brain/goals.md`, with its «Met when». An order's goal is its milestone's, else the `Serves:` line of its sketch, else of its own text. «No goal named» and a goal with «nothing» are both worth a question.
- **The time in each stage,** for all and for each kind, measured from the moments the labels were put on and taken off, beside the minutes a person had guessed. It is time that passed, not time worked: a night counts. `accepted` holds the build, the check and the merge together.
- How many daily notes there were. «May have stopped» means: look at what section 3 set up.

**At a release:** what landed between the last two tags `vYYYY.MM.DD-N`, and what was sent back, each with the person's `wrong:` words.

**How to read the numbers:**
- They are about the work, **never about one person,** and none is a target: a number that becomes a target is met and stops meaning anything.
- Few orders say little. Under five, tell the orders, not the share.
- **A share sent back near zero over many orders is a warning,** not a success: perhaps nobody looks. Once, with the person's yes and on a scratch branch, give the checker a change with a fault you know, and see that it is caught.
- What each plan or role used is not in the note, because GitHub does not know it: it is in the app's own usage page, and for the Hermes office in `hermes office status`.

## 3. Who writes them without being asked

`node <S>/clerk/clerk.mjs meeting due <R>` writes **each note that is missing**: today's, this week's, the newest release's. Run it at any hour and as often as you like; a second run writes nothing and asks GitHub one question. **It never opens «Meetings»:** the open issue is the person's yes, given once by the first note (section 1).

Pick the first that fits, and say which:

1. **A background office in Hermes** runs: its machine is on all day, so the timer belongs there.
2. **The person's own computer,** on most days: one timer of the system's, with no AI in it. Set it only on their yes, and tell them how it is taken away. `[unrun]`
   ```sh
   # Linux, macOS: `crontab -e`, one line. cron knows few paths: write node's and the clerk's in full, and where gh is
   0 8 * * * PATH=/usr/local/bin:/usr/bin:/bin /usr/bin/node <S>/clerk/clerk.mjs meeting due <R>
   ```
   ```powershell
   # Windows, in PowerShell. conhost --headless: no window opens each morning
   schtasks /create /tn "office notes" /sc daily /st 08:00 /tr "conhost.exe --headless node <S>\clerk\clerk.mjs meeting due <R>"
   # taken away:  schtasks /delete /tn "office notes"
   ```
   Run the line once by hand, and look at «Meetings».
3. **Neither:** you run `meeting due <R>` at the start of each sitting. Days with no sitting have no note, and the week's note says how many there were.

Not a cloud routine: there `gh` may not say whose login it holds, and the clerk then refuses to write; and an AI's run is spent on what needs none.

## 4. What you add

Only when they ask, or at the weekly look back. The note stays as counted; yours is **a comment of its own under it, with no marker,** cleaned (`checks.md`, 7) and shown to the person first:

```text
Seen: four of the six open orders wait at ready, and two of them touch the same screen.
Proposed: one look at all four, together, on Thursday · an order «the overdue list, one page a day»
Needed from @<login>: accept or «wrong» on #24 and #31 · the sign-in for the test site's second role
```

- **Seen** is what the numbers do not say by themselves, with the order it comes from. Nothing seen: write nothing.
- **Proposed:** each becomes a `proposed` order in the same step (`github.md`, 3.13). One that stands only in a comment is lost.
- **Needed** is what only that person can give, worded so that a word answers it.

## 5. Looking back, once a week

Ten minutes, with the week's note open. Three questions, one at a time, each with your own answer first, taken from the orders themselves:

1. **What came back, and what would have caught it one step earlier?** A question that was not asked, a state that was not drawn, a check that is missing.
2. **What waited longest, and what would have made it shorter?** One look at several sketches together, a smaller order, somebody else's yes.
3. **Which rule or check helped nobody this week?** One that never fires, or is always waved through, is taken out or mended.

**Each answer becomes one thing, now, or nothing:** an order; a line in `brain/rules.md` or `brain/decisions/` with its check; a memory (`folder.md`, 4); or «we leave it», said aloud. At most three a week: a rule nobody asked for is one more thing to read. What is true for every product and not only this one goes to the skill's own repository, on their yes (`SKILL.md`, its last paragraph).
