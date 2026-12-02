// What the clerk asks gh, against a made-up gh object: no program runs, nothing reaches GitHub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGitHub } from "../skills/brain/clerk/lib/github.mjs";
import { GhError } from "../skills/brain/clerk/lib/gh.mjs";

const fake = (graphql, api) => ({ graphql, api });
const refused = (message) => () => {
  throw new Error(message);
};

test("viewer asks GraphQL first, and REST's user when GraphQL is refused", () => {
  // An App's installation token: GraphQL names the bot, REST `user` would answer 403.
  assert.equal(makeGitHub(fake(() => ({ viewer: { login: "office-app" } }), refused("Resource not accessible by integration (HTTP 403)"))).viewer(), "office-app");
  // A cloud session's proxy refuses GraphQL; REST knows the person's login.
  assert.equal(makeGitHub(fake(refused("HTTP 403 from the proxy"), (path) => (path === "user" ? { login: "owner" } : null))).viewer(), "owner");
  // Neither can say: GraphQL's refusal is the one reported.
  assert.throws(() => makeGitHub(fake(refused("HTTP 403 from the proxy"), refused("no"))).viewer(), /HTTP 403 from the proxy/);
});

test("where GitHub refuses GraphQL, the open issues come over REST in the bulk read's shape", () => {
  const at = "2026-11-28T08:00:00Z";
  const answers = {
    "repos/o/r/issues?state=open&labels=office&per_page=100&page=1": [
      { node_id: "I1", number: 1, title: "T", body: "Minutes: 45", html_url: "u1", created_at: at, state: "open", user: { login: "owner" }, author_association: "OWNER", assignees: [{ login: "mate" }], labels: [{ name: "office" }], milestone: { number: 3, title: "M", due_on: "2026-12-20T08:00:00Z", description: "Start: 2026-12-01" }, issue_dependencies_summary: { blocked_by: 2, total_blocked_by: 3 } },
      { node_id: "P9", number: 9, title: "a pull request", pull_request: {}, created_at: at, state: "open", labels: [] },
    ],
    "repos/o/r/issues/1/comments?per_page=100&page=1": [{ id: 11, node_id: "C11", user: { login: "owner" }, author_association: "OWNER", body: "after #2", created_at: at, html_url: "c11" }],
    "repos/o/r/issues/comments/11/reactions?per_page=100": [{ content: "+1", user: { login: "owner" } }],
    "repos/o/r/issues/1/timeline?per_page=100&page=1": [{ event: "labeled", label: { name: "office" }, actor: { login: "owner" }, created_at: at }, { event: "commented", created_at: at }],
    "repos/o/r/issues/1/dependencies/blocked_by?per_page=100&page=1": [{ node_id: "I2", number: 2, state: "open", html_url: "u2", repository_url: "https://api.github.com/repos/o/other" }, { node_id: "I5", number: 5, state: "closed", html_url: "u5", repository_url: "https://api.github.com/repos/o/r" }],
  };
  const said = [];
  const g = makeGitHub(
    fake(
      () => {
        throw new GhError(["api", "graphql"], 1, "gh: HTTP 403: Forbidden (https://api.github.com/graphql)");
      },
      (path) => {
        if (!(path in answers)) throw new Error(`no answer for ${path}`);
        return answers[path];
      },
    ),
    { say: (s) => said.push(s) },
  );
  const { owner, nodes } = g.openIssues("o/r");
  assert.equal(owner, "o");
  assert.deepEqual(nodes.map((n) => n.number), [1], "a pull request is not an issue");
  const n = nodes[0];
  assert.deepEqual([n.id, n.authorAssociation, n.assignees.nodes, n.labels.nodes, n.milestone], ["I1", "OWNER", [{ login: "mate" }], [{ name: "office" }], { number: 3, title: "M", dueOn: "2026-12-20T08:00:00Z", description: "Start: 2026-12-01" }]);
  assert.deepEqual(n.blockedBy.nodes, [{ id: "I2", number: 2, state: "OPEN", url: "u2", repository: { nameWithOwner: "o/other" } }, { id: "I5", number: 5, state: "CLOSED", url: "u5", repository: { nameWithOwner: "o/r" } }]);
  assert.equal(n.issueDependenciesSummary.totalBlockedBy, 3, "two open ones counted, one listed: one blocker gh cannot read, beside the closed one");
  assert.deepEqual(n.comments.nodes[0].reactions.nodes, [{ content: "THUMBS_UP", user: { login: "owner" } }]);
  assert.deepEqual(n.timelineItems.nodes, [{ __typename: "LabeledEvent", createdAt: at, actor: { login: "owner" }, label: { name: "office" } }]);
  assert.equal(g.overRest(), true);
  assert.equal(said.length, 1, "said once");
  assert.throws(() => g.pin("I1"), /pinning needs GraphQL, which GitHub refuses here/);
});
