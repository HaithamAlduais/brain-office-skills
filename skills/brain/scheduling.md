# Scheduling: which order comes first, and why

Read by the master (SKILL.md) when the person asks what can be done now, what comes next, or why an order is where it is; when they set a date, a priority or «this after that»; and before the master picks the next order by itself.

The order is **computed, never guessed**. The program `clerk/` beside this file reads the open orders from GitHub and gives the same answer every time: each order's place, its class, its days, and one line that says why. It holds no AI, needs Node 18 or later and `gh` signed in, and installs nothing.

### 1. What the person gets, and what you run

Below, `<S>` is the folder of this skill and `<R>` is `owner/name`.

| They say | You run | You tell them |
|---|---|---|
| «which tasks can be done now?» | `node <S>/clerk/clerk.mjs now <R>` | «Do now» in its order, each with its reason in plain words and its link; then what is being built; then what waits, and for what |
| «is there anything for me?» | `node <S>/clerk/clerk.mjs now <R> --for <their login>` | theirs first: the questions, each with its recommended answer, and the sketches to accept |
| «go on», «what is next?» (the office's own work) | `node <S>/clerk/clerk.mjs next <R>` | you take the first. One marked «begun already» has a branch or a pull request: go on from it, never start it again (with `--for <login>`, only orders that person wrote) |
| «why is #12 there?» | `node <S>/clerk/clerk.mjs why <R>#12` | its place and reason, what was read from it, its days, and every line or comment that did **not** read |
| «what happened today?», «… this week?» | `node <S>/clerk/clerk.mjs meeting daily <R> --dry-run`, or `weekly` | `meetings.md`, 1 |
| «what is planned this week?» | `node <S>/clerk/clerk.mjs now <R> --week` | the seven days, with the minutes on each |
| «add: …» in a few words | write their words to a file, then `node <S>/clerk/clerk.mjs add <R> --from words.txt --dry-run`, then without `--dry-run` | each issue made, and what was read from the words (section 7) |

- **At the start of a sitting,** run `now <R> --for <their login>` once and say in a line or two what waits for them. `now <R>` without a name also says **where the open orders stand**, the fullest stage first: that stage is cleared before anything new is started. Bring three to five decisions a sitting, the oldest first; more are waved through, not decided.
- **`now`, `mine`, `next` and `why` only read.** Asking a question writes nothing on GitHub. (A person may change that for their own machine: `passFirst`, section 8.)
- `--json` after `now` or `next` gives the same to a program; `--area <name>` after `now` shows one `area:` tag without moving any place; `now --needs-human` lists what waits for a person, whoever that is; `mine` is `now --for` with `gh`'s own login.
- **With no `<R>`,** it takes the repositories of `~/.office/office.json`, or else the one in `brain/office.json` of the project you stand in.
- In a read of one line, `2 doable   #7 Show late books · prio 1 from #9; 12-03 30` says: second in the order, can be done now, priority 1 because #9 waits for it, 30 minutes booked on 3 December.

### 2. The key the order is made by

1. **An order comes after every open order it is blocked by.** GitHub's «blocked by» is the only «before and after» there is.
2. **An order passes its priority and its deadline down** to everything it waits for, at any depth. A small order that blocks an urgent one is urgent itself, and its reason says so: `prio 1 from #9`, `due 12-20 from #9`.
3. Among the orders free to go, the first of these that differs decides:

| | Compared | First |
|---|---|---|
| 1 | `now`, set **today** | with it |
| 2 | the deadline has passed | passed |
| 3 | the priority, its own or passed down | `prio:1`, then 2, 3, 4; **no label counts as 4**, so an order is urgent only when someone said so |
| 4 | an important order (1 or 2) that is planned | with both a `Start:` and a deadline, then with a `Start:` alone, then neither |
| 5 | the deadline, its own, its milestone's or passed down | the earlier; none is last |
| 6 | when the issue was made | the older |
| 7 | the repository's name, then the number | so that two runs never differ |

Nothing is dropped: an order that cannot have a place is listed with «–» and the reason.

### 3. The eight classes

Each open order is in the first of these that fits it.

| Class | It means | Has a place | Has days |
|---|---|---|---|
| `circle` | it and others wait for each other | no | no |
| `conflict` | its dates cannot all be true | no | no |
| `blocked` | labelled `waiting`; or it waits for an issue outside the list; or for one in a circle, in a conflict or itself blocked | no | no |
| `waiting-person` | stage `proposed` or `needs-human` | yes | no |
| `queued` | it waits for an open order that can go on | yes | yes, from that one's last day; none while that one waits for a person |
| `doable` | stage `ready`: a person may accept it now | yes | yes |
| `building` | stage `accepted` or `on-test`, still open | yes | yes |
| `office` | stage `not-ready`: the office's turn, to sketch it | yes | yes |

A `Start:` still to come, or `later`, is a reason (`starts 12-10`), not a class: the order keeps its place and gets its days from then. `next` leaves such an order out until its day, and the `queued`, `blocked` and `on-test` ones too. It lists what is `accepted` first (to build), then what is `not-ready` (to sketch), because finishing comes before starting.

**`next` starts no new sketch in two cases,** and says which:
- **`sketchLimit` (7) sketches already wait for a person,** counted over every repository of the settings. More drawings would only wait longer. Bring the oldest ones to the person.
- **The stop rule: more than `sentBackStop` (30 %) of the orders judged in the last 14 days were sent back,** with at least five judged. Judged is: shown as `ready`, or given a «yes» or a «no» by the checker. Sent back is: `not-ready` after `ready` or `accepted`, or a checker's «no». Something before the sketch is wrong then (the questions, a missing rule, a vague wish), and each new sketch repeats it. Read what came back, say the cause to the person, and mend that first.

An order that was begun goes on in both: builds, and sketches that were shown once and came back. «Draw #12 anyway» is the person's word, and you do it.

**A founding (`kind:found`) is never a job to take.** `next` names it apart, because the founder writes it stage by stage with its person (`founding.md`), and no sketcher draws it.

**An order whose sketch was sent back twice is not offered again.** `next` names it apart: the order is wrong, not the drawing. Ask its writer for its smallest form (`questions.md`), write that into the issue, and write the comment `<!-- office:review -->` saying what changed. From then on it is offered like any other. An accept in between starts the count anew.

### 4. What each label and line does

The labels and their colours are in `github.md`, 3.2. A line stands at the start of its own line, above the first `##` heading, outside any code block; the issue form's `### Deadline` with the value under it reads the same.

| Label | Effect |
|---|---|
| `prio:1` … `prio:4` | the priority; with two, the best counts |
| `now` | first of all, and due today, **only on the day it was put on**. On a later day it counts for nothing, and the reason says «now was set on 12-01; set it again». It is booked today or not at all |
| `whole` | never split: all its minutes on one day |
| `waiting` | waits for something outside GitHub: no place until the label is taken off; `Follow-up:` says when to look again |
| `repeat` | comes back on the days of its lines `Repeat:`, `From:`, `Until:` |
| `area:<name>` | a filter only; it moves nothing |

| Line | Effect |
|---|---|
| `Deadline: YYYY-MM-DD` | must be on the test branch by this day; it sorts, and its days are booked before it |
| `Start: YYYY-MM-DD` | no day before this one. The same day as the deadline makes a **fixed day** |
| `Minutes: N` | the guess, 1 to 1440; none counts as 30. Above 1440 is not read: split the order |
| `Per day: N` | at most this many on one day |
| `Repeat: daily`, or `Repeat: sun tue` | the days of a `repeat`; needs `From: YYYY-MM-DD`, and may have `Until:` |
| `Follow-up: YYYY-MM-DD` | beside `waiting` |

- **A value that does not read counts as absent, and is said** (`Deadline: "next week" not read`). A line written twice: the first counts, and that is said too.
- **A milestone's due date is a deadline** of every order in it; the earlier of the two counts. A line `Start: YYYY-MM-DD` in the milestone's description opens its period, and an order whose own dates fall outside it is a conflict.
- **No stage label** counts as `not-ready`. With two, the one put on last counts.

You write these from the person's words. «It must be out by Thursday» is the line `Deadline:` with that day's date; «this is urgent» is a question (important too, or only urgent?) and then the label. Read the issue again just before you change its body, and send the body from a file:

```sh
gh api repos/<R>/issues/<n> --jq .body > body.md      # change the line in body.md with your editor tool
gh api -X PATCH repos/<R>/issues/<n> -F body=@body.md --jq .number
gh api repos/<R>/issues/<n>/labels -f 'labels[]=prio:1'
```

### 5. The comments that change the plan

A comment whose **first word** is one of four commands is read, from the repository's owner, a member or a collaborator. Only its first line counts, one command a comment. You write it for the person from what they say: «I did half an hour on #12» is a comment `done 30` on #12.

| Comment | Effect | Refused when |
|---|---|---|
| `done 30`, `done 30 2026-12-01`, `done` | that many minutes are done (on that day; none named, the comment's day). `done` alone is all that is left. Never more than its `Minutes:`; when all are done the reason says «all minutes done; close it». It closes nothing | the day is to come; on a `repeat`, a day that is not one of its days |
| `skip`, `skip 2026-12-01` | a `repeat` leaves out that day | the order does not repeat |
| `later` | not today: from tomorrow. It counts on the day it is written only | a fixed day, an order with `now` set today, a `repeat` |
| `after #7`, `after owner/name#7` | it waits for #7 | it would close a circle; itself; an issue that is not there; a `repeat`; 50 links already |

- **`after` counts in the order at once.** The next `pass` makes it GitHub's own «blocked by» and puts 👍 on the comment, so it is never applied twice: a link a person takes off later stays off. A refused one gets 😕, and `why` says the reason. To undo `after`, take off the «blocked by» link; to undo the others, delete the comment.
- You may also set the link directly, where `gh` is 2.94 or later: `gh issue edit <n> --repo <R> --add-blocked-by <m>`. Anywhere, also in a cloud session:
  ```sh
  id=$(gh api repos/<R>/issues/<m> --jq .id)          # the blocker's internal id, not its number
  gh api repos/<R>/issues/<n>/dependencies/blocked_by -F issue_id="$id" --jq .number
  ```
- A comment that begins with one of these words and does not read as a command changes nothing, and `why` names it.

### 6. Circles and conflicts, and the pass

**A circle:** orders that wait for each other. GitHub and the clerk both refuse a link that would close one; where one exists all the same, it is named. **A conflict:** dates that cannot all be true, among them a `Start:` after the deadline (its own, or that of an order that waits for it), dates outside the milestone's period, a `repeat` without `From:`, `now` on an order that has another day's date, and `Per day:` below `Minutes:` on an order that cannot be split. Both take the order out of the list, and whatever waits for it is `blocked`, until **a person** removes a link or changes a date. The clerk never picks for them: say its sentence («#5 cannot start on 2026-12-10 (its Start) and be on test by 2026-12-08 (its Deadline). Change one of the dates.») and ask which.

**`node <S>/clerk/clerk.mjs pass <R>` is the one command that keeps GitHub in step.** It writes, and only this:
1. exactly one stage label on every open `office` issue: none gets `not-ready`; of two, the one put on last stays; an issue by someone who is not a collaborator gets `proposed` until a person inside takes it off;
2. each `after` as «blocked by», with its 👍 or 😕;
3. one comment `<!-- office:circle -->` or `<!-- office:conflict -->`, with the sentence, on each order concerned; never the same one again;
4. the pinned issue «Do now»: opened once, and rewritten only when the order changed.

It closes nothing, and changes no priority, date, assignee or existing link. `--dry-run` says what it would write. Run it when you wrote an `after`, when the person wants «Do now» kept on GitHub (say that it opens and pins one issue, before the first time), and at the end of a sitting that moved orders. No timer is needed.

**How the days are booked.** Each person has 240 minutes a day across the orders assigned to them (those assigned to nobody share one such day); today only the part of the day still left. Fixed days and repeats are booked first, whole or not at all. Then room is held for every order with a deadline, as late as it can be, so that work with no date never eats it. Then every order is booked in its place: at most 60 minutes a day for one with no date, never in crumbs (the smallest piece is 5 to 25 minutes, by its size), and `whole` on the first day that fits it all. An order whose minutes do not fit before its deadline gets **no** days and says so: `at risk: needs 300 min before 12-08, has 140`. One whose deadline has passed gets none either: it needs a new date. Bring both to the person; they are the point of the plan. The minutes are guesses: `why` shows the guess beside the time the order really spent in each stage, and the weekly note shows the same for each kind.

### 7. «Add …»: a few words become an order

`add <R> --from <file>` makes one issue from each line, and what it recognises becomes a label or a line. It uses no AI, so what it read is always printed. ` / ` separates the pieces, and up to three pieces at the end of the first (minutes, a deadline, a priority) need no separator:

```text
show the due date on the loan / 45m / by thu / important
members cannot renew twice urgent 30m
print the overdue list / after #12 / whole
```

| Words | Become |
|---|---|
| `45m` · `90 min` · `1.5h` · `1h30` | `Minutes:` |
| `by thu` · `due 12-20` · `today` · `tomorrow` · `before mon` (the day before) | `Deadline:` |
| `from 12-10` | `Start:` (with a repeat, `From:`) |
| `important and urgent` · `important` · `urgent` · `normal` | `prio:1` · `prio:2` · `prio:3` · `prio:4` |
| `now` · `whole` | those labels |
| `every sun tue` · `daily` · `until 12-31` (with a repeat) | `repeat` and its lines |
| `after #12` | «blocked by» |

- A piece reads whole or stays in the title. A day already past stays in the title; `MM-DD` is the next such day.
- Each issue gets the labels `office` and `not-ready`, and is read back by its number.
- Other languages' words come from the settings (`captureWords`); Arabic and Persian digits read as digits anywhere.
- It is for a quick list. A wish that needs questions goes the full way (`github.md`, 3.5 A and B).

`node <S>/clerk/clerk.mjs labels <R>` makes the labels that are missing. One that is there with another colour or meaning is the team's: it is kept, and named.

### 8. The settings, and their defaults

**None is needed.** In a project with a Brain, `brain/office.json` gives `repo`, `testBranch` and `testSite`; it may also give `timezone` and `officeLogin`. A person's own file, `~/.office/office.json`, comes first when it is there (the Hermes office keeps the same file):

| Key | Default | What it does |
|---|---|---|
| `repos` | the project's own repository | several repositories in **one** order: `[{"repo": "owner/name", "test": "test", "testSite": "https://…"}]` |
| `timezone` | `brain/office.json`'s, else the machine's | which day «today» is, and on which day `now` was set. Set it in `brain/office.json` when people or a cloud session work from several zones |
| `officeLogin` | none: the repository's collaborators, its owner and the login `gh` holds | whose marks (`<!-- office:… -->`) count as the office's. One login, an App's `<name>[bot]`, or a list. Set, it is also the only login that may run a `pass` |
| `minutesPerPersonPerDay` | 240 | 0 to 1440 |
| `horizonDays` | 90 | how far the days are booked, 1 to 366; a later date in an order stretches it |
| `dayStart`, `dayEnd` | `08:00`, `22:00` | today's minutes shrink between them |
| `sketchLimit` | 7 | no new sketch from `next` while this many wait for a person |
| `sentBackStop` | 0.3 | 0 to 1: the stop rule's share (section 3). `1` switches it off |
| `passFirst` | `false` | `true`: `now`, `next` and `why` make a pass first when this machine made none in the last five minutes |

The numbers are starting guesses: change them when a real week says otherwise. A value out of its range is refused with its words. `--config <file>` names another file. The clerk keeps `clerk-state.json` beside the settings, written only by a `pass` or a note.

**A person's own list** may be a repository of its own, `{"repo": "owner/life", "kind": "life", "budgets": {"total": {"fri": 60, "*": 180}, "home": {"*": 45}}}`. There every open issue is a task, with no `office` or stage label; the minutes are the weekday's `total`, and a task labelled `cat:home` takes from `home` as well; with no `budgets` nothing is booked. `now` shows Today, the week, what to follow up and what has no place. Its issue form is `clerk/forms/task.yml`. Nobody but the person works it: `next` refuses it.

**The notes of the day, the week and a release** (`meeting daily`, `weekly`, `release`, `due`), who writes them and how they are read: `meetings.md`.

**The fixed words** are in `clerk/words.json`, once. A test holds `order.mjs`, `github.md`, SKILL.md, the Hermes dispatcher and the `/brain` pages to them.

### 9. Where it runs, and what it asks GitHub

- **Every request is `gh api`.** On a person's machine most reads are one GraphQL request for 40 issues.
- **Where GraphQL is refused** (a Claude cloud session answers it 403, and `gh issue` and `gh pr` with it), the clerk says so once and does everything over REST: the same order, at a few requests an issue. **One thing has no REST form: pinning an issue.** So from there a `pass` opens no «Do now» and no «Meetings»; one it opened itself earlier is still rewritten.
- In a cloud session `gh` may not say whose login it holds: reading goes on, `pass` refuses, and `mine` asks for `--for <login>`. An issue in a repository the session may not read is an outside wait, «unknown».
- **An issue can have 50 blockers.** One that `gh` cannot see still counts: `waits for an issue it cannot read`.
- Other programs may use `clerk/order.mjs` as it is: `order(issues, settings, today, clock)` reads no file, no clock and no network, so every view that calls it agrees.

### 10. What it deliberately does not do

- It never decides for a person: no priority, date, assignee or link is changed, no order is closed, no conflict is settled.
- No clock times: a day holds minutes, not hours. No alarm, no calendar, no reminder; a date reaches a person when a session reads them the list, or in «Do now».
- Nothing is checked while someone types an issue. The next run says what did not read.
- It does not judge whether an order is clear or worth doing, and reads no word of it beyond the lines, labels and commands above.
- It moves no issue between repositories, and needs no project board and no GitHub Actions.
