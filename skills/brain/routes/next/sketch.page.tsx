// /brain/orders/<n>/sketch: an order's sketch drawn from the product's own components, on made-up data only.
//   ?v=  the version (1 where none is said) · ?screen=  one of the sketch's screens · ?state=  a state of its data.json
//   ?lang=  ?role=  the language and the role it is drawn for
// It loads brain/orders/<n>/[v<k>/]sketch.tsx (default export: a component) and the data.json beside it, and gives the
// component { screen, state, data, lang, dir, role }. Nothing else: no session, no store, no back end. The page itself
// tells the browser to let it connect to nothing.
import type { ComponentType } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { letIn, on } from "../../../shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

type Props = { screen: string; state: string; data: unknown; lang: string; dir: "ltr" | "rtl"; role: string };
type Made = { Sketch: ComponentType<Props>; data: { states?: Record<string, unknown>; roles?: string[] } };

/** The sketch and its data: null where the order, or this version of it, has none. */
async function load(n: string, v: number): Promise<Made | null> {
  // The condition is written out here, not called: the build reads it, and a build without the Brain (the live site's)
  // leaves every sketch out of its output.
  if (process.env.BRAIN_ROUTE === "1" || process.env.NODE_ENV !== "production") {
    for (const at of [...(v === 1 ? [n] : []), `${n}/v${v}`]) {
      // brain/orders/_form/ is there so that each of these finds at least one file in a product with no sketch yet: a
      // bundler refuses an import that can find none
      const made = await Promise.all([import(`{{BRAIN}}/orders/${at}/sketch.tsx`), import(`{{BRAIN}}/orders/${at}/data.json`)]).catch(() => null);
      if (made?.[0]?.default) return { Sketch: made[0].default, data: made[1].default };
    }
  }
  return null;
}

export default async function SketchPage({ params, searchParams }: { params: Promise<{ n: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!on() || !letIn(await headers())) notFound();
  const { n } = await params;
  const q = await searchParams;
  const one = (k: string, fallback: string) => (typeof q[k] === "string" && q[k] ? (q[k] as string) : fallback);
  const v = one("v", "1");
  if (!/^\d{1,9}$/.test(n) || !/^[1-9]\d?$/.test(v)) notFound();
  const made = await load(n, Number(v));
  if (!made) notFound();
  const { Sketch, data } = made;
  const states = data.states ?? {};
  const state = one("state", "with-data" in states ? "with-data" : (Object.keys(states)[0] ?? ""));
  const role = one("role", data.roles?.[0] ?? "");
  // a state or a role its data.json does not name is not drawn as if it were there
  if (!Object.keys(states).includes(state) || (role && data.roles && !data.roles.includes(role))) notFound();
  const lang = /^[a-z]{2}$/.test(one("lang", "")) ? one("lang", "") : "en";
  const dir = ["ar", "fa", "he", "ur"].includes(lang) ? "rtl" : "ltr";
  return (
    <>
      {process.env.NODE_ENV === "production" ? <meta httpEquiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'" /> : null}
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)};document.documentElement.dir=${JSON.stringify(dir)}` }} />
      <div data-brain-sketch={n} data-state={state} lang={lang} dir={dir}>
        <Sketch screen={one("screen", "")} state={state} data={states[state]} lang={lang} dir={dir} role={role} />
      </div>
    </>
  );
}
