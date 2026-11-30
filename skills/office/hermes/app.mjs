// The office's GitHub App. Once a pass, the dispatcher signs a JWT with Node's own crypto (no
// packages) and trades it for a one-hour installation token. The token is handed to `gh` and `git` in the environment of
// each call only: never an argument, never written, never printed.
//
// Before the token is used, two checks stop the pass:
// - the App is the office's (its `<slug>[bot]` is the settings' officeLogin);
// - its installation reaches exactly the settings' repositories, no more (an App installed too widely is caught; an
//   installation token cannot call GET /user, so this is the check the token gets instead).
// The token asks for the App's five permissions only (Contents, Issues, Pull requests and Commit statuses to write,
// Metadata to read): an App given more, Workflows or Administration, still writes with these five.
import { createPrivateKey, sign } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

/** What the token is asked for, and all it may hold. */
export const PERMISSIONS = { contents: "write", issues: "write", pull_requests: "write", statuses: "write", metadata: "read" };
const API = "https://api.github.com";
const b64url = (v) => Buffer.from(v).toString("base64url");

/** The App's JWT: RS256, issued a minute back (GitHub's clock may run behind), good for nine minutes (at most ten). */
export function appJwt({ appId, key, now = Date.now() }) {
  const t = Math.floor(now / 1000);
  const signed = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iat: t - 60, exp: t + 540, iss: appId }))}`;
  return `${signed}.${b64url(sign("sha256", Buffer.from(signed), key))}`;
}

/** The private key, read only when it is a plain file of this user's that no other user can read. */
export function readKey(file) {
  let st;
  try { st = lstatSync(file); } catch (e) { throw new Error(`the App's key file ${file} is not there (${e.code})`); }
  if (!st.isFile()) throw new Error(`the App's key file ${file} is not a plain file (a link is not followed)`);
  if (process.platform !== "win32") {
    if (st.mode & 0o077) throw new Error(`the App's key file ${file} can be read by other users: chmod 600 it`);
    if (typeof process.getuid === "function" && st.uid !== process.getuid()) throw new Error(`the App's key file ${file} is not this user's`);
  }
  try { return createPrivateKey(readFileSync(file)); } catch { throw new Error(`the App's key file ${file} holds no private key`); }
}

/** Where GitHub's API is: GitHub's own, or (for the tests alone) a stand-in on this machine. */
export function apiBase(env = process.env.OFFICE_GITHUB_API) {
  if (!env) return API;
  if (env === API || /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/.test(env)) return env;
  throw new Error(`OFFICE_GITHUB_API is GitHub's own address or a stand-in on this machine, not ${env}`);
}

/** One request, by Node's own http(s), its connection closed after it: no pool of connections is left open behind the
 *  token (an exit with fetch's pool still open ends Node on Windows with a crash, 0xC0000409). */
export function send(url, { method, headers, body }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = (u.protocol === "https:" ? httpsRequest : httpRequest)(u, { method, headers, agent: false, timeout: 30000 }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (d) => { text += d; });
      res.on("error", reject);
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: async () => text }));
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("no answer in 30 s"), { code: "no answer in 30 s" })));
    req.on("error", reject);
    req.end(body);
  });
}

/** The pass's token: `{ token, expires, slug, repos }`. It throws, saying why, when any check fails; the token never
 *  appears in what it says. */
export async function passToken({ app, officeLogin, repos, api = apiBase(), now = Date.now(), fetchImpl = send }) {
  const call = async (method, path, auth, body) => {
    let res;
    try {
      res = await fetchImpl(`${api}${path}`, { method, body: body ? JSON.stringify(body) : undefined,
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "office-dispatch", Authorization: auth, ...(body ? { "Content-Type": "application/json" } : {}) } });
    } catch (e) {
      throw new Error(`GitHub did not answer ${method} ${path}: ${e.code || e.cause?.code || e.message}`);
    }
    const text = await res.text();
    let got = null;
    try { got = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) throw new Error(`GitHub refused ${method} ${path}: HTTP ${res.status}${got?.message ? ` (${String(got.message).slice(0, 160)})` : ""}`);
    return got ?? {};
  };
  const jwt = appJwt({ appId: app.appId, key: readKey(app.keyFile), now });

  // the App is the office's
  const { slug } = await call("GET", "/app", `Bearer ${jwt}`);
  if (`${slug}[bot]` !== officeLogin) throw new Error(`the App is «${slug}[bot]», and the settings' officeLogin is «${officeLogin}»: the office's markers would not be its own`);

  // one installation for all the settings' repositories (one token a pass, with the App's five permissions)
  const ids = [...new Set(repos.map((r) => app.installations[r]))];
  if (ids.length !== 1 || !Number.isInteger(ids[0])) throw new Error(`officeApp.installations names one installation for all of ${repos.join(", ")}: the office writes with one token a pass`);
  const t = await call("POST", `/app/installations/${ids[0]}/access_tokens`, `Bearer ${jwt}`, { permissions: PERMISSIONS });
  if (typeof t.token !== "string" || t.token.length < 20) throw new Error("GitHub gave no installation token");
  const extra = Object.keys(t.permissions ?? {}).filter((p) => PERMISSIONS[p] === undefined || (PERMISSIONS[p] === "read" && t.permissions[p] !== "read"));
  if (extra.length) throw new Error(`the pass's token holds more than the office asked for: ${extra.join(", ")}`);
  const expires = Date.parse(t.expires_at ?? "");
  if (!(expires > now + 30 * 60 * 1000)) throw new Error(`the pass's token ends too soon (${t.expires_at ?? "no end given"})`);

  // the installation reaches exactly the settings' repositories
  const list = await call("GET", "/installation/repositories?per_page=100", `token ${t.token}`);
  const reached = (list.repositories ?? []).map((x) => String(x.full_name));
  const want = new Set(repos.map((r) => r.toLowerCase()));
  const more = reached.filter((x) => !want.has(x.toLowerCase()));
  const missing = repos.filter((r) => !reached.some((x) => x.toLowerCase() === r.toLowerCase()));
  if (more.length || (list.total_count ?? reached.length) > reached.length) throw new Error(`the App is installed on more than the settings' repositories${more.length ? `: ${more.slice(0, 5).join(", ")}` : ` (${list.total_count} in all)`}. Install it on those alone`);
  if (missing.length) throw new Error(`the App is not installed on ${missing.join(", ")}`);
  return { token: t.token, expires, slug, repos: reached };
}
