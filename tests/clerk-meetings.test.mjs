// The clerk's notes on «Meetings»: the day, the week and the release, from facts only, against the stand-in gh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { issue, makeWorld, NOW, officeSays, REPO } from "./clerk/helpers.mjs";

const LIFE = "owner/life";
const url = (n) => `https://github.com/${REPO}/issues/${n}`;
const sketchOf = (n) => `https://github.com/${REPO}/tree/test/brain/orders/${n}`;
const meetingsOf = (w) => w.world().repos[REPO].issues.find((i) => i.body.startsWith("<!-- office:meetings -->"));
const on = (label, at) => ({ type: "labeled", label, actor: "owner", at });
const off = (label, at) => ({ type: "unlabeled", label, actor: "owner", at });

// The world of these tests, taken away when the test ends.
function inWorld(name, extra, fn) {
  test(name, () => {
    const w = makeWorld({
      ...extra,
      issues: [
        issue(20, { title: "Show the due date", labels: ["office", "ready"], events: [on("ready", "2026-11-28T06:00:00Z")] }),
        issue(21, { labels: ["office", "needs-human"], events: [on("needs-human", "2026-11-25T10:00:00Z")], comments: [officeSays("questions round=1", "@mate\n1. Which?")] }),
        issue(22, {
          labels: ["office", "on-test", "kind:change"],
          state: "CLOSED",
          body: "Minutes: 90",
          milestone: { title: "MVP 1" },
          createdAt: "2026-11-20T05:00:00Z",
          closedAt: "2026-11-28T05:00:00Z",
          events: [on("not-ready", "2026-11-20T05:00:00Z"), off("not-ready", "2026-11-22T05:00:00Z"), on("ready", "2026-11-22T05:00:00Z"), off("ready", "2026-11-23T05:00:00Z"), on("not-ready", "2026-11-23T05:00:00Z"), off("not-ready", "2026-11-24T05:00:00Z"), on("accepted", "2026-11-24T05:00:00Z"), off("accepted", "2026-11-28T05:00:00Z"), on("on-test", "2026-11-28T05:00:00Z")],
          comments: [{ ...officeSays("on-test", "The links.", "2026-11-28T05:00:00Z"), url: `${url(22)}#on-test` }],
        }),
        issue(23, { labels: ["office", "not-ready"], body: "Deadline: 2026-11-26" }),
        issue(24, { title: "Renew twice", labels: ["office", "ready"], events: [on("ready", "2026-11-20T06:00:00Z")] }),
        issue(25, { labels: ["office", "on-test", "kind:fault"], state: "CLOSED", body: "Mends: #22", createdAt: "2026-11-22T05:00:00Z", closedAt: "2026-11-24T05:00:00Z", events: [on("accepted", "2026-11-22T05:00:00Z")] }),
        issue(26, { labels: ["office", "proposed"], author: "stranger", events: [on("proposed", "2026-11-27T09:00:00Z")] }),
        issue(27, { labels: ["office", "accepted"], createdAt: "2026-11-12T08:00:00Z", events: [on("accepted", "2026-11-23T09:00:00Z")] }),
        issue(28, { labels: ["office", "kind:mission"], state: "CLOSED", closedAt: "2026-11-28T04:00:00Z" }),
      ],
    });
    try {
      fn(w);
    } finally {
      w.remove();
    }
  });
}

