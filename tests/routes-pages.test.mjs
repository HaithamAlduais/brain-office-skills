// The bundle's pages, run whole with a stand-in browser that only remembers what was drawn: what they show from the
// issues endpoint, from the live design-system route and from a sketch of the product's own components, and what they
// say where one of them is not there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const UI = fileURLToPath(new URL("../skills/brain/brain-ui/", import.meta.url));
const CODE = readFileSync(`${UI}brain.js`, "utf8");
const WORDS = JSON.parse(readFileSync(`${UI}words.json`, "utf8"));
const en = WORDS.en;

/** An element that keeps what is written into it, and answers every question of the pages with something plain. */
function element() {
  const kids = new Map();
  return {
    innerHTML: "", textContent: "", className: "", style: {}, dataset: {}, clientWidth: 1200, clientHeight: 800, offsetWidth: 1200, offsetHeight: 800,
    classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, addEventListener() {}, append() {}, remove() {}, insertAdjacentHTML() {}, focus() {},
    getBoundingClientRect: () => ({ top: 0, left: 0 }),
    querySelector: (s) => (kids.has(s) || kids.set(s, element()), kids.get(s)),
    querySelectorAll: () => [],
  };
}

/** Opens one address of the pages. `data`: the files of /brain/data; `issues` and `live`: what those routes answer. */
async function open(address, { data = {}, issues = [404, ""], live = [404, "Not found"], width = 1280 } = {}) {
  const document = { ...element(), documentElement: element(), body: element(), createElement: element };
  const at = new URL(address, "http://library.test");
  const asked = [];
  let shown;
  const drawn = new Promise((r) => (shown = r));
  const main = document.querySelector("#main");
  let busy = false;
  main.setAttribute = () => (busy = true);
  main.removeAttribute = () => busy && setImmediate(shown);
  const fetch = async (url) => {
    asked.push(url);
    const name = /\/brain\/data\/([\w-]+)\.json$/.exec(url)?.[1];
    if (name) return name in data ? Response.json(data[name]) : new Response("", { status: 404 });
    if (url.endsWith("words.json")) return Response.json(WORDS);
    const [status, body] = url.endsWith("/api/issues") ? issues : live;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  const storage = { getItem: () => null, setItem() {} };
  const noop = () => {};
  new Function("document", "location", "history", "fetch", "localStorage", "matchMedia", "addEventListener", "navigator", "scrollTo", "scrollY", "innerHeight", "getComputedStyle", CODE)(
    document, at, { replaceState: noop, pushState: noop }, fetch, storage, () => ({ matches: width >= 900 }), noop, {}, noop, 0, 900, () => ({ getPropertyValue: () => "" }),
  );
  await drawn;
  return { main: main.innerHTML, world: main.querySelector("#world").innerHTML, asked };
}

const map = {
  start: "home", roles: ["member"], arrows: [], journeys: [], modules: {}, features: {}, decisions: [], shots: [],
  screens: [{ id: "home", path: "/", file: "app/page.tsx", module: "home", roles: ["member"], names: { en: "Home", ar: "الرئيسية" }, states: [], query: [], why: null }],
  components: { index: "components/index.ts", list: [{ name: "Button", file: "components/index.ts", part: "button", files: [], native: false }], parts: [{ part: "button", covers: ["Button"], journey: "Lend a book" }] },
};
const order = (more = {}) => ({
  n: 5, title: { en: "My loans" }, stage: "ready", kind: "screen", round: 1, base: null, version: 1, versions: [{ v: 1, line: null }], screensTouched: ["home"], pages: [], pictures: [], pulls: [], words: null,
  sketch: { screens: [{ id: "loans", title: { en: "My loans" }, replaces: null, changes: [], named: true }], arrows: [{ from: "home", to: "loans", label: "Loans" }] },
  live: [{ v: 1, file: "brain/orders/5/sketch.tsx", states: ["with-data", "empty"] }], ...more,
});
const base = (o) => ({ map, orders: { orders: [o] }, roles: { roles: [{ id: "member", label: { en: "Member" } }] }, site: { product: "A library", languages: ["en", "ar"], repo: "someone/library", testBranch: "test" } });
const PICTURE = { file: "brain/orders/5/loans.with-data.after.1280.en.png", v: 1, screen: "loans", state: "with-data", view: "after", width: 1280, lang: "en" };

test("an order's page: the sketch itself where no picture was taken, the picture first where one was, and Live when asked", async () => {
  const bare = (await open("/brain/orders/5", { data: base(order()) })).main;
  assert.match(bare, /<iframe src="\/brain\/orders\/5\/sketch\?v=1&amp;lang=en&amp;screen=loans&amp;state=with-data"/);
  assert.ok(bare.includes("drawn by the product&#39;s own components") && bare.includes('data-state="empty"'), "its states are those of data.json");
  const data = base(order({ pictures: [PICTURE] }));
  const pictured = (await open("/brain/orders/5", { data })).main;
  assert.ok(pictured.includes('src="/brain/files/orders/5/loans.with-data.after.1280.en.png"') && !pictured.includes("<iframe"));
  assert.ok(pictured.includes('data-look="live"'), "the switch between the two");
  assert.match((await open("/brain/orders/5?look=live", { data })).main, /<iframe src="\/brain\/orders\/5\/sketch\?/);
  assert.match((await open("/brain/orders/5?state=empty", { data })).main, /<iframe src="[^"]+state=empty"/, "a state with no picture is drawn, never another state's picture");
  const none = (await open("/brain/orders/5", { data: base(order({ live: undefined })) })).main;
  assert.ok(!none.includes("<iframe") && none.includes(en.noPictureHere));
});

test("the map: a sketch's tile holds its picture, else the sketch in a frame, else why there is none", async () => {
  const tile = async (o) => (await open("/brain/map", { data: base(o) })).world;
  assert.match(await tile(order()), /class="frame sketch"[^>]+>.*?<iframe [^>]*src="\/brain\/orders\/5\/sketch\?v=1&amp;lang=en&amp;screen=loans"/s);
  assert.ok(!(await tile(order({ pictures: [PICTURE] }))).includes("<iframe"));
  const none = await tile(order({ live: [] }));
  assert.ok(!none.includes("<iframe") && none.includes("sketch has no picture of it yet"));
});

test("the issues page: the clerk's groups with places and reasons; without the clerk, said; without the endpoint, links", async () => {
  const task = (n, more) => ({ n, title: `Order ${n}`, url: `https://github.com/someone/library/issues/${n}`, open: true, stage: "ready", prio: 2, assignees: [], createdAt: "2026-11-01T08:00:00Z", ...more });
  const answer = { source: "someone/library", ordered: true, tasks: [task(5, { class: "doable", place: 2, why: "due 12-05 from #30" }), task(6, { class: "doable", place: 1 }), task(7, { class: "blocked", blockedBy: [9, "someone/other#4"] })] };
  const one = (await open("/brain/issues", { data: base(order()), issues: [200, answer] })).main;
  assert.ok(one.indexOf("Order 6") < one.indexOf("Order 5") && one.includes(en.doNow) && one.includes("due 12-05 from #30") && one.includes("place 1"));
  assert.ok(one.includes("blocked by #9, someone/other#4") && !one.includes(en.notOrdered));
  const two = (await open("/brain/issues", { data: base(order()), issues: [200, { ...answer, ordered: false, tasks: [task(5)] }] })).main;
  assert.ok(two.includes(en.notOrdered) && !two.includes(en.doNow) && !two.includes("blocked by"));
  for (const no of [[200, { tasks: null, why: "no-token" }], [404, "Not found"], [429, { tasks: null }], [200, "<!doctype html>"]]) {
    const three = (await open("/brain/issues", { data: base(order()), issues: no })).main;
    assert.ok(three.includes("label%3Aready") && three.includes("The list of issues is not served here"), "links, never an error");
    assert.ok((await open("/brain/orders/5", { data: base(order()), issues: no })).main.includes('data-say="accept"'), "and the order's stage is its own file's");
  }
});

test("the front: what needs a person, from the endpoint", async () => {
  const tasks = [{ n: 5, title: "Order 5", url: "u", open: true, stage: "ready", prio: 4, assignees: [], createdAt: "2026-11-01T08:00:00Z" }];
  const front = (await open("/brain", { data: base(order()), issues: [200, { source: "s", tasks }] })).main;
  assert.ok(front.includes("Order 5") && front.includes('data-two="5"'));
});

test("the design system: each part in its frame where the route is there; said once, with no frame, where it is not", async () => {
  const there = await open("/brain/designsystem", { data: base(order()), live: [200, '<div data-kit-part="none"></div>'] });
  assert.match(there.main, /<iframe [^>]*src="\/brain\/designsystem\/live\?part=button&amp;lang=en&amp;dir=ltr&amp;width=390"/);
  assert.ok(there.asked.includes("/brain/designsystem/live?part=none"));
  for (const live of [[404, "Not found"], [200, '<!doctype html><script src="/brain/ui/brain.js"></script>']])
    for (const page of ["/brain/designsystem", "/brain/designsystem/button"]) {
      const { main } = await open(page, { data: base(order()), live });
      assert.ok(!main.includes("<iframe") && main.includes("no route /brain/designsystem/live yet"), page);
    }
});
