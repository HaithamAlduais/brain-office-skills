// The check of a product's words against its voice: the list is the test branch's, only added lines are read, and only
// the words a person could read. Scratch repositories; nothing reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { main as run } from "../skills/brain/checks/run.mjs";
import { main, voiceOf, wordsIn } from "../skills/brain/checks/voice.mjs";

const VOICE = ["# Voice", "", "- Languages: en, ar", "", "## Never say", "Read in: `messages/`, `app/*.tsx`", "Not read: `messages/legal/`", "| Never | Say | Why |", "|---|---|---|", "| bring back | return | members' word |", "| overdu* | late | |", "| الآن | الحين | |", "| /[٠-٩]/ | 0 to 9 | |", "", "## Other", "| x | y |", ""].join("\n");

function product(t, change, voice = VOICE) {
  const repo = mkdtempSync(join(tmpdir(), "brain-voice-"));
  t.after(() => rmSync(repo, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=office", "-c", "user.email=office@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const put = (files, words) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    }
    git("add", "-A");
    git("commit", "-q", "-m", words);
  };
  git("init", "-q", "-b", "test");
  put({ "brain/voice.md": voice, "messages/en.json": '{\n  "old": "Bring back"\n}\n' }, "base");
  git("update-ref", "refs/remotes/origin/test", "HEAD");
  put(change, "a change");
  return repo;
}
const voice = (repo, ...args) => {
  const said = [];
  return { code: main(args, { cwd: repo, print: (s) => said.push(s) }), said: said.join("\n") };
};

test("voice: the list is read from its own heading, and from nothing else", () => {
  const v = voiceOf(VOICE);
  assert.deepEqual([v.readIn, v.notRead, v.words.map((w) => w.never)], [["messages/", "app/*.tsx"], ["messages/legal/"], ["bring back", "overdu*", "الآن", "/[٠-٩]/"]]);
  assert.equal(voiceOf(VOICE.replaceAll("\n", "\r\n")).words.length, 4);
  assert.equal(voiceOf("# Voice\n\n| Never | Say |\n|---|---|\n| a | b |\n"), null);
  assert.equal(voiceOf(null), null);
});

test("voice: only the words a person could read are judged", () => {
  assert.deepEqual(wordsIn("messages/en.json", '  "bring back": "Return it",'), ["Return it"]);
  assert.deepEqual(wordsIn("messages/ar.json", String.raw`"a": "الآن"`), ["الآن"]);
  assert.deepEqual(wordsIn("app/a.tsx", `import { x } from "Bring back";`), []);
  assert.deepEqual(wordsIn("app/a.tsx", `<p className="Bring back">{state === "overdue"}</p>`), []);
  assert.ok(wordsIn("app/a.tsx", "<b>Bring back</b>").includes("Bring back"));
  assert.ok(wordsIn("app/a.tsx", `  label: "Bring back",`).includes("Bring back"));
  assert.ok(wordsIn("app/a.tsx", "      Bring back this book").join().includes("Bring back"));
  assert.deepEqual(wordsIn("app/a.tsx", `<q>Bring back</q> {/* voice: quote */}`), []);
});

test("voice: an added line with a word of the list is found, with the word to say; an old line, a brain file and a file left out are not", async (t) => {
  const repo = product(t, {
    "messages/en.json": '{\n  "old": "Bring back",\n  "new": "BRING  back the book",\n  "ok": "Bringing backpacks",\n  "late": "3 overdue loans"\n}\n',
    "messages/ar.json": '{ "a": "أعده الآن", "b": "٣" }\n',
    "messages/legal/en.json": '{ "a": "bring back" }\n',
    "app/loans/page.tsx": "<b>bring back</b>\n",
    "lib/x.ts": 'export const a = "bring back now";\n',
    "brain/orders/12/sketch.md": "bring back\n",
    "brain/voice.md": "# Voice\n",
  });
  const r = voice(repo, "--base", "origin/test");
  assert.equal(r.code, 1);
  const lines = r.said.split("\n");
  assert.deepEqual(lines.slice(0, -1).map((l) => l.split(", say")[0]).sort(), [
    "app/loans/page.tsx:1 «bring back»", "messages/ar.json:1 «/[٠-٩]/»", "messages/ar.json:1 «الآن»", "messages/en.json:3 «bring back»", "messages/en.json:5 «overdu*»",
  ]);
  assert.match(r.said, /messages\/en\.json:3 «bring back», say «return»/);
  // run.mjs gives it as a check of its own, wherever the test branch has the list
  const said = [];
  const all = await run(["voice", "--base", "origin/test"], { cwd: repo, print: (s) => said.push(s) });
  assert.deepEqual(all.result.checks.map((c) => [c.context, c.state]), [["office/voice", "failed"]]);
});

test("voice: whole files are read when they are named; with no list nothing is judged, and it says so", async (t) => {
  const repo = product(t, { "brain/orders/12/data.json": '{ "title": "Bring back" }\n' });
  assert.equal(voice(repo, "--base", "origin/test").code, 0);
  assert.equal(voice(repo, "--base", "origin/test", join(repo, "brain/orders/12/data.json")).code, 1);
  const none = product(t, { "messages/en.json": '{ "a": "bring back" }\n' }, "# Voice\n");
  assert.match(voice(none).said, /no list/);
  await assert.rejects(run(["voice"], { cwd: none, print: () => {} }), /there is no check «voice»/);
});
