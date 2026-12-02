// The office's GitHub App (skills/brain/hermes/app.mjs) and how the dispatcher hands its token on (dispatch.mjs's ghEnv and
// gitProgram), against a stand-in of GitHub's API in this process: no network. The key is made by each test.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PERMISSIONS, apiBase, appJwt, passToken, readKey } from "../../skills/brain/hermes/app.mjs";
import { ghEnv, gitProgram } from "../../skills/brain/hermes/dispatch.mjs";
import { ROLES, loadSettings } from "../../skills/brain/hermes/settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HERMES = join(HERE, "..", "..", "skills", "brain", "hermes");
const posix = process.platform !== "win32";

function app({ slug = "the-office", repos = ["o/trial"], permissions = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "office-app-"));
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const keyFile = join(dir, "app-key.pem");
  writeFileSync(keyFile, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  const calls = [];
  let issued = null;
  /** GitHub's three answers to a pass, as fetch gives them. */
  const fetchImpl = async (url, opts) => {
    const path = url.replace(/^http:\/\/127\.0\.0\.1:1/, "");
    calls.push({ method: opts.method, path, auth: opts.headers.Authorization, body: opts.body ? JSON.parse(opts.body) : null });
    const jwtOk = () => {
      const m = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(opts.headers.Authorization);
      return m && verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), publicKey, Buffer.from(m[3], "base64url"));
    };
    const reply = (status, v) => new Response(JSON.stringify(v), { status });
    if (path === "/app") return jwtOk() ? reply(200, { slug }) : reply(401, { message: "bad JWT" });
    if (path === "/app/installations/7/access_tokens") {
      if (!jwtOk()) return reply(401, { message: "bad JWT" });
      issued = `ghs_${randomBytes(18).toString("hex")}`;
      return reply(201, { token: issued, expires_at: new Date(Date.now() + 3600_000).toISOString(), permissions: permissions ?? JSON.parse(opts.body).permissions });
    }
    if (path.startsWith("/installation/repositories")) return opts.headers.Authorization === `token ${issued}` ? reply(200, { total_count: repos.length, repositories: repos.map((full_name) => ({ full_name })) }) : reply(401, { message: "Bad credentials" });
    return reply(404, { message: "Not Found" });
  };
  const settings = { app: { appId: 42, keyFile, installations: { "o/trial": 7 } }, officeLogin: "the-office[bot]", repos: ["o/trial"], api: "http://127.0.0.1:1", fetchImpl };
  return { dir, keyFile, publicKey, calls, settings, issued: () => issued, close: () => rmSync(dir, { recursive: true, force: true }) };
}

