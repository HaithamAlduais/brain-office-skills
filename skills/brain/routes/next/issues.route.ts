// GET /brain/api/issues: the office's orders, read from GitHub on the server, for the pages under /brain.
// Read only: there is no POST here, and the pages' buttons give a sentence to say to a chat instead.
//   the token      BRAIN_ISSUES_TOKEN, read here by its name and never sent to the browser: fine-grained, this one
//                  repository, Issues: read. With none (or when GitHub refuses) the answer is {"tasks": null, "why": …},
//                  and the pages show what brain/orders/<n>/order.json says.
//   what it reads  issues labelled `office`: every open one, and those closed on test in the last 14 days; and the open
//                  milestones, each with how many issues are open and closed in it. Titles, labels and logins leave
//                  here; an issue's text and its comments never do.
//   the order      the place, the class and the reason of each come from the clerk's order.mjs when that file is in the
//                  repository (CLERKS, below). Without it they are left out, and the page says the order is not computed.
//   how often      one read of GitHub a minute at most (a failure is kept 30 seconds), however many pages are open; more
//                  than 120 requests a minute are answered 429.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { askWho, headersOf, letIn, notFound, on, readRepo, real, repoDir } from "../../shared";

export const dynamic = "force-dynamic";

/** Where the clerk's file may stand: with the skill, where the clerk itself runs from, else a copy in the Brain's folder. */
const CLERKS = [".agents/skills/brain/clerk/order.mjs", ".claude/skills/brain/clerk/order.mjs", "brain/clerk/order.mjs"];
const KEPT = 60_000;
const KEPT_FAILED = 30_000;
const A_MINUTE = 120;
const PAGES = 5;
const DAYS_ON_TEST = 14;
const STAGES = ["proposed", "not-ready", "ready", "needs-human", "accepted", "on-test"];

type Nodes<T> = { nodes: (T | null)[] };
type LabelEvent = { __typename: string; createdAt: string; label: { name: string } | null };
type Milestone = { title: string; url: string; dueOn: string | null; open: { totalCount: number }; closed: { totalCount: number } };
type Issue = {
  number: number;
  title: string;
  url: string;
  state: string;
  body: string;
  createdAt: string;
  closedAt: string | null;
  labels: Nodes<{ name: string }>;
  assignees: Nodes<{ login: string }>;
  blockedBy?: Nodes<{ number: number; state: string; repository: { nameWithOwner: string } }>;
  milestone?: { title: string } | null;
  timelineItems?: Nodes<LabelEvent>;
};
type Place = { number: number; stage?: string | null; place?: number | null; class?: string; reason?: string };
type Clerk = { order: (issues: unknown[], settings: unknown, today: string, clock: string) => { tasks: Place[] } };
/** A task as the pages read it (brain-ui/brain.js): what is not known is left out. */
type Task = {
  n: number;
  title: string;
  url: string;
  open: boolean;
  stage: string | null;
  prio: number;
  assignees: string[];
  createdAt: string;
  closedAt?: string;
  deadline?: string;
  minutes?: number;
  blockedBy?: (number | string)[];
  place?: number;
  class?: string;
  why?: string;
  areas?: string[];
  milestone?: string;
  spent?: Record<string, number>;
};
type Stone = { title: string; url: string; due?: string; open: number; closed: number };
type Answer = { generated: string; repo?: string; source?: string; ordered?: boolean; tasks: Task[] | null; milestones?: Stone[]; why?: string };

const QUERY = `query BrainIssues($owner: String!, $name: String!, $states: [IssueState!], $labels: [String!], $after: String, $size: Int!, $clerk: Boolean!, $stones: Boolean!) {
  repository(owner: $owner, name: $name) {
    milestones(first: 50, states: OPEN, orderBy: {field: DUE_DATE, direction: ASC}) @include(if: $stones) {
      nodes { title url dueOn open: issues(states: OPEN) { totalCount } closed: issues(states: CLOSED) { totalCount } }
    }
    issues(first: $size, after: $after, states: $states, labels: $labels, orderBy: {field: UPDATED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id number title url state body createdAt closedAt author { login }
        labels(first: 40) { nodes { name } }
        assignees(first: 10) { nodes { login } }
        blockedBy(first: 50) { nodes { id number state url repository { nameWithOwner } } }
        milestone { title dueOn description }
        comments(last: 50) @include(if: $clerk) { totalCount nodes { body createdAt authorAssociation author { login } } }
        timelineItems(last: 50, itemTypes: [LABELED_EVENT, UNLABELED_EVENT]) {
          nodes { __typename ... on LabeledEvent { createdAt label { name } } ... on UnlabeledEvent { createdAt label { name } } }
        }
      }
    }
  }
}`;

