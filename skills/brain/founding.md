# Founding a new app: from an idea to its first release

Read by the master (SKILL.md) when the project is **a new app with no code yet**, when an order of kind `found` is worked, and when a big new part is planned in an app that exists (section 5). An app that is already built is not founded by stages: its Brain is read from its code (`setup-brain.md`, 4.4).

`<R>`, `<test>` and `<live>` are as in `setup-brain.md`.

## 1. The road: one order, one branch, one draft pull request

1. **Stage 0 comes with the Brain itself.** Lay down the branches and labels (`github.md`, 3.1 to 3.3), `brain/` with `AGENTS.md`, `office.json`, `goals.md`, `memory/state.md` and `found/0-idea.md`, the root files and the bundle, on `b/the-brain`. Merge it on the person's yes, as `setup-brain.md`, 5.7 says. The `/brain` **route** waits for stage 3, when a framework is chosen to serve it.
2. **Open the founding order:** labels `office`, `not-ready`, `kind:found`; its text is the idea in the person's own words, and the line `Serves: <the goal's heading>`.
3. **Stages 1 to 4 are one branch,** `found/<n>-<short>`, cut from `<test>`, and one **draft** pull request that stays open from stage 1 on. The **founder** writes each stage (`roles.md`); you push, and hold every GitHub write.
4. **Questions come in rounds:** everything that can be asked now in one message, numbered, each with your recommended answer. On the order it is `<!-- office:questions round=K -->` and the label `needs-human`; the answer is one comment that starts «Answers to round K:», and the label goes back to `not-ready` (`questions.md`, 11).
5. **At the end of each stage,** ask with the same marker, in the next round: «Stage 2 is done: <the record, as a link by its commit>. 1) go on (recommended) 2) change: …». Stages 2 and 4 wait for the person's accept, and so does the structure of stage 3. A change goes back to the same founder, and is written into the record, not beside it.
6. **After stage 4** write `<!-- office:build round=1 -->` with the pull request and a numbered list of what only the person can give (accounts, addresses, the names of keys), and the label `needs-human`. **No background office merges a founding.** On the person's yes: the project's checks if it has any, the secret scan, no link, then mark it ready and merge (`github.md`, 3.5 G). Close the order.
7. **Stages 5 and 6 are normal orders** (SKILL.md, 5) in the milestone `MVP 1`. Their records are written by a record's pull request when they are true.

**Taking up a founding someone left:** the newest file in `brain/found/` on the founding's branch is the last stage written; the newest marker says whether it was accepted.

## 2. The stages

**No product code before stage 5.** One thing is needed earlier, and is not product code: at stage 3 the chosen framework's own starter, with one empty page, so that `/brain` has something to serve it.

A stage opens only when the one before holds. Each record is a file in `brain/found/`:

| Stage | Record and its headings | It fails when | Also writes | Who says yes |
|---|---|---|---|---|
| 0 Idea | `0-idea.md`: **Who.** · **The pain.** · **Why now.** · **Success.** (a number, by a date) · **Time zone.** | Success holds no number (the digits of any script count) | `goals.md`: the first goal, whose «Met when:» is that number and date (`folder.md`, 2) | the person says the idea |
| 1 Research | `1-research.md`: `## Market` · `## Competitors` (each with a real size as a number) · `## Users` · `## Risks` · `## Riskiest assumptions` (each with its smallest test, and what the test showed) · `## Verdict` | a claim without a link (unless it begins «we see»); a verdict other than exactly `build`, `try first` or `do not` | — | the person reads it |
| 2 What it is | `2-what-it-is.md`: `## Constraints` first (**Money. Time. People. Law. Connects to.**), then `## Roles` (`- 1 · <name>`), `## Flows` (`- 1.1 · <flow>`), `## Journeys` (`### 1.1 · <name> — role 1`, each with **Done means.** as numbered lines «the person at 1280: does … → sees …»), `## Out` | a flow with no journey; a journey not naming its role | `roles.ts`, `journeys.md`, `goals.md`, `voice.md` | the person accepts |
| 3 How it is built | `3-how-it-is-built.md`: `## Parts` (each with its border and «job: owner») · `## Stack` · `## Data` · `## Environments` · `## Keys` (names only, `^[A-Z][A-Z0-9_]{1,80}$`) · `## Costs` (a table `\| Service \| Plan \| 100 \| 1,000 \| 10,000 \| 100,000 \| 1,000,000 \| 10,000,000 \|`, users, every cell a number) · `## Threats` (section 3, rule 5) · `## Decisions` (`<decision> — over: <alternative> — because: <why>`) · `## Run` (**Watched. When it breaks.**) | any section empty; a key showing a value; a cost cell that is not a number | `structure.md`; one file in `decisions/` for each decision line; the keys' names in `test-site.md`; **now lay down the `/brain` route** (pages.md) | the person accepts the structure and reads the cost |
| 4 First screens | `4-first-screens.md`: `## Screens` (`- <id> · <name> — 1280: … — 390: …`) · `## Journeys` (`### 1.1 · <name>` then `- <a> → <b>`), and one sketch page per screen (section 4) | a screen in no journey, or with no sketch page | `design.md`; `brain/orders/<n>/` with `sketch.md` and `sketch.json` | the person accepts after the pictures |
| 5 First build: MVP 1 | `5-first-build.md`: **Repository. Branches. Checks. Test site.**, then one journey end to end through the real back end, with its tests and one green real run | a screen that works on a pretend back end only | `test-site.md`, `checks.json`, `db.md`; the map is now generated from the router | the checks, and one look |
| 6 First release | `6-first-release.md`: `## Ship` (**Recipe. Live.**) · `## Rollback` (rehearsed on test) · `## Signals` (each with a severity) · `## Runbook` (**Look at. Do. Tell.**) | the way back was never tried | — | the owner releases (`release.md`) |

