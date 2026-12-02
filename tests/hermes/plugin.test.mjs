// The office's Hermes plugin (its Python half), run by Python's own unittest (tests/plugin_test.py), so the one suite
// `node --test tests/hermes/*.test.mjs` covers it too.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const HERMES = join(HERE, "..", "..", "skills", "brain", "hermes");
const python = ["python3", "python"].find((p) => spawnSync(p, ["--version"], { encoding: "utf8" }).status === 0);

describe("the office's Hermes plugin", () => {
  it("register() adds `hermes office` and `/office`; setup makes the settings from the answers and runs setup.sh; undo forgets only what it made", { skip: !python && "no Python here (the plugin runs in Hermes's own Python)" }, () => {
    const r = spawnSync(python, ["-m", "unittest", "-v", "plugin_test"], { encoding: "utf8", cwd: HERE, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /Ran 7 tests/);
  });
});