/** Why GitHub gave nothing, in a word that holds no address and no value. */
class Refused extends Error {}

const nodesOf = <T,>(c?: Nodes<T>): T[] => (c?.nodes ?? []).filter((x): x is T => x !== null);

async function read(token: string, repo: string, states: string[], labels: string[], clerk: boolean): Promise<{ issues: Issue[]; stones: Milestone[]; more: boolean }> {
  const [owner, name] = repo.split("/");
  const issues: Issue[] = [];
  const stones: Milestone[] = [];
  let after: string | null = null;
  for (let page = 0; page < PAGES; page += 1) {
    const res: Response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json", "user-agent": "brain-pages" },
      body: JSON.stringify({ query: QUERY, variables: { owner, name, states, labels, after, size: clerk ? 50 : 100, clerk, stones: page === 0 && states[0] === "OPEN" } }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Refused(`github-${res.status}`);
    const answer = (await res.json()) as { data?: { repository?: { milestones?: Nodes<Milestone> | null; issues?: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: (Issue | null)[] } | null } | null } | null };
    const list = answer.data?.repository?.issues;
    if (!list) throw new Refused("github-no-access");
    issues.push(...nodesOf(list));
    stones.push(...nodesOf(answer.data?.repository?.milestones ?? undefined));
    if (!list.pageInfo.hasNextPage) return { issues, stones, more: false };
    after = list.pageInfo.endCursor;
  }
  return { issues, stones, more: true };
}

/** A line «Name: value» of an issue's text, outside fenced blocks. */
function line(body: string, name: string, value: RegExp): string | null {
  let fenced = false;
  for (const l of body.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(l)) fenced = !fenced;
    else if (!fenced && l.toLowerCase().startsWith(`${name.toLowerCase()}:`)) return value.exec(l.slice(name.length + 1).trim())?.[0] ?? null;
  }
  return null;
}

/** The first of CLERKS that is in this repository, as a real file. */
async function clerkFile(): Promise<string | null> {
  for (const c of CLERKS) {
    const at = await real(join(repoDir(), c)).catch(() => null);
    if (at) return at;
  }
  return null;
}

/** The order of the tasks, by the clerk's own file: null when it could not run. */
async function places(at: string, issues: Issue[], repo: string, settings: object, now: Date): Promise<Map<number, Place> | null> {
  try {
    const { order } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(at).href)) as Clerk;
    const zone = (settings as { timezone?: string }).timezone || "UTC";
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
    const done = order(issues.map((i) => ({ ...i, repo })), { ...settings, repos: [{ repo, kind: "office" }] }, today, clock);
    return new Map(done.tasks.map((t) => [t.number, t]));
  } catch (e) {
    console.warn(`brain issues: the clerk's order.mjs could not order the tasks: ${(e as Error).message}`);
    return null;
  }
}

/** The minutes an issue stood in each stage, from its stage labels' history (the last 50 changes of its labels). */
function spentOf(i: Issue, now: number): Record<string, number> {
  const on = new Map<string, number>();
  const spent: Record<string, number> = {};
  const end = (stage: string, at: number) => {
    const from = on.get(stage);
    if (from === undefined) return;
    spent[stage] = (spent[stage] ?? 0) + Math.max(0, Math.round((at - from) / 60_000));
    on.delete(stage);
  };
  for (const e of nodesOf(i.timelineItems).sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt))) {
    const stage = e.label?.name.toLowerCase() ?? "";
    if (!STAGES.includes(stage)) continue;
    if (e.__typename !== "LabeledEvent") end(stage, Date.parse(e.createdAt));
    else if (!on.has(stage)) on.set(stage, Date.parse(e.createdAt));
  }
  const until = i.closedAt ? Date.parse(i.closedAt) : now;
  for (const stage of [...on.keys()]) end(stage, until);
  return Object.fromEntries(Object.entries(spent).filter(([, m]) => m > 0));
}

