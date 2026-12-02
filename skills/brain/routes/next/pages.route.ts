// /brain and every page under it: the Brain's bundle, served as its own document (brain-ui/index.html), so neither
// the product's styles nor the bundle's meet. Beside it, from the same route:
//   /brain/ui/<file>           the bundle's script, style and words
//   /brain/data/<name>.json    the pages' data, written by `node brain-ui/brain.mjs generate --data` before the build;
//                              brain.md and brain.json there are the whole Brain as one file, for an agent
//   /brain/files/<path>        a picture or a saved page: brain/shots/*.png, brain/orders/<n>/[v<k>/][pictures/]*.png
//   /brain/version.json        the commit this site serves, for programs (asked for with no password)
// The more specific routes beside this one win over it: api/issues, designsystem/live, orders/<n>/sketch.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { askWho, dataDir, headersOf, inside, letIn, notFound, on, real, repoDir } from "../shared";

export const dynamic = "force-dynamic";

const UI: Record<string, string> = { "brain.js": "text/javascript; charset=utf-8", "brain.css": "text/css; charset=utf-8", "words.json": "application/json; charset=utf-8" };
const PICTURE = /^(shots\/[\w.-]+|orders\/\d+\/(?:v\d+\/)?(?:pictures\/)?[\w.-]+)\.(png|jpg)$/;
const SAVED_PAGE = /^orders\/\d+\/(?:v\d+\/)?[\w.-]+\.html$/;
// addresses that only the routes beside this one answer: where one is not laid down, «Not found», never the Brain's own
// page inside the Brain's frame
const OTHERS = /^(api(\/|$)|designsystem\/live$|orders\/\d+\/sketch$)/;

async function file(full: string | null, type: string, extra: Record<string, string> = {}): Promise<Response> {
  if (!full) return notFound();
  try {
    const safe = await real(full);
    if (!safe) return notFound();
    return new Response(new Uint8Array(await readFile(safe)), { headers: { ...headersOf(type), ...extra } });
  } catch {
    return notFound();
  }
}

export async function GET(request: Request, context: { params: Promise<{ slug?: string[] }> }): Promise<Response> {
  if (!on()) return notFound();
  const { slug = [] } = await context.params;
  if (slug.some((s) => s === "." || s === ".." || s.includes("/") || s.includes("\\"))) return notFound();
  const [head, ...rest] = slug;
  const tail = rest.join("/");
  const root = repoDir();
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  if ((head === "version.json" && !rest.length) || (head === "version" && !rest.length && wantsJson)) return file(inside(dataDir(), "version.json"), "application/json; charset=utf-8");
  if (!letIn(request.headers)) return askWho();
  if (OTHERS.test(slug.join("/"))) return notFound();
  if (head === "ui") return UI[tail] ? file(inside(join(root, "brain-ui"), tail), UI[tail]) : notFound();
  if (head === "data") return /^[\w-]+\.(json|md)$/.test(tail) ? file(inside(dataDir(), tail), tail.endsWith(".md") ? "text/markdown; charset=utf-8" : "application/json; charset=utf-8") : notFound();
  if (head === "files" && SAVED_PAGE.test(tail))
    return file(inside(join(root, "brain"), tail), "text/html; charset=utf-8", { "content-security-policy": "sandbox allow-scripts" });
  if (head === "files") return PICTURE.test(tail) ? file(inside(join(root, "brain"), tail), tail.endsWith(".jpg") ? "image/jpeg" : "image/png") : notFound();
  return file(join(root, "brain-ui", "index.html"), "text/html; charset=utf-8");
}