inWorld("daily: what waits for a person first, the oldest first; then what landed; nothing twice in a day", {}, (w) => {
  const r = w.run(["meeting", "daily", REPO]);
  assert.equal(r.code, 0, r.err);
  const m = meetingsOf(w);
  assert.deepEqual([m.title, m.pinned, m.comments.length], ["Meetings", true, 1]);
  assert.deepEqual(m.comments[0].body.split("\n"), [
    "<!-- office:meeting daily 2026-11-28 -->",
    "### Daily note, 2026-11-28",
    "",
    "**Waits for a person: 3, the oldest for 8 days**",
    "",
    `- #24: a person accepts it, or says what is wrong, since 2026-11-20 (8 days) · [sketch](${sketchOf(24)})`,
    "- #21: @mate answers, since 2026-11-25 (3 days)",
    `- #20: a person accepts it, or says what is wrong, since 2026-11-28 (today) · new · [sketch](${sketchOf(20)})`,
    "",
    "Proposed, and nothing is done until the owner says «take #n»: #26",
    "",
    "**Landed on test**",
    "",
    `- #22 (2026-11-28) · [on test](${url(22)}#on-test)`,
    "",
    "**Closed and not on test (dropped, or work that is not code)**",
    "",
    "- #28 (2026-11-28)",
    "",
    "**Overdue and at risk**",
    "",
    "- #23: deadline passed 11-26",
    "",
    "**Being built, and nothing moved: go on, give it away, or drop it**",
    "",
    "- #27: no word and no label for 5 days",
    "",
    "**Where the open orders stand**",
    "",
    "- ready 2 (the longest #24, 8 days) · not-ready 1 (#23, 10 days) · accepted 1 (#27, 5 days) · needs-human 1 (#21, 3 days) · proposed 1 (#26, 1 day)",
    "- sketches that wait for a person: 3 of 7",
    "- sent back in the last 14 days: 1 of the 3 orders judged",
    "",
    "Nothing under: circles, conflicts, outside waits and follow-ups.",
  ]);
  assert.match(w.run(["meeting", "daily", REPO]).out, /the daily note 2026-11-28 is written already/);
  w.forgetPass(); // another machine: it reads the note itself
  assert.match(w.run(["meeting", "daily", REPO]).out, /the daily note 2026-11-28 is written already/);
  assert.equal(meetingsOf(w).comments.length, 1);
  assert.equal(w.run(["meeting", "daily", REPO], { now: "2026-11-29T09:00:00Z" }).code, 0);
  assert.equal(meetingsOf(w).comments.length, 2);
});

inWorld("--dry-run prints the note for a chat, each order with its title and its address, to any login, and writes nothing", { viewer: "reader" }, (w) => {
  const r = w.run(["meeting", "daily", REPO, "--dry-run"]);
  assert.equal(r.code, 0, r.err);
  assert.ok(r.out.includes(`- #24 Renew twice (${url(24)}): a person accepts it, or says what is wrong, since 2026-11-20 (8 days)`), r.out);
  assert.doesNotMatch(r.out, /<!--/);
  // a cloud session: no GraphQL, and gh does not say whose login it holds
  w.edit((repo, world) => Object.assign(world, { graphqlRefused: true, userRefused: true }));
  const cloud = w.run(["meeting", "weekly", REPO, "--dry-run"]);
  assert.equal(cloud.code, 0, cloud.err);
  assert.match(cloud.out, /\*\*The five numbers\*\*/);
  assert.deepEqual(w.writes(), []);
  assert.equal(w.state(), null);
  // writing is the office's own: another login is refused
  w.edit((repo, world) => Object.assign(world, { graphqlRefused: false, userRefused: false }));
  assert.match(w.run(["meeting", "daily", REPO]).err, /read only: the office writes as owner, and gh is signed in as reader/);
});

