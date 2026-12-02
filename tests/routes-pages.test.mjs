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
  assert.match(one, /blocked by <a [^>]*href="\/brain\/issues\?q=9"><bdi>#9<\/bdi><\/a>, <bdi>someone\/other#4/, "an order is a link, another repository's is its name");
  assert.ok(one.includes("place 2") && !one.includes(en.notOrdered));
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

test("the issues page: in the clerk's order as one list, with what each waits for and what waits for it, its milestone and its time", async () => {
  const task = (n, more) => ({ n, title: `Order ${n}`, url: "u", open: true, stage: "ready", prio: 4, assignees: [], createdAt: "2026-11-01T08:00:00Z", class: "doable", ...more });
  const answer = { source: "s", ordered: true, tasks: [task(5, { place: 2, blockedBy: [6], class: "blocked" }), task(6, { place: 1, milestone: "MVP 1", areas: ["desk"], spent: { "not-ready": 200, ready: 3000, accepted: 4 } })] };
  const at = async (a) => (await open(a, { data: base(order()), issues: [200, answer] })).main;
  const one = await at("/brain/issues?view=order");
  assert.ok(one.indexOf("Order 6") < one.indexOf("Order 5") && !one.includes(en.doNow) && one.includes(en.inOrder));
  assert.match(one, /before <a [^>]*><bdi>#5<\/bdi><\/a>/);
  assert.ok(one.includes("spent: not ready 3 h · ready 2 days") && one.includes("MVP 1") && one.includes("desk"), "a stage of a few minutes is not told");
  const two = await at("/brain/issues?milestone=MVP+1");
  assert.ok(two.includes("Order 6") && !two.includes("Order 5"));
  assert.ok(!(await open("/brain/issues", { data: base(order()), issues: [200, { ...answer, ordered: false }] })).main.includes('data-view="order"'), "no order is offered where none is computed");
});

const JOURNEYS = [
  { id: "J1", title: "Borrow a book", role: "member", decision: { what: "keep", by: "@reader", why: "daily" }, proposed: null, screens: ["home"] },
  { id: "J2-J2a", title: "Pay a fine", role: "member", decision: null, proposed: { what: "change", why: "from home" }, screens: ["home"] },
  { id: "J3", title: "Print the shelves", role: "member", decision: { what: "retire", by: null, why: "0012" }, proposed: null, screens: ["shelves"] },
];
const steps = (j) => ({ ...j, group: j.id, steps: [{ n: 1, who: "member", screen: "home", element: "«Go»", feature: null, next: null }] });

test("the journeys' decisions: those to decide and those with no order on the front, each with its sentence; a chip on each journey", async () => {
  const data = { ...base(order()), journeys: JOURNEYS, map: { ...map, journeys: JOURNEYS.map(steps) } };
  const front = (await open("/brain", { data })).main;
  assert.ok(front.includes(en.journeysToDecide) && front.includes(en.decidedNoOrder) && !front.includes("Borrow a book"));
  for (const s of ["keep journey J2-J2a", "change journey J2-J2a: …", "retire journey J2-J2a: …"]) assert.ok(front.includes(`data-sentence="${s}"`), s);
  assert.ok(front.indexOf('data-sentence="change journey J2') < front.indexOf('data-sentence="keep journey J2'), "what is proposed comes first");
  assert.ok(front.includes('data-sentence="an order for journey J3'));
  const list = (await open("/brain/journeys", { data })).main;
  for (const x of ['class="pill dec keep">Keep', 'class="pill dec">Undecided · proposed: Change', 'class="pill dec retire">Retire']) assert.ok(list.includes(x), x);
  assert.ok(!(await open("/brain/journeys?view=open", { data })).main.includes("Borrow a book"));
  const one = (await open("/brain/journeys/J1", { data })).main;
  assert.ok(one.includes("@reader · daily") && !one.includes("data-sentence"), "a decided one is not asked again");
  assert.ok(!(await open("/brain", { data: { ...data, journeys: undefined } })).main.includes(en.journeysToDecide));
});

test("the map's chips: a journey by its name with its id small after it, a module by its name", async () => {
  const data = { ...base(order()), map: { ...map, journeys: JOURNEYS.map(steps), modules: { home: { names: { en: "The entrance", ar: "المدخل" }, line: "", screens: ["home"], features: [] } } } };
  const { main } = await open("/brain/map", { data });
  assert.match(main, /data-flow="J2-J2a"[^>]*><span dir="auto">Pay a fine<\/span> <small class="id">J2-J2a<\/small>/);
  assert.match(main, /data-module="home"[^>]*><span dir="auto">The entrance<\/span>/);
  const bare = await open("/brain/map", { data: base(order()) });
  assert.match(bare.main, /data-module="home"[^>]*><span dir="auto">Home<\/span>/, "with no name, the words of its id");
});

test("the map's tiles: an order's stage on its sketch alone; on the real screen its number, and several on one line", async () => {
  const tile = (world, id) => world.slice(world.indexOf(`data-id="${id}"`)).split('class="frame')[0];
  const { world } = await open("/brain/map", { data: base(order({ stage: "accepted" })) });
  const real = tile(world, "home");
  assert.match(real, /<button type="button" class="mark" data-sheet="5" title="My loans · accepted">#5<\/button>/);
  assert.ok(!real.includes("· accepted</") && !real.includes('class="badge'), "no stage and no badge on it");
  assert.match(tile(world, "#5:loans"), /<span class="bar"[^>]*><span class="badge sk">Sketch #5 · accepted<\/span><\/span><span class="pic"/, "the stage stands over the picture, never on it");
  const many = { ...base(order()), orders: { orders: [5, 6, 7, 8].map((n) => order({ n })) } };
  assert.match((await open("/brain/map", { data: many })).world, /data-sheet="5"[^>]*>#5<\/button><button [^>]*data-sheet="6"[^>]*>#6<\/button><a class="mark" [^>]*title="#5 #6 #7 #8">\+2<\/a>/);
});

test("a sketch's tile shows the state with data, never an empty one that stands before it in the folder", async () => {
  const pictures = ["empty", "loading", "with-data"].map((state) => ({ ...PICTURE, state, file: `brain/orders/5/loans.${state}.after.1280.en.png` }));
  for (const list of [pictures, [...pictures].reverse()]) assert.ok((await open("/brain/map", { data: base(order({ pictures: list })) })).world.includes("loans.with-data.after.1280.en.png"));
  assert.ok((await open("/brain/map", { data: base(order({ pictures: pictures.slice(0, 1) })) })).world.includes("loans.empty.after"), "an empty one before none");
});

test("an order's page: what changed under it, at the stages where it matters, and nothing where nothing did", async () => {
  const moved = (more) => ({ base: "same", screens: [], names: {}, afterAccept: null, ...more });
  const at = async (stage, m, more = {}) => (await open("/brain/orders/5", { data: base(order({ stage, base: "abcdef1234", moved: moved(m), ...more })) })).main;
  const changed = { base: "changed", screens: ["home"], names: { home: { en: "The entrance" } } };
  assert.ok((await at("ready", changed)).includes("Base changed, look again: the code of The entrance changed"));
  assert.ok((await at("accepted", { ...changed, afterAccept: ["sketch.md"] })).includes("Changed after accept: sketch.md."));
  assert.ok((await at("ready", { base: "unsaid" })).includes(en.baseUnsaid.slice(0, 40)));
  assert.ok((await at("ready", { base: "unknown" })).includes("no history back to abcdef1"));
  for (const [stage, m] of [["ready", {}], ["accepted", { afterAccept: [] }], ["on-test", { ...changed, afterAccept: ["sketch.md"] }], ["ready", { afterAccept: ["sketch.md"] }]]) assert.ok(!/class="warn"/.test(await at(stage, m)), stage);
  assert.ok((await at("ready", {}, { moved: undefined })).includes('data-say="accept"'), "data made by an older bundle");
});

test("an order's page: its pull requests as links, and its checks counted in words; the checks' page names what cannot be tested here", async () => {
  const checks = [{ list: "who", says: "a member sees it", state: "tested", by: "shows the number" }, { list: "refused", says: "a visitor is refused", state: "not-testable", by: "no second role" }, { list: "stay", says: "the search stays", state: null, by: null }];
  const data = base(order({ stage: "on-test", checks, pulls: [{ n: 8, kind: "sketch" }, { n: 9, kind: null }] }));
  const one = (await open("/brain/orders/5", { data })).main;
  assert.ok(one.includes("3 checks · 1 tested · 1 not testable here · 1 with no state yet"));
  assert.match(one, /href="https:\/\/github\.com\/someone\/library\/pull\/8"[^>]*><bdi>#8<\/bdi> sketch<\/a> · <a [^>]*><bdi>#9<\/bdi><\/a>/);
  const before = (await open("/brain/orders/5", { data: base(order({ checks: checks.map((c) => ({ ...c, state: null, by: null })) })) })).main;
  assert.ok(before.includes(">3 checks</a>"), "before a build, only how many");
  const withChecks = { ...data, map: { ...map, checks: { features: 0, tested: 0, untested: [], e2e: [], commands: [] } } };
  const all = (await open("/brain/checks", { data: withChecks })).main;
  assert.ok(all.includes(en.notTestableList) && all.includes("a visitor is refused") && !all.includes("the search stays"));
  const its = (await open("/brain/checks?order=5", { data: withChecks })).main;
  assert.ok(its.includes("the search stays") && its.includes("shows the number") && its.includes(en.list_refused));
});

test("to accept is said with the commit that is seen here", () => {
  const at = CODE.replace(/\r\n/g, "\n").indexOf("const acceptWords = ");
  const line = CODE.replace(/\r\n/g, "\n").slice(at).split("\n")[0];
  const t = (k, v) => en[k].replace(/\{(\w+)\}/g, (_, x) => v[x]);
  const acceptWords = new Function("t", `${line} return acceptWords;`)(t);
  assert.equal(acceptWords(12, 2, "abcdef1234567"), "accept #12 v2 at abcdef1");
  assert.equal(acceptWords(12, null, null), "accept #12");
});

test("the milestones: each under its goal with its own count; one GitHub lacks and one no goal names are said", async () => {
  const goals = { text: "# The goals\n", goals: [{ title: "Borrow alone", purpose: "the desk is closed", metWhen: "100 loans", milestones: ["MVP 1", "MVP 2"] }] };
  const data = { ...base(order()), goals };
  const milestones = [{ title: "MVP 1", url: "u1", due: "2026-12-20", open: 2, closed: 6 }, { title: "Later", url: "u2", open: 1, closed: 0 }];
  for (const address of ["/brain", "/brain/goals"]) {
    const { main } = await open(address, { data, issues: [200, { source: "s", tasks: [], milestones }] });
    assert.ok(main.includes("6 of 8 tasks closed") && main.includes('style="width:75%"') && main.includes("due 2026-12-20"), address);
    assert.ok(main.includes(en.milestoneMissing) && main.includes(en.milestoneNoGoal), address);
    const without = (await open(address, { data })).main;
    assert.ok(without.includes("MVP 2") && !without.includes(en.milestoneMissing) && !without.includes("tasks closed"), "with no endpoint nothing is counted and nothing is missing");
  }
});

test("a new order, the missions, the meetings and the Brain as one file: each has its place", async () => {
  const note = (path, title) => ({ path, title, text: `# ${title}\n` });
  const data = { ...base(order()), missions: [note("brain/missions/12.md", "Card readers")], releases: [note("brain/releases/v1.md", "The first")], version: { sha: "abc" } };
  assert.ok((await open("/brain", { data })).main.includes('data-sentence="I want …"'));
  assert.ok((await open("/brain/missions", { data })).main.includes("Card readers"));
  assert.ok((await open("/brain/meetings", { data })).main.includes("The first"));
  const version = (await open("/brain/version", { data })).main;
  for (const f of ["brain.md", "brain.json"]) assert.ok(version.includes(`href="/brain/data/${f}"`), f);
});

test("a picture older than its screen says so, on its tile and on the screen's page", async () => {
  const shots = [{ screen: "home", state: null, role: "member", width: 1280, lang: "en", file: "brain/shots/home.member.1280.en.png", taken: "2026-12-01T09:00:00Z", served: "abcdef1234", stale: true }];
  const at = async (a, s) => open(a, { data: { ...base(order()), map: { ...map, shots: s } } });
  assert.match((await at("/brain/map", shots)).world, /class="sub old"[^>]*>the screen changed since/);
  assert.match((await at("/brain/screens/home", shots)).main, /class="old">the screen changed since/);
  assert.ok(!(await at("/brain/map", shots.map((x) => ({ ...x, stale: undefined })))).world.includes("changed since"));
});

test("how a fact is known is a sign with its words, and every kind is in the legend", async () => {
  const { main } = await open("/brain/screens/home", { data: base(order()) });
  for (const k of ["seen", "from-code", "by-a-person", "sketch", "unproven"]) assert.match(main, new RegExp(`<i class="sign ${k}" role="img" title="${en[`known_${k}`]}"`));
  const css = readFileSync(`${UI}brain.css`, "utf8");
  for (const k of ["seen", "from-code", "by-a-person", "sketch", "unproven"]) assert.ok(css.includes(`.sign.${k}{`), k);
});

test("the top menu gives each tab the width of its word where there is room", () => {
  const wide = /@media \(min-width:900px\)\{\n([\s\S]*?)\n\}/.exec(readFileSync(`${UI}brain.css`, "utf8").replace(/\r\n/g, "\n"))[1];
  assert.match(wide, /#tabs a\{flex:none;/);
});
