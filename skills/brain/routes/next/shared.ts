// What every route under /brain shares: where it is served, who is let in, and how a file of the repository is read.
// One copy: the four routes beside it import this file, so a guard is never mended in one and forgotten in another.
import { createHash, timingSafeEqual } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

/** Served on a developer's machine, and on a production build only where BRAIN_ROUTE is 1 (the test site sets it; the
 *  live site does not). Everywhere else every address under /brain answers 404. */
export const on = (): boolean => process.env.BRAIN_ROUTE === "1" || process.env.NODE_ENV !== "production";

/** Who may read it. Where BRAIN_PASSWORD is set, the browser asks for it once (any name, this password) and sends it
 *  with every page, frame and file of /brain; where it is not set, whoever has the test site's address reads /brain. */
export function letIn(headers: Headers): boolean {
  const wanted = process.env.BRAIN_PASSWORD;
  if (!wanted) return true;
  const basic = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(headers.get("authorization") ?? "")?.[1];
  if (!basic) return false;
  const given = Buffer.from(basic, "base64").toString("utf8").replace(/^[^:]*:/, "");
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(given), hash(wanted));
}

export const headersOf = (type: string): Record<string, string> => ({ "content-type": type, "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" });
export const notFound = (): Response => new Response("Not found", { status: 404, headers: headersOf("text/plain; charset=utf-8") });
export const askWho = (): Response => new Response("The Brain asks for its password", { status: 401, headers: { ...headersOf("text/plain; charset=utf-8"), "www-authenticate": 'Basic realm="Brain", charset="UTF-8"' } });

/** The repository's root, from the app's folder (where the app is built and started). */
export const repoDir = (): string => resolve(/* turbopackIgnore: true */ process.env.BRAIN_REPO_DIR || join(/* turbopackIgnore: true */ process.cwd(), "{{UP}}"));
/** The pages' data, written by `node brain-ui/brain.mjs generate --data` before the build. */
export const dataDir = (): string => join(repoDir(), "{{APP}}", ".brain", "data");

export function inside(root: string, rel: string): string | null {
  const full = resolve(root, rel);
  const back = relative(root, full);
  return back.startsWith("..") || isAbsolute(back) ? null : full;
}

/** A file's real path: no part of the way from the repository's root may be a link, and it must stay inside the root.
 *  Throws where the file is not there. */
export async function real(full: string): Promise<string | null> {
  const top = repoDir();
  const rel = relative(top, full);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  let at = top;
  for (const part of rel.split(sep)) {
    at = join(at, part);
    if ((await lstat(at)).isSymbolicLink()) return null;
  }
  const [r, rt] = await Promise.all([realpath(full), realpath(top)]);
  const back = relative(rt, r);
  return back.startsWith("..") || isAbsolute(back) ? null : r;
}

/** A file of the repository, by its path from the root: null where it is not there, or a link is on its way. */
export async function readRepo(rel: string): Promise<Buffer | null> {
  try {
    const full = inside(repoDir(), rel);
    const safe = full && (await real(full));
    return safe ? await readFile(safe) : null;
  } catch {
    return null;
  }
}
