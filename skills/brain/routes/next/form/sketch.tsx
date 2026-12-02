// The form of a sketch drawn from the product's own components. Copy this file and data.json into
// brain/orders/<n>/ (or brain/orders/<n>/v<k>/) and draw the order's screen there, with the product's own parts:
//   import { Button } from "<the kit, as the product's pages import it>";
// It is given made-up data only, and asks no back end for anything. This folder itself is never served: leave it here,
// the build needs it.
type Words = { en: string; ar?: string };
type Data = { books: { title: Words }[] };
type Props = { screen: string; state: string; data: unknown; lang: string; dir: "ltr" | "rtl"; role: string };

export default function Sketch({ data, lang }: Props) {
  const { books } = data as Data;
  const say = (w: Words) => (lang === "ar" ? (w.ar ?? w.en) : w.en);
  return <main>{books.length ? <ul>{books.map((b) => <li key={b.title.en}>{say(b.title)}</li>)}</ul> : <p>{say({ en: "No books yet", ar: "لا كتب بعد" })}</p>}</main>;
}