inWorld("weekly: the five numbers, what landed for each goal, the time in each stage beside the guess, a life's minutes", {
  settings: { repos: [{ repo: REPO }, { repo: LIFE, kind: "life", budgets: { total: { "*": 120 }, home: { "*": 60 } } }] },
  extraRepos: {
    [LIFE]: {
      owner: "owner",
      collaborators: ["owner"],
      issues: [
        issue(1, { labels: ["cat:home"], body: "Minutes: 60", comments: [{ author: "owner", body: "done 20", createdAt: "2026-11-27T10:00:00Z" }] }),
        issue(2, { labels: ["cat:home"], body: "Minutes: 30", state: "CLOSED", closedAt: "2026-11-26T10:00:00Z", updatedAt: "2026-11-26T10:00:00Z", comments: [{ author: "owner", body: "done 25 2026-11-25", createdAt: "2026-11-25T10:00:00Z" }] }),
        issue(3, { labels: [], body: "Minutes: 15", comments: [{ author: "owner", body: "done", createdAt: "2026-11-28T08:00:00Z" }] }),
      ],
    },
  },
}, (w) => {
  w.edit((repo) => {
    repo.texts = {
      "test:brain/goals.md": "# The goals\n\n## Members borrow without a librarian\nPurpose: the desk is closed\nMet when: 100 loans by 2027-03-01\nMilestones: MVP 1, MVP 2\n\n## Fewer calls to the desk\nPurpose: calls\nMet when: 5 a day\nMilestones:\n\n## Late books come back\nMilestones:\n",
      "test:brain/orders/25/sketch.md": "# The fault\n\nServes: fewer calls to the desk\n",
    };
  });
  assert.equal(w.run(["meeting", "daily", REPO], { now: "2026-11-27T09:00:00Z" }).code, 0);
  assert.equal(w.run(["meeting", "daily", REPO]).code, 0);
  const r = w.run(["meeting", "weekly", REPO]);
  assert.equal(r.code, 0, r.err);
  const note = meetingsOf(w).comments[2].body.split("\n");
  assert.deepEqual(note.slice(0, 5), ["<!-- office:meeting weekly 2026-W48 -->", "### Weekly note, 2026-W48 (the 7 days to 2026-11-28)", "", "**Waits for a person: 3, the oldest for 8 days**", ""]);
  const at = note.indexOf("**The five numbers**");
  assert.deepEqual(note.slice(at, note.indexOf("**Closed and not on test (dropped, or work that is not code)**")), [
    "**The five numbers**",
    "",
    "1. Days from order to test, the middle value: 5.0",
    "2. Sent back: 50%; sent back twice: 0%",
    "3. Mend an earlier order: 50%",
    "4. Landed on test: 2",
    "5. Time a person was waited for, per landed order: 12h",
    "",
    "**Landed on test, by goal**",
    "",
    "- «Members borrow without a librarian»: 1 · met when: 100 loans by 2027-03-01",
    `  - #22 (2026-11-28) · [on test](${url(22)}#on-test)`,
    "- «Fewer calls to the desk»: 1 · met when: 5 a day",
    "  - #25 (2026-11-24)",
    "- «Late books come back»: nothing",
    "",
    "**Time in each stage, the middle value**",
    "",
    "- all, 2 orders: not-ready 3d · ready 1d · accepted 3d · guessed 90 min",
    "- change, 1 order: not-ready 3d · ready 1d · accepted 4d · guessed 90 min",
    "- fault, 1 order: accepted 2d",
    "",
    "Daily notes in these 7 days: 2, the last on 2026-11-28.",
    "",
    "**owner/life, a person's own tasks**",
    "",
    "- minutes done this week, per category: home 45 · (no cat) 15",
    "- finished this week: 1 task; guessed 30 min, done 25 min",
    "",
  ]);
  assert.match(w.run(["meeting", "weekly", REPO]).out, /the weekly note 2026-W48 is written already/);
  const lifeOnly = w.run(["meeting", "daily", LIFE]);
  assert.equal(lifeOnly.code, 1);
  assert.match(lifeOnly.out, /owner\/life: a life repository has no «Meetings»; its week is in «This week»/);
  assert.match(lifeOnly.err, /no office repository to write a meeting note on/);
});

