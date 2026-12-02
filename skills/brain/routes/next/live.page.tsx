// /brain/designsystem/live: the product's own components, drawn by the product's own code, for the Brain's frames.
//   ?part=<part>   one part of brain/design.samples.json, or one component by its name; with none, every part
//   ?part=none     nothing but the product's root style, which the Brain reads the tokens from
//   ?lang=  ?dir=  the words and the direction the samples are drawn in · ?width=  the frame's own width
// Each part stands in an element data-kit-part="<part>": the Brain's page finds it there and scales it to its tile.
import { createElement, type ElementType, type ReactNode } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { letIn, on } from "../../shared";
import samples from "{{BRAIN}}/design.samples.json";

// ── the one part the founder fills: the kit's index, as the product's own pages import it ────────────────────────────
import * as kit from "{{KIT}}";
/** What the product puts around its components, if they need it: a theme's or a language's provider. */
function Around({ children }: { lang: string; dir: "ltr" | "rtl"; children: ReactNode }) {
  return <>{children}</>;
}
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

type Sample = { of: string; props?: Record<string, unknown> };
type Part = { part: string; covers: string[]; journey?: string; samples?: Sample[] };
const PARTS = samples as unknown as Part[];
const KIT = kit as unknown as Record<string, unknown>;

/** A component of the kit: a function, or what React's forwardRef, memo and a client file's reference are. */
const component = (name: string): ElementType | null => {
  const c = /^[A-Z]\w*$/.test(name) ? KIT[name] : null;
  return typeof c === "function" || (typeof c === "object" && c !== null && "$$typeof" in c) ? (c as ElementType) : null;
};

/** A prop as the sample file writes it: {"en": …, "ar": …} gives the language's words; {"of": "Icon", "props": {…}} an
 *  element of the kit; everything else is as it is. */
function value(v: unknown, lang: string, key?: number): unknown {
  if (Array.isArray(v)) return v.map((x, i) => value(x, lang, i));
  if (typeof v !== "object" || v === null) return v;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length && keys.every((k) => /^[a-z]{2}$/.test(k) && typeof o[k] === "string") && !("of" in o)) return o[lang] ?? o[keys[0]];
  if (typeof o.of === "string" && keys.every((k) => k === "of" || k === "props")) return draw(o as Sample, lang, key);
  return Object.fromEntries(keys.map((k) => [k, value(o[k], lang)]));
}

function draw(s: Sample, lang: string, key?: number): ReactNode {
  const c = component(s.of);
  if (!c) return <code key={key}>{s.of}: no such component in the kit&apos;s index</code>;
  return createElement(c, { ...(value(s.props ?? {}, lang) as Record<string, unknown>), key });
}

export default async function Live({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!on() || !letIn(await headers())) notFound();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const lang = /^[a-z]{2}$/.test(one("lang")) ? one("lang") : "en";
  const dir = one("dir") === "rtl" || (one("dir") !== "ltr" && ["ar", "fa", "he", "ur"].includes(lang)) ? "rtl" : "ltr";
  const asked = one("part");
  const alone: Part[] = component(asked) ? [{ part: asked, covers: [asked], samples: PARTS.flatMap((p) => p.samples ?? []).filter((s) => s.of === asked) }] : [];
  const named = PARTS.filter((p) => !asked || p.part === asked);
  const parts = asked === "none" ? [] : named.length ? named : alone;
  if (asked && asked !== "none" && !parts.length) notFound();
  return (
    <>
      {/* the part alone: the product's own header, menu and footer, from its root layout, are not drawn around it */}
      <style>{"body :is(header,nav,footer,aside):not([data-brain-live] *):not([role=dialog] *):not(:has([data-brain-live])){display:none}"}</style>
      {/* the direction stands on the page itself before anything is drawn, so a dialog opened over it has it too */}
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.lang=${JSON.stringify(lang)};document.documentElement.dir=${JSON.stringify(dir)}` }} />
      <div data-brain-live="" lang={lang} dir={dir}>
        {asked === "none" ? <div data-kit-part="none" /> : null}
        <Around lang={lang} dir={dir}>
          {parts.map((p) => (
            <section key={p.part} data-kit-part={p.part} style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start", padding: 16 }}>
              {p.samples?.length ? p.samples.map((s, i) => draw(s, lang, i)) : <p>{p.covers.join(", ")}: no sample in brain/design.samples.json yet</p>}
            </section>
          ))}
        </Around>
      </div>
    </>
  );
}
