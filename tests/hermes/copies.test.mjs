// What Hermes installs is the folder hermes/ alone, so it holds copies of the skill's files: the one order of tasks, and
// what the roles read and run. Each copy is its file, word for word, or the office and the clerk would disagree in silence.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { copies, old } from "../../skills/brain/hermes/copies.mjs";

const HERMES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "brain", "hermes");

describe("the plugin's copies of the skill", () => {
  it("each is its file; when not, run: node skills/brain/hermes/copies.mjs", () => {
    assert.ok(Object.entries(copies()).some(([to, from]) => to === "order.mjs" && from === "clerk/order.mjs"));
    assert.deepEqual(old(), [], "old copies: run node skills/brain/hermes/copies.mjs");
  });
  it("hold every file the role texts name in the skill's folder", () => {
    const named = new Set(["setup-brain.md", "pages.md", "folder.md", "founding.md"]);
    for (const f of readdirSync(join(HERMES, "roles"))) {
      const text = readFileSync(join(HERMES, "roles", f), "utf8");
      for (const m of text.matchAll(/\b((?:checks|reviewers|map|pages|setup-brain|folder|founding)\.md|checks\/[a-z-]+\.mjs)/g)) named.add(m[1]);
    }
    assert.ok(named.has("reviewers.md") && named.has("checks/run.mjs"));
    for (const f of named) assert.ok(existsSync(join(HERMES, "skill", f)), f);
  });
  it("run where the skill is not: the checks' program, from the copy alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "office-copy-"));
    try {
      cpSync(join(HERMES, "skill"), join(dir, "skill"), { recursive: true });
      const git = (...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      git("init", "--quiet", "-b", "test");
      git("commit", "--quiet", "--allow-empty", "-m", "the start");
      const said = execFileSync(process.execPath, [join(dir, "skill", "checks", "run.mjs"), "secret-scan", "--base", "HEAD"], { cwd: dir, encoding: "utf8" });
      assert.match(said, /^office\/secret-scan: passed/m);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