- **Stage 0:** ask the whole open frontier at once. Stop when every part holds an answer and **Success** holds a number.
- **The stack** is one question. Recommend what the team knows.
- **Show each stage on `/brain` from stage 3 on:** goals, roles, journeys, structure and decisions each have their page (`pages.md`, 5.5). Before it, give the person the record itself.
- **Mark what is not there yet.** Until stage 5 nothing exists: a screen with a sketch page is `sketched`, and one only named in `journeys.md` is `unproven`. No founding page shows a guess as something that is there.
- **The founder proposes, the person decides.** Write `Proposed: keep | change | retire · <why>` under every journey of `journeys.md`, never a `Decision:` line.

## 3. The rules of a plan

1. **The riskiest part first, by the cheapest try.** What could make the whole thing worthless (nobody wants it, the outside service cannot do it, it costs too much) is tried before anything is built on it. The try is thrown away: keep it outside the repository, or on a branch that is never merged, and write what it showed under its assumption in `1-research.md`. With the verdict `try first`, stage 2 waits for it.
2. **Small.** What is larger than one journey is split. Detail follows risk: a page about what can go wrong, a line about what cannot.
3. **The structure is accepted before the first build.** Without it each worker invents one, and the first build decides by accident.
4. **The skeleton before the features.** The first order of stage 5 proves the data, the sign-in and each outside connection with running code, on the thinnest screen there is.
5. **For sign-in, permissions, money or data: six threats, each closed or open.** Write one line for each under `## Threats`: a false caller · tampering · a denied act · a leak · a stopped service · a gained power. Each says «closed: <where>» or «open: <why, and until when>». The security eye reads this list (`reviewers.md`). With none of the four, the section says so in one line.
6. **A screen on a pretend back end is never accepted as built.** It looks right and is wrong underneath. Made-up data is for sketches.
7. **MVP 1 is built and released before the rest is sketched.** It is the smallest thing one real user could use. What they do with it changes the rest.
8. **A form is written only where something reads it,** a person or a check. A choice that comes back becomes a file in `brain/decisions/`.

## 4. A sketch page before there is a front end

One page per screen: `brain/orders/<n>/<screenId>.after.html`, `<n>` being the founding order, with its pictures at 390 and 1280 in each language beside it (the names and sizes of `setup-brain.md`, 4.3). Plain HTML and style, drawn with the accepted `design.md`.

**Its first line is exactly this,** with nothing before it:

```html
<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">
```

- The second line is `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`. Without it a phone draws the page at desktop width.
- At most **200,000 characters.**
- No script, no frame, no form, no outside address; images and fonts as `data:` only; made-up data; no sign-in's value.

Reason: these pages are opened by people and by programs with the site's own address. The line makes the browser refuse what a page should not hold, whoever wrote it.

Check them before each push; each line printed is a fault:

```sh
node - brain/orders/<n>/*.html <<'EOF'
const { readFileSync } = require("node:fs");
const FIRST = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">`;
for (const f of process.argv.slice(2)) {
  const t = readFileSync(f, "utf8");
  if (t.split(/\r?\n/)[0] !== FIRST) console.log(`${f}: its first line is not the one line`);
  if (t.length > 200000) console.log(`${f}: ${t.length} characters, at most 200000`);
  for (const [re, what] of [[/<script\b/i, "a script"], [/<i?frame\b/i, "a frame"], [/<form\b/i, "a form"], [/\son[a-z]+\s*=/i, "an event in an element"], [/(?:src|href|url)\s*[=(]\s*["']?\s*(?:https?:)?\/\//i, "an outside address"]])
    if (re.test(t)) console.log(`${f}: holds ${what}`);
}
EOF
```

**The map before any code:** the generator reads a router, and there is none, so `brain/map.json` holds no screen yet. The founding's screens stand on `/brain/map` from `sketch.json`: list every screen there with its title in each language, `"replaces": null`, its role and module, and every journey line `a → b` of the record as an arrow. (Only here do arrows have no end on a real screen.) From stage 5 the map comes from the router, and the first build turns these pages into the product's components.

## 5. After the first release, and a big part of an app that exists

Split the rest into **MVP 2, MVP 3 … final.** Each is a GitHub milestone named in its goal's `Milestones:` line, a few orders, and **one journey** that works from the screen through the real back end to the data and can be released on its own. Then the normal flow of SKILL.md, 5.

A big new part in an app that is already built is split the same way: begin at stage 2 for that part alone, with the rules of section 3. A change on a screen that is there needs none of this; it is an order.
