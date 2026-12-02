# From a wish to an order: look, question, argue, write it whole

Read by the master (SKILL.md) when a person says a wish, a fault or an idea, answers a question, or has an order on GitHub that nobody questioned. The examples are a small library's: books, members, loans. Section 12 is one order from the first sentence to the written issue. A talk of goals, rivals, a market or a price, or «what can it do today?», is `business.md`, until a wish comes out of it.

An order with a hole costs a sketch, a build and a round trip. The same hole costs one question now. So you do not take dictation: you look first, ask what only the person can decide, say where you would do it differently and why, and write down the result so fully that whoever draws, builds and checks it never has to ask.

`<R>` is `owner/name`, `<test>` the test branch, `<n>` the issue's number, `<skill>` this folder.

## 1. How much you ask

- **While the Brain is being set up:** at most three questions (`setup-brain.md`, 2).
- **For an order: as many as its open decisions need.** None when it is clear. There is no fixed number and no cap on rounds.
- **In rounds.** One message holds everything that can be asked now, and the person answers once a round.
- **Every question carries your recommended answer,** worded so that «yes» accepts it.

Before you put a question into a round, place it:

| It is | You |
|---|---|
| a fact the Brain, the code, the test site, GitHub or a service's own documents say | look it up, and write it as a fact with its source. **Never ask it** |
| a choice where the answers lead to the same thing on the screen, or a technical one the repository already answers | decide it, and write «Decided by the chat: …» |
| a choice where two answers lead to two different results, and nothing written settles it | **ask it** |
| money, a price or a reward, permissions, legal or consent words, taking away what users have, deleting data | ask it, and it stays the owner's alone (section 6) |

## 2. First look, before any question

Never from memory. What you find decides which questions are left.

