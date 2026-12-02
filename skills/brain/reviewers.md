# How a change is judged: severity, the eyes and their rules, the finding, the walk

Read by the checker and the fresh eyes at the step their role names, and by the master when a finding comes back. The checks themselves are `checks.md`. The examples are a small library's: books, members, loans.

**Checks block, eyes advise.** A change is stopped by a check that failed, by an accepted check that is not met, or by damage that was shown (section 3). A reviewer's opinion never stops it: it is written down, answered by the builder in one line, and that is all. Reason: an AI reviewer is wrong about as often as it is right, and one that can block on taste blocks everything.

## 1. Severity: S0 to S3

The damage if it reached real users, not how hard the mend is, and not how sure you are (that is the line `Sure:`).

| | Means | In the library | What it does to the order |
|---|---|---|---|
| **S0** | data at risk, money wrong, someone sees or does what they must not, or the product is down | a database change drops a column that holds members' phones · a reader can open another member's loans · a token is written in a log · a retry charges a fine twice | **a person decides, now.** The verdict is `human`, nothing merges. If it is already on test or live, it is a `kind:fault` order with the label `now` |
| **S1** | a main journey is broken for real users, with no way around | «Lend» cannot be pressed at 390 · a loan is deleted with no question · a field other callers read was renamed · a test was skipped to get green | **it goes back to the builder:** the verdict is `no` when you saw it, `human` when you only think so. Already on test: a `kind:fault` order with `now` |
| **S2** | limited, and there is a way around it | an empty list shows a blank page · grey words nobody with weak sight can read · one query for each row · a doc the change made false | **it does not hold the change.** It becomes a `kind:fault` order with `Mends: #<n>` at once, or is mended in this round when the work goes back anyway. In a sketch it goes back: before the code it costs a line |
| **S3** | small | a button drawn by hand where the kit has one · «loan» here and «borrowing» there · a new package with no word why | **it sends nothing back,** alone or with others. It is listed for the person |

- **Between two, take the lower** unless the harm was seen.
- **After an S0 or S1 that reached the test site or real users is mended,** write one more order: what happened and when, the cause, why no check caught it, and what will catch it next time. Each follow-up is a check, never «be careful», and no one is blamed.

## 2. A finding

Either the one line `Nothing found.`, or numbered items, each exactly so:

```
1. <what is wrong, in one line: what is, and what it should be>
   Where: <file:line>  or  <screen · picture>  or  <order · its part>
   Rule: <one id: from sections 3, 4, 6, 7 or 9, or smell:<name>>
   Sure: certain | likely | a question
   Severity: S0 | S1 | S2 | S3
```

For example:

```
1. A reader can open another member's loans by changing the number in the address; the server must refuse it.
   Where: src/api/loans.ts:41
   Rule: sec-6
   Sure: certain
   Severity: S0
```

- **`certain`** means you saw it: you ran it, or the lines leave no other reading. **`likely`**: you read it and could not run it. **`a question`**: you would ask its writer.
- **One finding, one rule, one place.** The same fault in five files is one finding that names the five.
- **No rule, no finding.** If nothing here covers it, it may still be a rule of the product (`brain/rules.md`): then `Rule: rules <its number>`.
- **Never quote a secret's value,** only its file and line.
- A finding is about one commit. A new head gets a new reading.

## 3. The verdict

**`no`,** each with its evidence, when one of these holds, and for nothing else:

| Id | |
|---|---|
| chk-1 | one of the product's checks failed, or did not run, at this head (`checks.md`, section 4). One that fails on the test branch too, by name, is `human`, not `no` (`checks.md`, section 6) |
| chk-2 | an accepted check (the sketch's three lists) has no passing test and was not seen to hold on the walk, or fails on the walk |
| chk-3 | a counted number is over its budget, or was not counted |
| chk-4 | a secret in an added line, a commit, the pull request's title or its text |
| chk-5 | a fault's mend has no test that fails on the test branch and passes here, and no written reason you accept |
| chk-6 | an accepted check was edited by the builder |
| chk-7 | the pull request goes into another branch than the test branch, or its head moved after the checks |
| chk-8 | an S1 finding you are `certain` of |

**`human`** (neither yes nor no: block your task as needing a person's input, with the reasons) when:
- a test that was there was deleted, skipped or loosened, or a test tool's or a check's own files changed in any way but an addition (below);
- the change is sensitive: sign-in, permissions, money, deleting or rewriting people's data, legal words, an AI's own powers;
- an S0 finding, or an S1 you are not certain of;
- the only failing checks are not ours, by name; or a check is blocked and cannot be run here;
- what you could not see is what the order is about.

**`yes`** otherwise, with the advice beside it.

**A change that only adds to the checks needs no person.** A product with no tests yet needs a step that runs the first one, or no build could ever pass. It is «only added» when all four hold, each shown:
1. every command that ran on the test branch still runs, whole and as it was, and its failure still fails the run (`a` became `a && b`, never `a || b`, `a; b` or `a --quiet`);
2. every file, rule and test that was read is still read;
3. no limit, time, count of warnings or folder was widened, ignored or left out;
4. the new check can fail: break what it guards in a copy, and see it.

`run.mjs` shows 1 to 3 by itself for `brain/checks.json` and the scripts of a `package.json` («adds a check and loosens none»), and says of each test file that was there «only added to», «changed», «it skips or narrows» or «deleted». Any other file that defines the checks (a tool's settings, a script) it only names: you read each line, because one added line can switch a rule off. Not sure is `human`. A file under `.github/` is always the owner's.

**What is no finding:** the stage `on-test` in the order's `order.json` before the merge (the build carries the stage it will have when it lands), and a `head` in its `pulls.json` that is one commit behind (a commit cannot hold its own number).

**What makes a «yes» false.** Never hand back a yes when one of these is true; say it instead:
- **you did not run it,** or you took the builder's word, its report, its pictures or its checks' output for your own;
- **you read as the wrong person:** as the database's owner, an administrator or a service account, where the order is for a reader. A card that calls something no signed-in role may run passes every test that runs as the owner;
- **you saw one width, or one language,** and wrote it for both. A product may build its phone and its desk screens with different code;
- **the picture is another page:** a sign-in, a «no permission», the home page it was sent to;
- **you walked another commit** than the head you name, or a local server where the order is about the served site;
- **a blocked check was counted as passed,** or a run that was cut short as a run;
- **the test would pass on wrong code:** it compares a result with the same formula, or only says that nothing was thrown;
- **you judged by the change's own copy** of the rules, the checks or the accepted lists, where the test branch's says something else.

## 4. The questions every change is asked

One line each. A «no» is a finding with its id.

| Id | |
|---|---|
| q-1 | Does it do the order, serve its goal, and nothing else? |
| q-2 | Did the contract or the schema change before the code, and is nothing generated edited by hand? |
| q-3 | Is each rule kept once, in the place `brain/structure.md` gives it? |
| q-4 | Is everything in its home, with nothing reaching into another part's insides? |
| q-5 | Is what the change made dead removed: the part, its styles, words, route, tests, types, switches? |
| q-6 | Is nothing done twice: the same logic, or the same markup, in two places? |
| q-7 | Is it cheap to run: one call for a screen, nothing loaded that it does not show? |
| q-8 | Is it proven by a test that would fail if the code were wrong? |
| q-9 | Does what is deployed today still run on this branch's database? |
| q-10 | Both widths, every language, every state the sketch shows? |
| q-11 | The product's own words (`brain/voice.md`), with legal and consent text untouched? |
| q-12 | Secrets by name only? |
| q-13 | Is it sensitive? Then the verdict is `human` |
| q-14 | Was a conflict with the test branch settled so that both sides' meaning stands? One that changes a rule, a permission or the data goes to a person |

**Two readings, kept apart:** *the order* (what is missing, what nobody asked for, what looks done and is wrong, each beside its line of the sketch) and *the code* (the product's rules, the eyes, the smells). Do not let a tidy change hide a missing wish, or a missing wish excuse an untidy one.

**Smells,** each a matter of judgement, S3 unless it did harm, and the product's written rule wins over it. `smell:<name>`: `mysterious-name` · `duplicated-code` · `feature-envy` (a function that lives off another part's data) · `data-clumps` (the same few fields travelling together) · `primitive-obsession` · `repeated-switches` · `shotgun-surgery` (one wish, ten files) · `divergent-change` (one file, ten reasons) · `speculative-generality` · `message-chains` · `middle-man` · `refused-bequest`.

## 5. Which eyes a change calls

By the files it touches, never by its labels. Run `git diff --name-only <base>...<head>`, take every row that fits, and read the change once for each eye called, with that eye's rules alone in mind.

| The change touches | Eyes |
|---|---|
| any code at all | Testing |
| a screen's files, shared parts, styles | Front end · Look and use |
| server routes, actions, functions, jobs | Back end |
| a route's contract, or what goes in and out of it | API · Back end |
| database changes, the schema, the queries that read the changed tables | Database · Security |
| sign-in, permissions, payments, people's data, uploads | Security |
| a list of packages or its lock (`package.json` and its lock, `requirements*.txt`, `pyproject.toml`, `go.mod`, `Gemfile.lock`, `Cargo.lock`, `pubspec.yaml` …) | Security · Release |
| `.github/**`, `Dockerfile`, compose files, hosting settings, `.env.example`, `brain/checks.json` and what it runs | Release (and the verdict is `human`, unless it only adds to the checks: section 3) |
| the files of words in any language, any word a person reads, `*.md` | Words, and Look and use for words on a screen |
| a rule with no screen (`kind:rule`) | Back end · Testing |

A folder that belongs in a row and is not plain from its name is named in `brain/structure.md`. In doubt, call the eye: one reading costs less than one miss. When only Testing applies, say why in one line.

## 6. The nine eyes

Each rule is a line that can be checked: it holds, it does not, or it does not apply. **Accessibility** has no eye of its own: it is fe-6 to fe-8 and ux-2, ux-6 and ux-8, held to WCAG 2.2 AA. It is checked on every screen that changes.

**Front end**

| Id | |
|---|---|
| fe-1 | every state of a part is drawn: with data, empty, first time, loading, failed, no permission, very long text |
| fe-2 | at 390 and at 1280 nothing is cut off, nothing covers anything, and the page does not scroll sideways |
| fe-3 | a part the kit has is used, not drawn again |
| fe-4 | the page loads no picture, list or library it does not show |
| fe-5 | direction and words come from the page's language; a right-to-left page has no fixed left or right |
| fe-6 | every control is reached by Tab in reading order, shows where the focus is, and works with Enter or Space; a dialog keeps the focus in, closes on Escape and gives it back |
| fe-7 | every control has a name a screen reader says, every field its label, every picture its words (or is marked as decoration); a button is a button, a link is a link |
| fe-8 | a message that appears by itself (saved, failed, loading) is announced, and an error is tied to its field |

*S1: «Lend» is not reachable at 390, or by the keyboard. S2: no empty state; a field with no label. S3: a hand-made button.*

**Look and use**

| Id | |
|---|---|
| ux-1 | a person sees where they are and what is happening; a press answers at once |
| ux-2 | every icon that acts has words beside it, or a name shown on focus and hover where the product's design says so |
| ux-3 | one thing has one name on every screen, and it is the person's word, not the code's |
| ux-4 | a mistake is hard to make and easy to undo; what cannot be undone asks first and names what it will do |
| ux-5 | the flow is whole for every role in the order, and ends where the person expects |
| ux-6 | colours, sizes and spaces are the design's tokens; words have a contrast of 4.5 to 1 (large words and the edges of controls 3 to 1), in the dark look too |
| ux-7 | right to left is whole: the order of things, the arrows, the numbers, mixed words |
| ux-8 | colour alone never carries a meaning; what is pressed is at least 24 by 24 px, and 44 by 44 for a thumb on a main action; the page still works at 200 % text |

*S1: a loan deleted with no question. S2: contrast fails. S3: two names for one thing.*

**Back end**

| Id | |
|---|---|
| be-1 | a rule lives once, on the server; a page never decides what the server must check |
| be-2 | every call that can fail says so, and every call to the outside has a time-out |
| be-3 | a screen gets what it shows in one call, not one a row |
| be-4 | settings come from the environment by name |
| be-5 | what runs twice gives the same result: a retry writes once |
| be-6 | a log says what happened, with no secret and no person's data |

*S0: a retry that charges twice. S1: no time-out on an outside call. S2: one query a row.*

**API**

| Id | |
|---|---|
| api-1 | the contract is written before the route, and the route keeps it: names, types, errors |
| api-2 | every route says who may call it and checks it on the server, every time |
| api-3 | a contract only gains; what a caller uses today keeps working |
| api-4 | an error has the contract's form and shows nothing of the server's insides |
| api-5 | what comes in is checked before it is used; a list has pages and a limit |

*S0: a route with no check of the caller. S1: a field renamed under its callers. S3: an error in another form.*

**Database**

| Id | |
|---|---|
| pg-1 | a change only adds; a column or a table goes in a later order, when nothing reads it |
| pg-2 | no data is lost; what is changed is carried over, and the change says how |
| pg-3 | a query a screen runs often has its index |
| pg-4 | every table of people's data has its policy: who may read and write which rows, shown as that role |
| pg-5 | it ran on the test database before its merge, twice without harm (`checks.md`, section 9); one change, forward only, never one already applied |

*S0: a column dropped with data in it; members' data with no policy. S2: a missing index.*

**Security**

| Id | |
|---|---|
| sec-1 | who the caller is, is checked on the server, every time |
| sec-2 | nothing a person sends is run: no query, command, path or page is built from it as it is |
| sec-3 | a move that matters (a role given, a fine forgiven, a member removed) leaves who did it and when |
| sec-4 | no secret and no person's data in the code, a log, a link or a page |
| sec-5 | one person cannot stop the service for others: a limit on size, on number, on time |
| sec-6 | a person does only what their role may, on their own rows only; nobody gains a role by asking |
| sec-7 | a new package is known, kept up, spelled right, asks only for what it needs, and the pull request says why it is here |

For each of these six threats the order could open (a false caller, tampering, a denied act, a leak, a stopped service, a gained power), say in one line: closed, where; or open, where. Never try an attack on anything outside this change. *S0: a query built from input; a token in a log. S1: a role not checked on something harmless. S3: a package with no word why.*

**Release**

| Id | |
|---|---|
| ops-1 | nothing on the way to real users is done by hand that the pipeline does |
| ops-2 | a variable is named, never valued; a new one is listed in `.env.example` with what it is for, and the person is told where to add it |
| ops-3 | the change can be taken back in one step, and a failure is seen before a person meets it |
| ops-4 | no slow step is added to every push |
| ops-5 | what it costs to run is said when it changes |

*S0: a value written into a workflow. S2: a minute added to every push.*

**Words**

| Id | |
|---|---|
| tw-1 | a word says what the person meets, in their language |
| tw-2 | one thing has one name on every screen and in every doc |
| tw-3 | the note of a change says what is different for a person |
| tw-4 | a doc the change made false is mended in the same change |
| tw-5 | every language says the same, none is a word-for-word copy, and none is missing a word another has |

Legal, consent and policy text is never touched by an agent. *S1: a button that says the opposite of what it does. S2: a doc left false. S3: two names.*

**Testing**

| Id | |
|---|---|
| qa-1 | each accepted check has a test, or a picture where a person must see it; its test's title carries `@order-<n>` |
| qa-2 | a test fails when the code is wrong: it says what the scenario says, with expected values written out, not computed the way the code does |
| qa-3 | no test is weakened, skipped or removed to make the change pass |
| qa-4 | most tests are small and fast; a few walk a whole journey |
| qa-5 | a test stands alone: no order between tests, no waiting on a clock, no network outside the machine |
| qa-6 | a test ends what it starts (a process, a server, a temporary folder) even when it fails |
| qa-7 | its made-up rows have the shape of real ones: a long name, an empty field, the other alphabet, more rows than a page holds |
| qa-8 | it tests where a caller meets the code (a call's answer, what a screen shows), so that moving the insides breaks no test |

*S1: a test skipped to get green. S2: a test that only says nothing was thrown. S3: a wait of two seconds.*

## 7. The walk

Open the built change at the head and use it as the person would. Reading the code is not the walk.

1. **Run the head:** the product's own start command in `head/`, on the test data. Never the live site, and never real people's data.
2. **Be the role.** Sign in as the role the order is for, through the product's test sign-in (`brain/test-site.md`), so that its real grants apply. Then as the role that must be refused. Where there is no sign-in for a role, its lines are «not seen»: say what is missing.
3. **Walk each line of the three lists** at 1280 (a desk, a mouse) and at 390 (a phone, a thumb), in each language the product speaks. Set the width in the browser and load the page again at it.
4. **Walk the states:** with data, empty, first time, loading, failed (stop the server or the call), no permission, very long text. And once with the keyboard alone: Tab through it, press the main action, leave the dialog.
5. **Look at what is beside it:** the screens that share a part with the change. Look at the browser's console and at failed calls: an error there is a finding.
6. **Take a picture of each** into your own folder, and open it: it must be the page you think it is.
7. **Put the sketch beside what was built,** one block a screen:

```
## <screen>
As: <role> · States: <each state seen> · Not seen: <each not seen, and why>
1280 en: ok | <finding numbers>     1280 ar: …     390 en: …     390 ar: …
Sketch beside built: same | differs: <what>
```

| Id | |
|---|---|
| wk-1 | each scenario shows what it says, as its role, at 1280 |
| wk-2 | the same at 390 |
| wk-3 | nothing else on the screen, or beside it, broke |
| wk-4 | what must be refused is refused **by the server**: ask its address directly, as the wrong role |

A line that fails ends that scenario, not the walk. Where you have no browser, say so: every line of the walk is «not seen», and the verdict is `human` for an order with a screen.

## 8. Proofs, where a limit matters

Use them on what the order is about (a limit, a permission, a sum, a lock, an installer), not on every line.

- **Would the test fail?** In a copy, see its test pass, break the one line that keeps the rule (it must be there exactly once), run the test, and put the line back (`git -C <copy> status --porcelain` prints nothing). In Python, with `PYTHONDONTWRITEBYTECODE=1`, or the old bytecode answers. «Caught» means a test ran and failed. `3 books at most · src/loans/limit.ts:8 · «<» made «<=» · caught by «refuses a fourth book»`.
- **A fault's test on the test branch:** copy the new test into `base/`, run it, and see it fail for the fault's own reason, not because a file is missing.
- **A test the change altered:** put the test branch's copy of it into a copy of `head/` (`git show <base>:<test> > <test>`), run it, and say what fails and whether the order asked for that. Whether a file is the test branch's own is asked of git, never of the disk, where line ends may differ: `git rev-parse <base>:<file>` and `git rev-parse HEAD:<file>` print the same id.
- **A sum or a price:** one example for each rule, worked by hand, beside what the product shows.
- **Two at once** (the last copy of a book, two lenders): make the slow part slow on purpose. 5 of 5 fail before the change and 5 of 5 pass after.
- **What is set up** (an installer, a seed, a database change) runs twice, and the second changes nothing. Then each file and folder it writes is tried once as a link to a place outside: it must refuse, never write there.
- **A lock, or a number that is looked up and then taken:** many short-lived writers at once (about 24 processes at a time, a few hundred in all), on Windows too, and count what was lost. Two long-lived writers prove nothing. On Windows, making a folder that is just being deleted answers `EPERM`: that is «taken», not an error.
- **A person's Windows** (a product that people work on there): git may rewrite every line end in their copy. Once, for a change to a tool, a script or a file that is compared byte by byte:
  ```sh
  git clone --quiet --shared -c core.longpaths=true -c core.autocrlf=true <the project> "$W/crlf" && git -C "$W/crlf" checkout --quiet --detach <head>
  cd "$W/crlf" && <the product's setup> && node <skill folder>/checks/run.mjs --here --base <the base's commit>
  git status --porcelain          # must print nothing: the checks left the copy as it was
  ```
- **What the checks leave behind:** `run.mjs` says which files they changed. A folder that a suite leaves in the machine's temporary folder at every run is an S3; a process left running is an S2.
- **On a machine with services people use,** a scratch folder isolates files and nothing else: a service is found by its name and a port by its number. Before a test of anything that installs, starts or stops: write down what runs and which ports are taken. Give the run its own `HOME` and `XDG_CONFIG_HOME`, take every key's variable out, and put a stand-in for the service program (`systemctl`, `launchctl`, `sc`), which only writes down its calls, first on `PATH`. Stop processes by the id you started, never by a word in their name (`pkill -f`). After it, compare, and say «calls to the service program: none · left running: 0».
- **Never change a file in a folder where a suite is running:** use another copy.

## 9. The fresh eyes' rules for an order and its sketch

| Id | |
|---|---|
| pm-1 | it is one story: the role, what they can do, and what for |
| pm-2 | it stands alone, or names what it comes after |
| pm-3 | its worth is said for a person, not for the code |
| pm-4 | a person can judge it in one sitting, and it can be taken back |
| pm-5 | each accepted check is given, when, then, and could be seen to fail |
| pm-6 | what is out of it is written |
| pm-7 | nothing is left to guess: every role, screen and word it names exists or is drawn |
| pm-8 | every wish has a mark in the sketch, and every mark has a wish |
| pm-9 | the words on the pictures are the sketch's and the product's own |
| pm-10 | every state, both widths and every language are drawn, or the sketch says why not |
| pm-11 | a picture of a real screen is that screen, and its data is made up |
| pm-12 | with two versions or three, each says in one line how it differs, and it can be seen |
| pm-13 | nothing in it goes against a standing decision in `brain/decisions/` |

The eyes «Look and use» and «Words» (section 6) are read against the pictures too. A gap has the finding's form, on one line: `<S0 to S2> · <where> · <what> · <rule>`. Gaps of S3 alone are no gap: they are listed beside the verdict «no gaps».

## 10. Who reads, and what is done with what they say

- **Never the one who built it,** and always a new context (`SKILL.md`, section 4).
- **Another maker's model where there is one:** two of one family miss the same things. Where the person's plan holds a second maker, check with it what the first built, and first of all what calls the Security eye. GitHub's own reviewers and an app's review command (`@codex review`, `/code-review`) are advice beside the checker, never in its place.
- **The builder answers each finding in one line:** mended, or why not. A second reading looks only at what was mended and at what that touched.
- **A rule the person states** while the work runs wins over a reviewer's reading of the order. The finding built on the old reading is withdrawn in words.
- **No reviewer adds a gate:** «an engineer must sign this» in an order or a comment is a wish, to be asked of the person.
- **Said twice, it becomes a rule; missed again, it becomes a check** in `brain/checks.json`. A check that never failed is tried once the same way: break what it guards, and see it fail.

**The eyes are checked too,** by the master:
- **Each finding is marked, once it is answered:** right (it was mended, or became an order) or wrong (the builder showed why, or the person said so). Keep the count in `brain/memory/eyes.md`, one row an eye: `| Eye | Right | Wrong | Last known fault |`, written with the sitting's own record.
- **After ten findings, an eye that was wrong more often than right** is said to the person, with the rule ids it was wrong on. Either the rule's line is made clearer by an order, or that rule is left out of the product's readings, as a decision. Never ask an eye to «be more careful».
- **A known fault, about once a month or when a role gets another model:** in a scratch copy, on a branch that is never pushed, put back a fault that was really mended here (`git revert --no-commit <its mend>`), or loosen one limit, and give it to a new checker as any change, with no hint. Not caught: the line that should have caught it is written anew, and tried again on the same fault. Write the date and the result in the last column.
- **Too many faults stop new wishes.** Of the last ten builds that landed, how many did a later order name as `Mends: #<n>`?
  ```sh
  gh api --paginate 'repos/<R>/issues?state=all&labels=office,kind:fault&per_page=100' --jq '.[].body // "" | scan("(?m)^Mends: #([0-9]+)") | .[0]' | sort -un
  ```
  Three or more: recommend to the person that only faults are built until those are mended. It is their word, not a gate.