function taskOf(i: Issue, repo: string, now: number, place?: Place): Task {
  const labels = nodesOf(i.labels).map((l) => l.name.toLowerCase());
  const stages = STAGES.filter((s) => labels.includes(s));
  const prios = labels.map((l) => /^prio:([1-4])$/.exec(l)?.[1]).filter(Boolean).map(Number);
  const areas = labels.filter((l) => l.startsWith("area:")).map((l) => l.slice(5));
  const spent = spentOf(i, now);
  const deadline = line(i.body ?? "", "Deadline", /^\d{4}-\d{2}-\d{2}\b/);
  const minutes = Number(line(i.body ?? "", "Minutes", /^\d{1,4}\b/));
  const blockers = nodesOf(i.blockedBy)
    .filter((b) => b.state === "OPEN")
    .map((b) => (b.repository.nameWithOwner.toLowerCase() === repo.toLowerCase() ? b.number : `${b.repository.nameWithOwner}#${b.number}`));
  return {
    n: i.number,
    title: i.title,
    url: i.url,
    open: i.state === "OPEN",
    // two stage labels at once say nothing for sure: the clerk settles it, else the page shows none
    stage: place?.stage ?? (stages.length === 1 ? stages[0] : null),
    // no prio label counts as normal, which is 4 (the fixed words)
    prio: prios.length ? Math.min(...prios) : 4,
    assignees: nodesOf(i.assignees).map((a) => a.login),
    createdAt: i.createdAt,
    ...(i.closedAt ? { closedAt: i.closedAt } : {}),
    ...(deadline ? { deadline } : {}),
    ...(minutes ? { minutes } : {}),
    ...(blockers.length ? { blockedBy: blockers } : {}),
    ...(place?.place ? { place: place.place } : {}),
    ...(place?.class ? { class: place.class } : {}),
    ...(place?.reason ? { why: place.reason } : {}),
    ...(areas.length ? { areas } : {}),
    ...(i.milestone ? { milestone: i.milestone.title } : {}),
    ...(Object.keys(spent).length ? { spent } : {}),
  };
}

async function make(): Promise<Answer> {
  const now = new Date();
  const nothing = (why: string): Answer => ({ generated: now.toISOString(), tasks: null, why });
  const token = process.env.BRAIN_ISSUES_TOKEN;
  if (!token) return nothing("no-token");
  try {
    let settings: { repo?: unknown } = {};
    try {
      settings = JSON.parse((await readRepo("brain/office.json"))?.toString("utf8") ?? "{}");
    } catch {
      /* said as no-repository below */
    }
    const repo = settings.repo;
    if (typeof repo !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return nothing("no-repository");
    const clerk = await clerkFile();
    const [open, tested] = await Promise.all([read(token, repo, ["OPEN"], ["office"], clerk !== null), read(token, repo, ["CLOSED"], ["on-test"], false)]);
    const since = now.getTime() - DAYS_ON_TEST * 86_400_000;
    const office = (i: Issue) => nodesOf(i.labels).some((l) => l.name.toLowerCase() === "office");
    const mine = open.issues.filter(office);
    const landed = tested.issues.filter((i) => office(i) && i.closedAt && Date.parse(i.closedAt) >= since);
    const placed = clerk ? await places(clerk, mine, repo, settings, now) : null;
    return {
      generated: now.toISOString(),
      repo,
      source: `${repo} · ${now.toISOString().slice(0, 16).replace("T", " ")} UTC${open.more ? ` · only the ${mine.length} changed last` : ""}`,
      ordered: placed !== null,
      tasks: [...mine, ...landed].map((i) => taskOf(i, repo, now.getTime(), placed?.get(i.number))),
      milestones: open.stones.map((m) => ({ title: m.title, url: m.url, ...(m.dueOn ? { due: m.dueOn.slice(0, 10) } : {}), open: m.open.totalCount, closed: m.closed.totalCount })),
    };
  } catch (e) {
    const why = e instanceof Refused ? e.message : "github-no-answer";
    console.warn(`brain issues: not read: ${why}`);
    return nothing(why);
  }
}

// one answer for everyone, kept for a short while; a read that is on its way is shared
let kept: { until: number; answer: Promise<Answer> } | null = null;
let minute = { from: 0, asked: 0 };

export async function GET(request: Request): Promise<Response> {
  if (!on()) return notFound();
  if (!letIn(request.headers)) return askWho();
  const now = Date.now();
  if (now - minute.from >= 60_000) minute = { from: now, asked: 0 };
  minute.asked += 1;
  const json = headersOf("application/json; charset=utf-8");
  if (minute.asked > A_MINUTE) return new Response('{"tasks":null,"why":"too-many"}', { status: 429, headers: { ...json, "retry-after": "60" } });
  if (!kept || now >= kept.until) {
    const mine = { until: Infinity, answer: make() };
    kept = mine;
    mine.until = now + ((await mine.answer).tasks ? KEPT : KEPT_FAILED);
  }
  return new Response(JSON.stringify(await kept.answer), { headers: json });
}
