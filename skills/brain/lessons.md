# Lessons: rules learned, each with its reason

The master (SKILL.md) names each one again at the step where it bites.

## From laying the Brain down

| Rule | Why |
|---|---|
| **No checks ran here.** A head counts as having no checks only when it has 0 statuses (`gh api repos/<R>/commits/<sha>/status --jq .total_count`) **and** 0 check runs (`gh api repos/<R>/commits/<sha>/check-runs --jq .total_count`). Then write «No checks ran here: <sha>» on the pull request, tell the person, and merge only on a yes given **after** that | GitHub reads a head with no status as `pending`, not as success. A `pending` with 0 statuses but some check runs means checks failed or still run, so nothing is merged |
| **A read is tested as its role.** Test every read through the API with the real grants of the role that uses it, never only as the database's owner | a card called a helper no signed-in role may run. Its tests called only the writes, so the builder, its checker and an audit all passed it, and only the look on the test site found it |
| **Database first.** A database change reaches the test database in the same sitting as its merge: apply, verify, then merge, when the new definitions are safe for the code already running. Prove first that this machine can reach the test database | a merge whose migration had not reached the test database broke three roles' main screens overnight. Applied first, the site never ran code without its change |
| **Answers written in full.** Every answer goes in full in the issue's «Questions and answers» and in `sketch.md`, never cited by number («Q1–Q13») | the list a sketch cited lived only in someone's messages, so the builder could not find what was accepted |
| **Made-up data in pictures.** Every figure in a sketch is an example marked as one. Reused pictures are checked again for real names and figures, and the sketch masks everything else | pictures copied from an accepted sketch carried a real company's name and sales figures into three new sketches, and all had to be retaken |
| **One login.** Agents on one device push from one GitHub account, so GitHub cannot tell author from reviewer, and refuses an author's own approval. The reviewer's word is a status (`office/verdict`) and a marked comment from a session that did not build it, never a GitHub approval. Map each login to a person; a pull request from an unknown login is an outsider's | an approval by the same login is refused, or worse, counted as the author's own review |
| **A route is proven on the served site** | a local server reads files straight from the disk; the hosted build did not ship them |
| **Never a person's words inside a command's quotes**; titles and bodies go through files | quotes and `$` in a person's words were run by the shell |
| **A check «at 390» is a look at the built screen at 390** | the phone layout was built by another function than the desktop table; reading one component missed it |
| **An order whose questions the code answers asks none,** and lists each fact read, with its file | asking what the code already says wastes the person's time and invites a wrong answer |
| **A database change goes one migration at a time, to the test database only** | two at once cannot be undone apart; the live database is out of bounds |

---

## From running the office

- **The master never builds and never checks.** It starts a separate worker for each role and reads what comes back, because a lead who does the work cannot judge it, and the person needs one voice that reports honestly.
- **A worker's hand-back is a claim.** The next step gets it as data to verify, never as truth, because a report says what its writer meant, not what is there.

- **The checker is never the builder.** A fresh context, another session or process, on the strongest model, because a builder reads its own work as it meant it, not as it is.
- **A build that changes or deletes an existing test goes to a person.** A new test is expected; a weakened one passes everything it once guarded.
- **Database first.** A change with a database change reaches the test database in the same sitting as its merge: the database change first when it is safe for the running code, then the merge at once. Prove the way into the test database before merging, because code without its database change breaks the test site for everyone.
- **No agent holds a key.** The roles get no GitHub key and no maker's key in their folders; the person adds every key, by name, because an agent that can reach a key can be talked into using it.
- **The office merges into the test branch only.** The live branch is a person's, always, because a release is a decision, not a check.
- **A person's words never go inside a command's quotes.** They go through a file, because a quote, a backtick or `$(…)` in them would run.
- **«Checked at phone width» is a look at the built screen at 390**, never the reading of one component, because the phone layout is often built apart from the desktop one.
- **No checks at all is said plainly.** A head with 0 statuses and 0 check runs is «No checks ran here: <sha>», and it is merged only on a yes given after that.
- **The cheapest that works first.** Start on the sign-in or plan the person already holds; move a role to a paid model only after it wins the bake-off for that role, because a model is adopted by numbers, never by its reputation.

## More, each learned the hard way

- **Code never goes live, or onto a shared test site, before its database change. Two builders working in parallel never give two database changes the same version.** Reason: a merge whose change had not reached the shared test database broke the main screens of every role on it, and two changes made apart with one version number collide on the second push.
- **The builder never checks its own work,** even «just once, quickly». Reason: it reads the work as it meant it; the faults it cannot see are exactly the ones it made.
- **A reward or a price is traced with numbers by hand before it merges:** one worked example per rule, the figures written into the order. Reason: a formula that reads right can still pay the wrong person or the wrong share, and money once paid is hard to take back.
- **An outside service's price is measured once for real before anyone is charged by it:** one real call, its real bill read back. Reason: a list price, a free tier and a cached rate each differ from what is billed.
- **A full run that was interrupted proves nothing,** and is said so: name what ran, what did not, and run it again whole. Reason: the step that did not run is the one nobody looked at.
- **A product may build its phone and desktop screens with different code,** so a change seen at one width says nothing about the other. Reason: a button added to the desktop table was missing from the phone list, which another function drew.
- **A map that shows half the product is worse than none.** Every screen is a tile with a picture or its reason, every name is words in the page's language, every sketch is there with its stage, and one role owns the capture. Reason: a product's map stood for weeks with pictures in one language only, nine blank screens, ids for names and every landed order still «proposed», because the capture had run once, by hand, and was nobody's step.
- **A picture proves only the page it landed on.** Reason: five pictures of a home page stood for two screens that had sent the capture there, and were counted as theirs.
- **Another team's cards and labels are theirs:** the office touches only issues labelled `office` and makes its labels beside theirs. Reason: a team's own way of working breaks quietly when a tool relabels or closes its cards.

## From a person's hour with the master, on a real product

- **Updating is not obvious.** The spine carries its version and date; the master says which version it reads and how to get the newest, and never claims to have re-read a file it did not open. Reason: the person had to ask twice for the skill to be read again.
- **Every later word is asked for at the start, in one message.** Reason: the master worked for over half an hour and only then stopped to wait for two approvals it could have asked for at once.
- **An order «to the live branch» is not the yes for each merge.** Reason: a broad order read as approval merges what the person meant to look at first.
- **What only the person can do is listed apart, early, with the exact step,** and a paid feature stays behind its switch until it is done. Reason: a refund in a provider's test mode and one real metered call were left until the end and held the release.
- **A tool that refuses is said in one line, with the person's two clicks, and the work goes on;** never another way into an account. Reason: a browser tool would not read a provider's balance page, and anything cleverer would be a way around the person's own sign-in.
- **A failure is «not ours» only when shown on the base, by name.** Reason: five failing tests were proven to fail on the unchanged test branch too, which settled them in a minute instead of an argument.
- **Before a release: one combined build and a dry run of the database changes.** Reason: changes that pass apart can fail together.
- **Every sitting ends by writing the state for whoever comes next.** Reason: a later session finished two half-done changes only because another had written where they stood.
- **«Work now» writes nothing into the product to start;** role notes for a product are optional and go in as a pull request the person reads. Reason: a manual setup wrote role texts and a guide into the product, which the person had not asked for.