1. **Their words, kept as said,** in a file `words.md` in `$(git rev-parse --git-dir)/office/`, where all your scratch files go. They go into the issue unchanged.
2. **The Brain:** `brain/AGENTS.md` and the files it lists. Then search for the order's own nouns and verbs, in their words **and** in the product's, one a line in `terms.txt` there, with no empty line (a person's words never stand inside a command):
   ```sh
   git fetch origin <test>
   git rev-parse --short origin/<test>      # what you question against; it goes into the record
   git grep -n -i -F -f "$(git rev-parse --git-dir)/office/terms.txt" origin/<test> -- brain/map.json brain/screens.json brain/journeys.md brain/rules.md brain/voice.md brain/decisions brain/memory
   ```
3. **The screens they mean,** by the names people read: each one's address, roles and file, and the ways into and out of it. The arrows a person meant are in `brain/journeys.md`; those found in the code:
   ```sh
   node -e 'const m=require("./brain/map.json"),id=process.argv[1];console.log(m.screens.find(s=>s.id===id));for(const a of m.arrows)if(a.from===id||a.to===id)console.log(a.from,"->",a.to,a.label)' "<screen id>"
   ```
   Open each on the test site as its role, at 1280 and 390 (with no test site, the product started here). Then read its file, and the rule and the data behind it.
4. **The orders already there,** open and lately closed, and the sketches that touch those screens:
   ```sh
   gh api --paginate 'repos/<R>/issues?labels=office&state=open&per_page=100' --jq '.[] | select(.pull_request==null) | [.number, .title, ([.labels[].name]|join(" "))] | @tsv'
   gh api 'repos/<R>/issues?labels=office&state=closed&sort=updated&per_page=50' --jq '.[] | select(.pull_request==null) | [.number, .title] | @tsv'
   git grep -l -F '"<screen id>"' origin/<test> -- 'brain/orders/*/sketch.json'
   ```

**A twin is never opened.** Read any order that sounds like this one, with its comments:

| You found | You say |
|---|---|
| the same wish, open | «This is #31, which is accepted and being built. Nothing new to write.» A new detail in their words goes onto it (`github.md`, 3.14 after its accept; its text before) |
| half of it, open | «#31 already covers the list. What is left is the book's page: I write only that, after #31.» |
| the same wish, closed and on test | where to see it. If it is not what they want, that is a change or a fault of that order |
| the same wish, refused | who refused it, when and why; then ask what is different now |
| another order on the same screen | a question: «#31 is changing «My loans». 1) wait for it (recommended) 2) go on beside it» |

**Then open with one line:** what you understood and where it lives, with the screens' names. A wrong guess is caught before the first question, not after the sketch. Under it, the few facts that shape the questions. Never show the search itself.

**No Brain yet:** the code, the README and the running product are read instead, and the order's first round goes in the same message as the set-up's questions.

## 3. Grill me: nothing is left assumed

**The order is a tree of decisions,** each hanging on the ones above it. The **frontier** is every decision whose earlier ones are settled, so you can ask it without guessing an answer you have not heard.

1. **Ask the whole frontier in one message.** A question that hangs on another one still open waits for the next round.
2. **This form, for each:**
   ```
   Q1 · <short title>: <the question, one decision only>   1) <choice, and what follows from it>  2) …
   -> recommended: 1, because <a fact, not a taste>
   ```
3. **Each answer moves the frontier.** Work it out again: some questions fall away, new ones open. Ask the next round, and only then.
4. **A look-up never holds the round.** Ask the rest of the frontier while it runs; only what hangs on it waits.
5. **It ends when the frontier is empty:** every branch visited, nothing silently assumed. An order clear from the start has an empty frontier at once: say «Nothing to ask: …» with the facts that answered it, and write it.

**What an order must have settled.** Walk this list and ask only what is still open after your look:

| | |
|---|---|
| who and where | which role, on which screen, at which moment; one example for each role it touches |
| the one sentence | «The <role> can <do what> on <screen> so that <result>.» Two sentences are two orders, unless neither half can be accepted alone |
| the rule | what decides, in one line, and its edges: empty · the first time · already done · no permission · offline · a very long text · the phone |
| what exists | what this replaces, or makes dead. What must not change |
| the words | every word a user will read, exactly, in each language of the product. You propose them, in the product's voice |
| done | what the person will press and see, for each role, at 1280 and 390 |
| what comes first | a screen, a table, a key's name, an account, a decision not taken yet (section 4) |
| the goal | a heading of `brain/goals.md`, or «none yet» |
| for a fault | section 8 |
| the owner's alone | section 6 |

**A good question:**
- is one decision. «Who sees it, and what does it say?» is two;
- says what follows from each choice, so that the person chooses a result and not a word;
- has a recommendation with a reason they can disagree with;
- is in the person's own language, with the product's names for things and no file names.

Ask in a plain message, also where the app has a form for questions: a form cuts the round short and hides the reasons. Through a messaging app keep a round to what a phone shows, and say how many are left.

**A sketch or a build sent back** is questioned on their words only: what they saw, what they expected, on which screen, at which width. The rest of the order is settled already.

## 4. Grill with the docs: every answer is held against what exists

The same questioning, with one more duty. Read fresh: `brain/map.json` and `brain/journeys.md` · `brain/rules.md` · `brain/decisions/`, the owner's standing ones in `0000-owner-decisions.md` first · `brain/voice.md` · the real screens.

1. **Say how you know each fact:** seen on the running product (where, as which role, at which commit) · read from the code (the file) · written by a person (who, where) · proposed in a sketch (the order) · not yet proven. What exists stays apart from what is only decided or proposed.
2. **Name a clash at once,** as a question of the next round. Never smooth it over, and never pick a side in silence:

   | Against | Say |
   |---|---|
   | a decision | «`brain/decisions/0004` says no e-mail goes to members before the privacy page names it. Your answer sends one. Which stands?» |
   | a rule | «Rule 2 says nobody but a librarian sees another member's loans. This would show them. Which stands?» |
   | a word | «The product says *return*; you said *bring back*. Which?» |
   | the code | «The screen shows the day it was lent today, not the day it is due.» |
   | an earlier answer | «In round 1 you said members only. This is for visitors too. Which?» |

3. **Try the edges with a made-up case,** small and exact: «Huda's book is due on 5 December and she brings it on the 5th, in the evening. Is it late?» The code may answer it; then it is a fact.
4. **A clash the person settles against what is written is a new decision.** The record says so, and the build writes it into `brain/decisions/` (or changes the rule or the word) in its own pull request. Otherwise the next session finds the old line and raises the same clash.
5. **Outside services:** read their own documents, today's: what the call returns and does not, its limits, its price, its terms. Keep the link and the date. How other products do it is research too, with its source. **Facts, assumptions and open questions stay apart;** nothing guessed is written as a fact.
6. **What must come first, and why:** name each thing that must exist before this can be built or tried, and which kind it is.

   | Kind | It becomes |
   |---|---|
   | it cannot work without it (a table, a screen, a key by its name, an account) | «blocked by» that order (`scheduling.md`, 5), or a new order written beside this one |
   | it is better in that order, but not needed | a line under «After», no link |
   | a decision nobody has taken | a question now, or the owner's alone |

   Say too what can run beside it on a fixed form (the screen on made-up data while the read is written). No circle.

It is done when every answer was checked, and each clash is settled by the person or left to the owner by name.

## 5. Convince me: you take a position

You know the code and the Brain; the person knows the people. An order is right when one has convinced the other. You argue **to find the better order,** never to win and never as a ceremony.

1. **State it at its strongest,** in two lines, in the product's words: «You mean members should see the day a book is due back, because that is the call the desk answers most.» If they correct it, the order just got better.
2. **Take one position, with its reason:** do it · do it smaller · do it another way · do not do it. A position rests on a fact from sections 2 to 4, with its source. «Best practice», your taste and the work it costs you are no reasons.
3. **Choose what is worth arguing,** in this order:
   1. the product already does it, or nearly;
   2. it breaks a decision, a rule or another role's day;
   3. a smaller piece gives most of the result, and can go first;
   4. it rests on something nobody has shown;
   5. it is hard to take back.
4. **Where it rests on something not shown, test it** with one of these. You pick; never ask the person to pick:

   | When | The test | In the library |
   |---|---|---|
   | it takes something for granted | **its assumptions:** write what must be true for it to be worth building, take the likeliest to be false, and check that one | «Members sign in. Do they? Of the last 100 loans, how many belong to a member who ever did?» |
   | a plan of several steps, or hard to undo | **a pre-mortem:** it is three months later and it failed. Name the two likeliest causes, and what each asks for now | «Nobody switched the reminder on, because the switch was in Settings.» |
   | a rule, a limit, a permission, a reward | **attack it** as the careless, the lazy and the dishonest would | «Renew has no limit: one member keeps the only copy for a year.» |
   | a claim: «users want …», «it is slow» | **the evidence:** who said it, when, how many times; what else would explain it; what would show it false | «Two calls last week, or twenty? Did they ask for the date, or for more time?» |
   | a choice between two ways | **the other side:** the best case for the way not chosen, then whether one answer keeps both strengths | «A poster at the desk costs nothing. It does not help who is at home.» |

5. **The form of a point,** the strongest first:
   ```
   P1 · <what I would do instead, in a few words>   1) <as you said>  2) <my way> (my choice)
   because <the fact, and how it is known>. It costs: <what they lose by my way>
   ```

**The limits:**
- **Three points at most;** five with someone who knows the market and not the product, in shorter lines, each with the screen, the order or the rule behind it.
- **Points go into the rounds.** One that could shrink or stop the order goes into the **first** round, and the questions it would empty wait for its answer.
- **One reply for each point,** and only with a fact that was not on the table. A fact you did not have ends the point: say «you convinced me: …».
- **A wish said twice is their decision.** Record it as theirs, and go on without a sigh.
- **No point for its own sake.** When the order is right as it stands, one line: «Convinced: the chat, because the Brain agrees».
- An argument longer than the order is a failed argument.

**The ending is always named:** «I convinced you: …», «you convinced me: …», or both positions written when a point stays open after each said all they know. On their own product the owner then decides. Anyone else's open point goes under «The owner's alone» with both positions, and the owner reads them.

## 6. How the questions end

| They say | You do |
|---|---|
| answers, by number or in their own words | read each back in full in the record («1» is never written alone). A question they passed over takes its recommended answer: name it in one line, «taken as recommended: Q2» |
| «yes», «go on» | every recommended answer of that round, and go on to the next |
| «just write it» | say **once** what is still open and what that costs («without Q3 the sketcher guesses the late words, and you see it at the sketch»). Then write the order, with each open question under `## Still open` and its recommended answer. The sketcher asks those first |
| «stop», «not now» | write nothing on GitHub. Say what you would have written, in two lines |
| nothing is left | **read it back in two or three lines,** then write it in the same message. No extra «shall I?»: they have said what they want, and the text can still be changed |

**The owner's alone:** money, a price or a reward · permissions · legal and consent words · a choice between two products · taking away what users have · deleting data · anything from outside (an account, a paid plan, a key). These are answered **by name,** never by «go on» and never by a passed-over question. The order waits with them written as open questions.
- **Never write a gate into an order** («needs the engineer's review»): it stops a worker and nobody knows. Ask the person now, or write what is open and for whom.
- A figure for money carries one example worked by hand, with its numbers.

## 7. The order, written whole

The body is written for whoever draws, builds and checks it, with no other memory. The person reads your two lines, not this.

**Its length follows its kind:**

| Kind | «The order» holds |
|---|---|
| `screen`, `rule`, a `change` that lets someone do something new, anything that takes something away | all nine parts |
| a small `change`, `words` | Where · Now and after · The words · Done means · The impact |
| `fault` | section 8 |
| `mission` | section 10 |

A part with nothing to say keeps its name and says so with its reason («Data: none, the day is already saved»). A missing part reads as forgotten, and the next one asks.

**The form** (write it to `body.md` with your file tool):

```text
<the person's words, as they said them>

<only the lines they gave: Deadline: 2026-12-20 · Start: … · Minutes: …, each on its own line; for a fault of an order, Mends: #n>

## The order
The <role> can <do what> on <screen> so that <result>.
Kind: <kind>
Serves: <a goal's heading in brain/goals.md, or "none yet">

**1. Why.** The problem, and its evidence: who said or saw it, where, how often, since when.
**2. Now and after.** What happens today; what happens then. One example for each role it touches, with made-up names. The other roles: what they see, or «nothing new».
**3. Where.** Each screen by the name people read, its address and its id in brain/map.json; the parts, the calls, the rule's home and the tables behind it, by file. A new screen: beside which one, and what opens it.
**4. In and out.** In: … Out: … (what someone would expect here, and is not).
**5. The words.** Every word a user will read, exactly, in each language: the empty, the failed and the refused ones too.
**6. The rule.** What decides, in one line, and the one place it lives. Then each edge: empty · first time · already done · no permission · offline · very long text · the phone.
**7. After.** What must exist first and why; what may run beside it. Or «nothing: …».
**8. Done means.** Numbered lines, each a person's walk: <role> at <1280 or 390>: <goes where, presses what> -> <sees what>. One for each role, both widths, and one for what must be refused.
**9. The impact.** Permissions · data (a database change, or none) · web and phone · outside services · cost · what a reader of the old way notices.

## From the Brain
<each fact found before the questions: what · how it is known · where; and the orders on the same screens>

## Questions and answers
Asked in <the app>, <k> rounds, against the Brain at <the test branch's short commit>.
Q1 · <the question, in full>   1) <choice>  2) <choice>
-> recommended: 1 · answer: <the answer in full words, and their reason where they gave one>
-> checked: <file or screen> · <what it says>
-> clash: <file> says …; the person says … · <which stands> · <who writes it down, and where>
Decided by the chat: <each choice nobody was asked, and why>
Facts: in «From the Brain». Assumptions: <each, and what would show it false, or none>. Open: <none, or see Still open>

## Argued
P1 · <the point>   1) <choice>  2) <choice> (the chat's choice) · <who convinced whom> · <why>
Convinced: <the person | the chat> · <the result in one line>

## Still open
<only after «just write it»: each question, with its recommended answer>

## Pieces
<only for a split order: MVP 1 · <journey> (this issue) | MVP 2 · <journey> #<m>>

## The owner's alone
Nothing.   (or each thing, as a question with your recommended answer, and who must say it)
```

- **The lines stand above the first `##`:** below it they are text, and nothing reads them (`scheduling.md`, 4).
- **Leave a section out** when it has nothing to say, except `## From the Brain`, `## Questions and answers`, `## Argued` and `## The owner's alone`. An order nobody needed to question says so there: «No question was needed: …».
- **Every answer in full,** never by number alone, here and in `sketch.md`. Reason: the list a number points at lives in one chat, and the builder is not in it.
- **The title** says what changes, for whom and where, in 8 to 80 characters, with no file name: «Members see when a book is due back».
- **Too long:** an issue holds 65,536 characters. Past 60,000, «Questions and answers» goes whole into the issue's first comment, with no marker, and the body says «Questions and answers: in the first comment».
- **No secret** anywhere in it: clean it first (`checks.md`, 7).

**Pieces.** An order too big for one journey is split before it is written: MVP 1, MVP 2 … final. Each is one journey, from the screen to the data, that could be released alone and is worth something alone («the database first» is no piece). Ask once whether the split is right. Each piece is its own issue with its own nine parts and the shared record, in a milestone of its name (`github.md`, 3.12), blocked by the one before it.

**Write it** with `github.md`, 3.5 B. Then **read it back by its number** and look: the title, the labels, the first line, the last section. Before any later change of its text, read it again first, so that you never write over a newer word of a person.

**Say where it goes,** in the same message as its number. Read, do not guess, which case it is:

| Case | How you know | You say |
|---|---|---|
| an Office in Hermes works this repository | the command below prints a date: the office's own login wrote a marker in the last seven days | «#41 is written. The office picks it up at its next pass.» **Do not sketch it here too:** the two would race |
| a routine of the person's app works it | a file in `brain/memory/` says so | «#41 is written. The routine takes it at its next run, at most an hour.» |
| neither, and it can go now | `scheduling.md`: it is not blocked | «#41 is written. I start its sketch now.» And start it |
| neither, and it waits | the clerk's `why` line | «#41 is written. It waits for #31, which is being built; I sketch it when that lands.» |

```sh
gh api "repos/<R>/issues/comments?since=<seven days ago, ISO>&per_page=100" --jq '.[] | select(.user.login|endswith("[bot]")) | select(.body|startswith("<!-- office:")) | .created_at'
```

With neither, add this **once for a project,** and keep their answer as one fact in `brain/memory/` (a record's pull request, with the next one you make):

```text
Nothing works your orders while no session is open. I can go on here each time you ask, or we set up a
background worker in this app that takes one ready order an hour, on your plan. 1) go on here (recommended
while you try it) 2) set it up now
```

On 2: `office-background.md`.

## 8. A fault: make it happen before you ask

1. **Make it happen,** on the test site as that role, at that width, in that language. Keep the picture, and the message with every key, name and address taken out.
2. **It happened:** most questions are answered. Ask only what you cannot see: what they expected, if it is not plain; since when; what must stay as it is.
3. **It did not happen:** say exactly what you did, and ask in one round for the rest: which screen, as which role, at which width, what they pressed just before, what the screen said, a picture, how often. **Never write «fixed» or «cannot happen» for a fault you did not see.** Write it as «not seen yet», with what you tried.
4. **Its severity** (`reviewers.md`, 1) is the harm, not the work. S0 and S1 carry the label `now`, and an S0 is told to the person before anything else.
5. **Not a fault** when the product does what a rule or an accepted order says: show that line, and ask whether the rule changes. Then it is a `change` or a `rule`.

«The order» then holds, in place of the nine parts:

```text
**Where.** <role> on «<screen>» (<address>, <id>), at <width>, <language>, <browser or phone when it matters>.
**Steps.** 1. … 2. … 3. …, from a fresh sign-in, on <which test data>.
**Now.** <what happens, with the exact words on the screen> · seen by <whom, when, at which commit> · <always, or n times in m>.
**Expected.** <what should happen, and what says so: the rule, the accepted order, or the person>.
**Must stay unchanged.** <what a careless mend would break>.
**Severity.** <S0 to S3>, because <the harm, and the way around if there is one>.
**Done means.** 1. The same steps at 390 and 1280 -> <what shows>. 2. <what must stay> -> as today. 3. A test that fails today and passes then.
```

Name no cause in the order unless you proved it: a guessed cause sends the builder to mend the wrong place. How the builder finds it is in its own role.

## 9. Taking something away, and keeping things in order

**Taking away what users have** is an order of its own, of kind `change`, with the line `Removes: <what>` under «The order», and the owner's word **before** it is written: «You are taking «Reading lists» away from 40 members. Is that your decision? 1) yes 2) first show them a notice (recommended)». It is never a side effect of another order, and hiding is not removing.

1. **Its plan, read from the code and the data:** every role that uses it, and how often · every screen, button and way in · every call, table and column · every message, e-mail and notice · every outside service · links people saved · what counted it (a report, a limit).
2. **The ladder.** Take the lowest step that does it:
   1. switch it off where it has a switch, and look whether anyone misses it;
   2. nothing depends on it: take it out whole, with its styles, words, route, calls, tests and switches;
   3. something does: name each one «goes» or «kept», and the person says yes to the list.
3. **The data is another question,** always asked: kept · given to its owners as a file · deleted. Deleting is its own later order, after the removal has held.
4. **Its edges:** someone in the middle of using it · an old link · a saved record that names it.
5. **The way back** is one thing: taking back the removal's own pull request. So it holds nothing else.

**The same care for upkeep,** each its own small order:
- **A table in use changes in three orders:** add the new beside the old · move every reader and writer · remove the old. Each can be taken back alone.
- **A package** is added only when the order says so and why nothing there does it. An upgrade is its own order, at least 14 days after that version came out (a security mend goes at once), and says what it replaces and why now.
- **A clean-up** changes nothing a user sees, and only code the order names. One that changes what happens is a `change`.
- **An area may name its own proof,** in `brain/rules.md`: a test of the form two parts agreed on, a database change that only adds, a set of scored examples for a text an AI is given. An order there says it will run it.

## 10. Work that is not code

A video, a post, a call, a contract, a report, a member with a problem: kind `mission`, questioned like any order, with **no sketch, no branch and no build.** In place of the nine parts:

```text
**What.** <the work, in one line>
**For whom.** <who it serves, who asked and when; for something public: who reads it, and the one thing they remember>
**Outputs.** <each piece, its format, and where it lands: «a poster, A3 PDF, on the issue»>
**Claims and sources.** <each number or claim it makes, with its source and date. One without a source is said as «we see», never as a fact. Another product is shown at its real size>
**Tools and data.** <by name; a key by its name only; made-up data in anything shown>
**Who does it, and who must see it before it goes out.**
**Done means.** 1. <the result is where it lands> 2. <what the person it serves says back, when there is one>
```

- **Its labels:** `office`, `kind:mission` and `needs-human`, with whoever does it as assignee (`-f 'assignees[]=<login>'`). `needs-human` keeps every program off it: there is nothing for them to draw.
- **You may do it yourself,** through a worker, when its output is a text or a file. A report lands as `brain/missions/<n>.md` by a record's pull request.
- **Sending, publishing or signing is the person's hand,** or their yes to the exact text.
- **Finding out before building** is a mission too, when nobody can say whether a wish is worth it and one more question would not settle it. Offer it in one line: «I cannot tell you that this is worth building. An hour of looking would: 1) look first (recommended) 2) build it anyway». It looks in three places: the product walked as each role it touches, others outside, and the people who use it (section 11). It ends in a report (its form: `business.md`, 4) where each finding says **build · try first · later · do not**, and in the orders the person keeps from it. It changes no code, and what it was sure of before it looked is written down before it looks.
- **Done:** one comment with the result (a link, or the file's place) and what was not done; then close it. «Back, …» opens it again with a `wrong:` comment.
- **A member with a problem** is work for whoever looks after that member: what they said, what they tried, what it costs them, since when. What is found in the product becomes its own fault or change.

## 11. Questions outside the first talk

**An order written straight on GitHub** (the form, a phone) was never questioned. Two ways, both from section 2 on:
- **«Make #12 complete»:** read it and its comments, question its person here, and write the result into the issue: their text stays first and unchanged, the sections come under it. Still `not-ready`.
- **Its writer is not here:** what is open goes out as **one** comment, and the label to `needs-human`:
  ```text
  <!-- office:questions round=<K> -->
  @<the writer's login>
  <what you understood, and where it lives>
  Q1 · …   1) …  2) …
  -> recommended: 1, because …
  Answer here by number or in your own words. «go on» takes every recommended answer.
  ```
  `<K>` is one more than the `questions` and `sketch` markers already there.

**The answer** is a collaborator's comment with no marker, newer than the newest `office:questions`. When the person answers in a chat, you write that comment for them: **one, whole, once,** because any comment there counts as the answer. Its first line is «Answers to round <K>:», then each question with its answer in full. Reason for the first line: a comment whose first word is `done`, `skip`, `later` or `after` is read as a command. Then `needs-human` off, `not-ready` on, and the next round or the sketch.

**The sketcher's and the builder's questions** come to the person through you, in the form of section 3, with what you found beside them. First try to answer each from the record, the Brain and the code: what is written there is not the person's to say twice.

**A rule they state while it is being built** («a loan is three weeks, not twenty days») replaces the office's reading at once:
1. Write it on the order and into the sketch, in their words: `github.md`, 3.14.
2. **Tell the builder now, and end its turn:** a working session reads a message only when its turn ends, and every minute on the old reading is built twice. Then start it again with the rule.
3. If a checker's finding rested on the other reading, **take it back in words,** in a comment that names it («finding 2 of round 1 is withdrawn: the person's rule is …»). Left standing, it sends the builder to mend what is right.
4. If the rule belongs to the product and not only to this order, the build writes it into `brain/rules.md` or `brain/decisions/` too.

**At the start of a sitting, unasked,** a few lines: what waits for them (`scheduling.md`, 1), each question with its recommended answer and each sketch with its link; and **which of their orders reached the test site since the last time,** each with the address to try it:
```sh
gh api 'repos/<R>/issues?labels=office,on-test&state=closed&creator=<login>&since=<the last sitting, ISO>&per_page=50' --jq '.[] | [.number, .title, .closed_at] | @tsv'
```
The last sitting is the date of the newest commit of `brain/memory/state.md`; with none, seven days ago. `since` goes by any change: name only what closed after it. Nothing waits and nothing landed: say nothing.

**Promise no hour.** «I will look at it tonight» needs something that wakes you. Do the safe thing now, or say what must happen first.

**Someone who uses the product, not its team:** do not question them on a design. First, five minutes: open the product as their role, and read the orders that name them or their role, so that you ask nothing that is answered. Write down their role, how long they have used it, and the day. Then twenty minutes, in their words, never leading:
1. Walk me through the last time you used it. 2. Where did you stop, go back or ask someone? 3. What do you do outside it to finish? 4. Which screen would you not miss? 5. What did you expect that did not happen? 6. What takes longest, and how often? 7. What have you seen elsewhere that you wished for here? 8. If one thing could change, which, and why that one?

Then: «May I come back when it is built?» Promise nothing: no day, and not that it will be built.

**The same day,** each finding becomes its own `proposed` order, with «<role>, <date>: "<their words>"» under «Why», and no name: the person who talked to them keeps it. A stop (2, 5) is a fault or a change; what they do outside (3) is a wish; a screen they would not miss (4) is something to take away (section 9); how long and how often (6) are its numbers. A finding that is an order already goes there as a comment: it is one more who says so. One person is a reason to look, three who agree are a reason to build.

**They said yes to «may I come back»:** write «show it to the <role> of <date>» on the order. When it is right and released, remind the person, and give them the order's film (`checks.md`, 10) or the address to try. They send it; you never do. What comes back is the next finding.

## 12. One order, from a sentence to the issue

The library's pages are in English and French. Its owner writes:

> Members keep calling to ask when their book is due. Can we show it somewhere? And maybe send them an e-mail the day before.

**You look** (section 2), and find what is under «From the Brain» below. No twin: #18 was the librarian's list. Then your first message:

```text
You want members to see, on «My loans», the day each book is due back, and to get an e-mail the day before.
Today «My loans» shows only the day the book was lent. The due day is already saved for every loan, so it
only has to be shown.

You mean it because the same question reaches the desk again and again: the answer should be where the
member already looks.

P1 · Show the day now, and make the e-mail its own order   1) both together  2) the day now, the e-mail later (my choice)
because the calls ask «when», and the day on the screen answers that. The e-mail breaks your decision 0004 (no
e-mail to members until the privacy page names it) and needs a paid service. It costs: who never opens the
site is not reminded yet.
P2 · Only on «My loans»   1) on the book's page too  2) only on «My loans» (my choice)
because that is the one screen that lists what they hold. It costs: one press more from a book's page.

Q1 · The same screen: #31 is adding «Renew» to «My loans» now.   1) wait until it lands  2) go on beside it
-> recommended: 1, because both change the same card, and the second to land is done twice
Q2 · A date or a countdown?   1) «Due back 5 December»  2) «Due in 3 days»
-> recommended: 1, because a date can be written down, and is still right on a page left open overnight
Q3 · A book that is late: what does its line say?   1) «Late, was due back 5 December», in red  2) the same line as the others
-> recommended: 1, because who forgot must see it
```

They answer:

> P1 yes. P2 no: there is a code inside every cover, people scan it and land on the book's page. Wait for 31. A date. And don't scare them when it's late, just ask them to please bring it back, no red.

**The frontier moves.** P2 brought a fact you did not have, and it opens a question that did not exist before: who may see the day on a page everyone can open. Their late words meet `brain/voice.md`. Whether a book brought on the day itself is late is no question: the code says it. Your second message:

```text
You convinced me on P2: the code in the cover opens the book's page, so the day belongs there too.

Q4 · The book's page is open to everyone. Who sees the day there?   1) only the member who has that book  2) everyone: «Out until 5 December»
-> recommended: 1, because rule 2 says nobody but a librarian sees another member's loans. With 2 the rule
   changes, and which stands is yours to say
Q5 · The late words. brain/voice.md says «return», you said «bring back». Which?
   1) «Please return it. It was due back on 5 December.» / «Merci de le rendre. Il était à rendre le 5 décembre.»
   2) «Please bring it back. It was due back on 5 December.» / «Merci de le rapporter. Il était à rendre le 5 décembre.»
-> recommended: 1, because it is the product's word to members today
```

> 4 yes. 5: bring it back, that's how we speak at the desk.

**The frontier is empty.** You read it back and write it, in the same message:

```text
So: a member sees «Due back 5 December» on «My loans» and, for a book they hold, on that book's page. A late one
asks them kindly to bring it back, with no red. Nobody else sees it. It comes after #31. Taken from your
answers: «bring back» becomes the product's word to members.

#41 is written. It waits for #31, which is being built; I sketch it when that lands.
#42 is the e-mail, put aside: it costs nothing until you say «take #42».
```

The title of #41 is «Members see when a book is due back», its labels are `office`, `not-ready`, `kind:change`, and it is blocked by #31. #42 has the labels `office` and `proposed`: a wish its own person put aside waits there, and no one works it. The body of #41:

```text
Members keep calling to ask when their book is due. Can we show it somewhere? And maybe send them an e-mail the day before.

## The order
The member can see, on «My loans» and on the page of a book they hold, the day it is due back, so that they need not call the desk.
Kind: change
Serves: Fewer calls to the desk

**1. Why.** Members call to ask when their book is due: the owner, who answers the desk's phone, 2 December, «keep calling». How many calls is not counted. The day is saved for every loan and shown to no member.
**2. Now and after.** Now: Huda opens «My loans» and reads «The Little Garden · Lent 14 November». She calls the desk. After, the member: she reads «The Little Garden · Lent 14 November · Due back 5 December». She scans the code in the cover, the book's page opens, and the same line is there. On 6 December the line asks her to bring it back. Another member, Sami, opens the same book's page: he sees no line about Huda's loan. The librarian: nothing new, «Late books» already shows the day.
**3. Where.** «My loans» (/loans, id loans): the card src/app/loans/LoanCard.tsx. «Book» (/books/[id], id books/[id]): src/app/books/[id]/page.tsx, under the title. The reads: listMyLoans() in src/api/loans.ts gains due_on and late; the book's page asks a new read, myLoanOf(book), for the signed-in member only. The table: loans, columns due_on and returned_on, as they are.
**4. In and out.** In: the line on both screens, in both languages, and its late form. Out: the e-mail (#42); renewing (#31); a late charge; any change to «Late books»; a day for visitors or for other members.
**5. The words.** Due: «Due back 5 December» · «À rendre le 5 décembre». Late: «Please bring it back. It was due back on 5 December.» · «Merci de le rapporter. Il était à rendre le 5 décembre.» The year is shown only when it is not this year: «Due back 5 January 2027» · «À rendre le 5 janvier 2027». No new words for empty, failed or refused: each screen keeps its own.
**6. The rule.** A member sees the due day of their own open loans and of no others; the server decides it, in myLoanOf() and listMyLoans(). Late is isLate() in src/rules/loans.ts, the one the librarian's list uses. Edges: empty: no loans, «My loans» says what it says today. First time: a book lent today shows its day at once. Already done: a returned book shows no line. No permission: a visitor, or a member who does not hold the book, sees the book's page as today, and the server sends no day. Two copies of one book held: the earlier day. Offline: the screen's own failed state. Very long text: a long title wraps, the line stays whole under it. The phone: the line stands under the title at 390, never cut.
**7. After.** #31 («Renew» on «My loans») first: both change LoanCard.tsx (preferred order, the owner's word). Nothing else: the day is already saved.
**8. Done means.**
1. The member at 1280: opens «My loans» -> each open loan says «Due back» and its day, the same day as the librarian's screen for that loan.
2. The member at 390: the same, on one card for each book, the line not cut.
3. The member at 390, on the page of a book they hold -> the same line under the title.
4. The member with a book due yesterday -> the late words, in the same colour as the other lines.
5. Another member, and a visitor, on that book's page -> no line, and the server's answer holds no day.
6. The librarian at 1280, «Late books» -> as today.
7. Each of 1 to 4 in French.
**9. The impact.** Permissions: one new read, for the signed-in member's own loan only. Data: no database change. Web and phone: both, one card. Outside services: none. Cost: one more read on the book's page. A member notices one new line, and nothing moves.

## From the Brain
- The day is saved when a book is lent, 21 days on · read from the code: src/api/loans.ts, lend(); the same as brain/rules.md, rule 3
- «My loans» shows the title and the day it was lent, at 1280 and 390, in both languages · seen on the test site, as a member, at a1b2c3d
- The book's page is open to visitors · read from the code: src/app/books/[id]/page.tsx asks for no sign-in; brain/map.json, books/[id], roles: public
- A book is late from the day after its due day, by the library's own clock · read from the code: src/rules/loans.ts, isLate()
- Nobody but a librarian sees another member's loans · written by the owner: brain/rules.md, rule 2
- No e-mail to members until the privacy page names it · written by the owner: brain/decisions/0004-no-mail-yet.md
- The product says «return» to members · written by the owner: brain/voice.md
- On the same screen: #31 «Members renew a loan», accepted, being built. Earlier: #18 «Librarians see late books», on test: not this order

## Questions and answers
Asked in Claude Code, 2 rounds, against the Brain at a1b2c3d.
Q1 · #31 is adding «Renew» to «My loans» now. Wait for it, or go on beside it?   1) wait until it lands  2) go on beside it
-> recommended: 1 · answer: wait until #31 has landed
-> checked: brain/orders/31/sketch.json · it changes the same card
Q2 · Does the line show a date or a countdown?   1) «Due back 5 December»  2) «Due in 3 days»
-> recommended: 1 · answer: a date, «Due back 5 December»
-> checked: «Late books» on the test site · the librarian's list shows a date too
Q3 · What does the line of a late book say?   1) «Late, was due back 5 December», in red  2) the same line as the others
-> recommended: 1 · answer: neither. It asks the member to please bring the book back, with no red, because it must not scare them
-> checked: brain/design.md · red is for what failed
Q4 · The book's page is open to everyone. Who sees the day there?   1) only the member who has that book  2) everyone: «Out until 5 December»
-> recommended: 1 · answer: only the member who has that book
-> clash: brain/rules.md, rule 2 says nobody but a librarian sees another member's loans; «on the book's page too» could have shown it · rule 2 stands · nothing to write
Q5 · Do the late words say «return» or «bring back»?   1) «Please return it. It was due back on 5 December.»  2) «Please bring it back. It was due back on 5 December.»
-> recommended: 1 · answer: «Please bring it back. It was due back on 5 December.», because that is how the library speaks at its desk. In French «Merci de le rapporter. Il était à rendre le 5 décembre.», as shown with the question
-> clash: brain/voice.md says «return»; the person says «bring back» · the person's word stands when a member is asked to do it · the build writes it into brain/voice.md and as a new file in brain/decisions/
Decided by the chat: the year is shown only when it is not this year (the other dates do the same); with two copies of one book held, the earlier day is shown.
Facts: in «From the Brain». Assumptions: members who call can sign in; false if the desk hears «I have no account». Open: none

## Argued
P1 · Show the day now, and make the e-mail its own order   1) both together  2) the day now, the e-mail later (the chat's choice) · the chat convinced the person · the day on the screen answers what the calls ask, and the e-mail waits for decision 0004 and a paid service
P2 · Show it only on «My loans»   1) on the book's page too  2) only on «My loans» (the chat's choice) · the person convinced the chat · the code inside each cover opens the book's page, which no file said
Convinced: the person, on P1; the chat, on P2 · the day on both screens, the e-mail as #42

## The owner's alone
Nothing.
```

**What made it good:** nothing was asked that a file could answer. The point that cut the order in half came first. The person's one fact changed the result, and opened the question that mattered most. Each clash was said aloud, and the one that went against the Brain is written so that the next session does not raise it again.