inWorld("weekly, with no goals file and no daily note: what landed in one list, and no word of either", {}, (w) => {
  const r = w.run(["meeting", "weekly", REPO]);
  assert.equal(r.code, 0, r.err);
  const note = meetingsOf(w).comments[0].body;
  assert.match(note, /\*\*Landed on test\*\*\n\n- #25 \(2026-11-24\)\n- #22 /);
  assert.doesNotMatch(note, /by goal|Daily notes/);
});

inWorld("due: nothing until a person asked once; then each missing note, once; a closed «Meetings» is their stop", {}, (w) => {
  assert.match(w.run(["meeting", "due", REPO]).out, /no open «Meetings», so nobody asked for notes here: nothing written/);
  assert.deepEqual(w.writes(), []);
  assert.equal(w.run(["meeting", "daily", REPO]).code, 0);
  const heads = () => meetingsOf(w).comments.map((c) => c.body.split("\n")[0]);
  const r = w.run(["meeting", "due", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(heads(), ["<!-- office:meeting daily 2026-11-28 -->", "<!-- office:meeting weekly 2026-W48 -->"]);
  w.clearCalls();
  assert.match(w.run(["meeting", "due", REPO]).out, /every note is written already/);
  assert.equal(w.calls().length, 1, "a second run asks GitHub for the tags only");
  w.edit((repo) => (repo.tags = [{ name: "v2026.11.28-1", sha: "b2", date: "2026-11-28T06:00:00Z" }]));
  w.run(["meeting", "due", REPO]);
  w.run(["meeting", "due", REPO]);
  assert.deepEqual(heads().slice(2), ["<!-- office:meeting release v2026.11.28-1 -->"]);
  // the next day, with the issue closed by a person: nothing, and it stays closed
  w.edit((repo) => (repo.issues.find((i) => i.title === "Meetings").state = "CLOSED"));
  assert.match(w.run(["meeting", "due", REPO], { now: "2026-11-29T09:00:00Z" }).out, /no open «Meetings»/);
  assert.deepEqual([heads().length, meetingsOf(w).state], [3, "CLOSED"]);
});

inWorld("the release note: what landed between two release tags, and what was sent back with the person's words; once", {}, (w) => {
  w.edit((repo) => {
    repo.tags = [
      { name: "v2026.11.28-1", sha: "b2", date: "2026-11-28T06:00:00Z" },
      { name: "nightly", sha: "c3", date: "2026-11-28T07:00:00Z" },
      { name: "v2026.11.20-1", sha: "a1", date: "2026-11-20T00:00:00Z" },
    ];
    repo.issues.find((i) => i.number === 22).comments.push({ author: "mate", body: "wrong: the total should be bold", createdAt: "2026-11-23T04:00:00Z" });
  });
  const r = w.run(["meeting", "release", REPO]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(meetingsOf(w).comments[0].body.split("\n"), [
    "<!-- office:meeting release v2026.11.28-1 -->",
    "### Release note, v2026.11.28-1 (since v2026.11.20-1)",
    "",
    "**What it holds**",
    "",
    "- #25 (2026-11-24)",
    `- #22 (2026-11-28) · [on test](${url(22)}#on-test)`,
    "",
    "**Sent back since the last release**",
    "",
    "- #22 (2026-11-23, @mate): «the total should be bold»",
  ]);
  assert.match(w.run(["meeting", "release", REPO]).out, /the release note v2026\.11\.28-1 is written already/);
  w.edit((repo) => repo.tags.unshift({ name: "v2026.11.28-2", sha: "d4", date: "2026-11-28T08:00:00Z" }));
  w.run(["meeting", "release", REPO]);
  assert.match(meetingsOf(w).comments[1].body, /^<!-- office:meeting release v2026\.11\.28-2 -->\n### Release note, v2026\.11\.28-2 \(since v2026\.11\.28-1\)\n\nNothing under: what it holds · sent back since the last release\.$/);
  w.edit((repo) => (repo.tags = []));
  assert.match(w.run(["meeting", "release", REPO], { now: NOW }).out, /owner\/trial: no release tag \(vYYYY\.MM\.DD-N\) yet/);
});