describe("the office's GitHub App", () => {
  it("a pass's token: a JWT signed with the App's key, traded for an installation token of the five permissions; the App is the office's and installed on the settings' repositories alone", async () => {
    const a = app();
    try {
      const got = await passToken(a.settings);
      assert.equal(got.token, a.issued());
      assert.deepEqual([got.slug, got.repos], ["the-office", ["o/trial"]]);
      assert.ok(got.expires > Date.now() + 50 * 60 * 1000, "about an hour");
      assert.deepEqual(a.calls.map((c) => `${c.method} ${c.path} ${c.auth.split(" ")[0]}`), ["GET /app Bearer", "POST /app/installations/7/access_tokens Bearer", "GET /installation/repositories?per_page=100 token"]);
      assert.deepEqual(a.calls[1].body, { permissions: PERMISSIONS }, "the token asks for the five permissions only");
      // the JWT: the App's id, issued a minute back, at most ten minutes long; the key itself never goes out
      const [head, body] = a.calls[0].auth.slice(7).split(".").slice(0, 2).map((p) => JSON.parse(Buffer.from(p, "base64url").toString()));
      assert.deepEqual(head, { alg: "RS256", typ: "JWT" });
      assert.equal(body.iss, 42);
      assert.ok(body.exp - body.iat <= 600 && body.iat <= Math.floor(Date.now() / 1000) - 59);
      assert.ok(!JSON.stringify(a.calls).includes("PRIVATE KEY"));
    } finally {
      a.close();
    }
  });

  it("the pass stops, saying why and never the token: another App, an App installed too widely, a token holding more, two installations, a foreign API address", async () => {
    let a = app({ slug: "someone-elses" });
    try {
      await assert.rejects(passToken(a.settings), /the App is «someone-elses\[bot\]», and the settings' officeLogin is «the-office\[bot\]»/);
      assert.equal(a.calls.length, 1, "no token is asked for");
    } finally { a.close(); }
    a = app({ repos: ["o/trial", "o/another"] });
    try {
      const e = await passToken(a.settings).catch((x) => x);
      assert.match(e.message, /the App is installed on more than the settings' repositories: o\/another\. Install it on those alone/);
      assert.ok(!e.message.includes(a.issued()), "the token is not in what it says");
    } finally { a.close(); }
    a = app({ repos: [] });
    try { await assert.rejects(passToken(a.settings), /the App is not installed on o\/trial/); } finally { a.close(); }
    a = app({ permissions: { ...PERMISSIONS, workflows: "write" } });
    try { await assert.rejects(passToken(a.settings), /the pass's token holds more than the office asked for: workflows/); } finally { a.close(); }
    a = app();
    try {
      await assert.rejects(passToken({ ...a.settings, repos: ["o/trial", "p/other"], app: { ...a.settings.app, installations: { "o/trial": 7, "p/other": 8 } } }), /names one installation for all of o\/trial, p\/other/);
    } finally { a.close(); }
    assert.equal(apiBase(undefined), "https://api.github.com");
    assert.equal(apiBase("http://127.0.0.1:8080"), "http://127.0.0.1:8080");
    assert.throws(() => apiBase("https://api.example.test"), /GitHub's own address or a stand-in on this machine/);
  });

  it("the key is read only from a plain file of this user's that no other user can read", { skip: !posix && "Windows: file modes and links are not POSIX's" }, () => {
    const a = app();
    try {
      assert.ok(readKey(a.keyFile));
      chmodSync(a.keyFile, 0o640);
      assert.throws(() => readKey(a.keyFile), /can be read by other users: chmod 600 it/);
      chmodSync(a.keyFile, 0o600);
      const link = join(a.dir, "link.pem");
      symlinkSync(a.keyFile, link);
      assert.throws(() => readKey(link), /is not a plain file \(a link is not followed\)/);
      assert.throws(() => readKey(join(a.dir, "none.pem")), /is not there \(ENOENT\)/);
      writeFileSync(join(a.dir, "bad.pem"), "not a key\n", { mode: 0o600 });
      assert.throws(() => readKey(join(a.dir, "bad.pem")), /holds no private key/);
    } finally {
      a.close();
    }
  });

  it("the settings' officeApp: its id, a key outside every agent's folder, an installation for each repository, and officeLogin the App's [bot]", () => {
    const dir = mkdtempSync(join(tmpdir(), "office-app-settings-"));
    try {
      const p = join(dir, "office.json");
      const roles = Object.fromEntries(ROLES.map((r) => [r, { model: { provider: "openai-codex", model: "a-model" } }]));
      const repo = { repo: "o/trial", test: "test", checks: "npm test", checksFiles: ["package.json"], clone: join(dir, "clean"), workdir: join(dir, "agents") };
      const officeApp = { appId: 42, keyFile: join(dir, "key", "app-key.pem"), installations: { "o/trial": 7 } };
      const write = (v) => writeFileSync(p, JSON.stringify({ officeLogin: "the-office[bot]", repos: [repo], roles, officeApp, ...v }));
      write({});
      assert.deepEqual(loadSettings(p).officeApp, officeApp);
      write({ officeApp: { ...officeApp, keyFile: "~/.office/app-key.pem" } });
      assert.ok(/[\\/]\.office[\\/]app-key\.pem$/.test(loadSettings(p).officeApp.keyFile) && !loadSettings(p).officeApp.keyFile.startsWith("~"));
      write({ officeLogin: "the-office" });
      assert.throws(() => loadSettings(p), /with officeApp, «officeLogin» is the App's own login, <app-name>\[bot\]/);
      write({ officeApp: { ...officeApp, keyFile: join(dir, "agents", "app-key.pem") } });
      assert.throws(() => loadSettings(p), /officeApp\.keyFile is inside o\/trial's «workdir» or «clone»/);
      write({ officeApp: { ...officeApp, installations: {} } });
      assert.throws(() => loadSettings(p), /officeApp\.installations names no installation for o\/trial/);
      write({ officeApp: { ...officeApp, appId: "42" } });
      assert.throws(() => loadSettings(p), /officeApp\.appId is not the App's id/);
      write({ officeApp: undefined });
      assert.equal(loadSettings(p).officeApp, null, "no App: the machine's own gh login");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the token goes to gh and git in their environment only; git asks gh alone for its credentials, never a helper of the user's or the clone's", () => {
    const dir = mkdtempSync(join(tmpdir(), "office-app-git-"));
    try {
      const token = `ghs_${randomBytes(18).toString("hex")}`;
      assert.equal(ghEnv(token).GH_TOKEN, token);
      assert.equal(ghEnv(null).GH_TOKEN, process.env.GH_TOKEN, "no token: the environment as it is");
      const repo = join(dir, "clone");
      mkdirSync(repo);
      execFileSync("git", ["init", "--quiet", repo]);
      execFileSync("git", ["-C", repo, "config", "credential.helper", "!echo password=the-clone-s-own"]);
      writeFileSync(join(dir, "world.json"), JSON.stringify({ calls: [] }));
      process.env.FAKE_WORLD = join(dir, "world.json");
      const git = gitProgram(["git"], { token, gh: [process.execPath, join(HERE, "fake-gh.mjs")] });
      const got = git(repo, ["credential", "fill"], "protocol=https\nhost=github.com\n\n");
      assert.match(got, new RegExp(`^password=${token}$`, "m"), "gh's answer, with the pass's token");
      assert.match(got, /^username=x-access-token$/m);
      assert.doesNotMatch(got, /the-clone-s-own/, "the clone's own helper is dropped");
      // without a token gh has nothing to give, and git does not ask anyone else (no prompt either)
      assert.throws(() => gitProgram(["git"], { gh: [process.execPath, join(HERE, "fake-gh.mjs")] })(repo, ["credential", "fill"], "protocol=https\nhost=github.com\n\n"), /exit 128/);
    } finally {
      delete process.env.FAKE_WORLD;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
