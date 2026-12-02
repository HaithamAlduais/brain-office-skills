// A stand-in of GitHub's API for the office's App (app.mjs), in a process of its own on this machine: the three calls a
// pass makes. It checks the App's JWT with the App's public key as GitHub does, gives an installation token (ghs_…) and
// lists the installation's repositories. Its state is one JSON file (FAKE_API_STATE), read at each request so a test
// can change it between passes; each request is kept in it («log»). It prints «port <n>» once it listens.
//   state: { appId, slug, installation, repos: [full names], permissions: {…} | null, issued: [tokens], log: [] }
import { randomBytes, verify } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const file = process.env.FAKE_API_STATE;
const publicKey = process.env.FAKE_API_PUBKEY;
const send = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };

/** The JWT's claims, when its signature is the App's and it is in its time; else null. */
function claims(auth, s) {
  const m = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(auth ?? "");
  if (!m) return null;
  if (!verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), publicKey, Buffer.from(m[3], "base64url"))) return null;
  const head = JSON.parse(Buffer.from(m[1], "base64url").toString());
  const c = JSON.parse(Buffer.from(m[2], "base64url").toString());
  const now = Math.floor(Date.now() / 1000);
  return head.alg === "RS256" && c.iss === s.appId && c.iat <= now && c.exp > now && c.exp - c.iat <= 600 ? c : null;
}

createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => {
    const s = JSON.parse(readFileSync(file, "utf8"));
    const auth = req.headers.authorization ?? "";
    s.log.push({ method: req.method, path: req.url, scheme: auth.split(" ")[0], ua: req.headers["user-agent"] ?? "", body: body ? JSON.parse(body) : null });
    const done = (status, v) => { writeFileSync(file, JSON.stringify(s, null, 1)); send(res, status, v); };
    if (req.method === "GET" && req.url === "/app") return claims(auth, s) ? done(200, { id: s.appId, slug: s.slug }) : done(401, { message: "A JSON web token could not be decoded" });
    const t = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(req.url);
    if (req.method === "POST" && t) {
      if (!claims(auth, s)) return done(401, { message: "A JSON web token could not be decoded" });
      if (Number(t[1]) !== s.installation) return done(404, { message: "Not Found" });
      const token = `ghs_${randomBytes(18).toString("hex")}`;
      s.issued.push(token);
      return done(201, { token, expires_at: new Date(Date.now() + 3600_000).toISOString(), permissions: s.permissions ?? JSON.parse(body || "{}").permissions ?? {}, repository_selection: "selected" });
    }
    if (req.method === "GET" && req.url.startsWith("/installation/repositories")) {
      const tok = /^token (ghs_\w+)$/.exec(auth)?.[1];
      if (!tok || !s.issued.includes(tok)) return done(401, { message: "Bad credentials" });
      return done(200, { total_count: s.repos.length, repositories: s.repos.map((full_name) => ({ full_name })) });
    }
    done(404, { message: "Not Found" });
  });
}).listen(0, "127.0.0.1", function () { process.stdout.write(`port ${this.address().port}\n`); });
