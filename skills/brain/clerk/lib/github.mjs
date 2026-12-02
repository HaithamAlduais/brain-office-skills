// What the clerk reads from and writes to GitHub, each in one place, through `gh api` only.
// Reads are GraphQL where GitHub allows it: one request per 40 open issues brings each with its
// labels, its «blocked by» across repositories, its last 100 comments with their reactions, and its
// label history. Writes are REST calls and a few GraphQL mutations, and an issue the clerk wrote is
// read back by its own number, never from a list.
//
// Over REST alone: where GitHub refuses GraphQL (a cloud session's proxy answers 403 to it while
// `gh api repos/…` works), or when OFFICE_GH_REST=1, every read is made over REST in the same shapes,
// so order.mjs reads the same issues the same way; it costs a few requests an issue instead of one a
// page. «Blocked by» and reactions have REST forms. Pinning an issue has none, and says so.
import { ClerkError, GhError } from "./gh.mjs";

const HISTORY = `
  comments(last: 100) { totalCount nodes { id databaseId author { login } authorAssociation body createdAt url reactions(first: 20) { nodes { content user { login } } } } }
  timelineItems(last: 100, itemTypes: [LABELED_EVENT, UNLABELED_EVENT]) {
    nodes {
      __typename
      ... on LabeledEvent { createdAt actor { login } label { name } }
      ... on UnlabeledEvent { createdAt actor { login } label { name } }
    }
  }`;

const ISSUE_FIELDS = `
  id number title body url createdAt state
  author { login }
  authorAssociation
  assignees(first: 10) { nodes { login } }
  labels(first: 50) { nodes { name } }
  milestone { number title dueOn description }
  blockedBy(first: 50) { nodes { id number state url repository { nameWithOwner } } }
  issueDependenciesSummary { totalBlockedBy }
  ${HISTORY}`;

const Q_VIEWER = `query ClerkViewer { viewer { login } }`;

const Q_OPEN = `query ClerkOpenIssues($owner: String!, $name: String!, $labels: [String!], $after: String) {
  repository(owner: $owner, name: $name) {
    nameWithOwner
    owner { login }
    issues(first: 40, after: $after, states: OPEN, labels: $labels, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;

const Q_CLOSED = `query ClerkClosedSince($owner: String!, $name: String!, $since: DateTime!, $labels: [String!], $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 40, after: $after, states: CLOSED, labels: $labels, filterBy: {since: $since}, orderBy: {field: UPDATED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes { number title body url createdAt closedAt milestone { title } labels(first: 40) { nodes { name } } ${HISTORY} }
    }
  }
}`;

const Q_COLLABORATORS = `query ClerkCollaborators($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    collaborators(first: 100, after: $after, affiliation: ALL) {
      pageInfo { hasNextPage endCursor }
      nodes { login }
    }
  }
}`;

const Q_PINNED = `query ClerkPinned($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pinnedIssues(first: 3) { nodes { issue { id number title body url state author { login } } } }
  }
}`;

const Q_OWN = `query ClerkOwnIssues($owner: String!, $name: String!, $login: String, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 100, after: $after, filterBy: {createdBy: $login}, orderBy: {field: CREATED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes { id number title body url state author { login } }
    }
  }
}`;

const M_PIN = `mutation ClerkPin($id: ID!) { pinIssue(input: {issueId: $id}) { issue { number isPinned } } }`;

const M_BLOCK = `mutation ClerkBlock($issue: ID!, $blocker: ID!) { addBlockedBy(input: {issueId: $issue, blockingIssueId: $blocker}) { issue { number } } }`;

const M_REACT = `mutation ClerkReact($subject: ID!, $content: ReactionContent!) { addReaction(input: {subjectId: $subject, content: $content}) { reaction { content } } }`;

const REACTIONS = { "+1": "THUMBS_UP", "-1": "THUMBS_DOWN", laugh: "LAUGH", hooray: "HOORAY", confused: "CONFUSED", heart: "HEART", rocket: "ROCKET", eyes: "EYES" };

function split(repo) {
  const [owner, name] = repo.split("/");
  return { owner, name };
}

function pages(gh, operation, query, variables, pick, max = 40) {
  const all = [];
  let after = null;
  for (let i = 0; i < max; i += 1) {
    const data = gh.graphql(operation, query, { ...variables, after });
    const conn = pick(data);
    if (!conn) break;
    all.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return all;
}

// A REST issue in the shape the GraphQL reads give.
function fromRest(r) {
  return {
    id: r.node_id,
    number: r.number,
    title: r.title,
    body: r.body || "",
    url: r.html_url,
    state: String(r.state).toUpperCase(),
    author: r.user ? { login: r.user.login } : null,
    labels: (r.labels || []).map((l) => (typeof l === "string" ? l : l.name)),
    pull: !!r.pull_request,
  };
}

// GraphQL refused as a whole (HTTP 403), as a cloud session's proxy does.
const graphqlRefused = (e) => e instanceof GhError && /^gh api graphql/.test(e.message) && /HTTP 403|Forbidden|GraphQL is not available/i.test(String(e.text || ""));

const REFUSED = "GitHub refuses GraphQL here (HTTP 403): reading and writing over REST; an issue cannot be pinned this way";

export function makeGitHub(gh, { rest = process.env.OFFICE_GH_REST === "1", say = () => {} } = {}) {
  let overRest = rest;
  // GraphQL's way, or REST's when GraphQL is refused (once refused, REST for the rest of the run).
  const either = (viaGraphql, viaRest) => {
    if (!overRest) {
      try {
        return viaGraphql();
      } catch (e) {
        if (!graphqlRefused(e)) throw e;
        overRest = true;
        say(REFUSED);
      }
    }
    return viaRest();
  };
  const restPages = (path, max = 50) => {
    const all = [];
    const sep = path.includes("?") ? "&" : "?";
    for (let page = 1; page <= max; page += 1) {
      const batch = gh.api(`${path}${sep}per_page=100&page=${page}`) || [];
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  };
  const restComments = (repo, number, sinceIso) =>
    restPages(`repos/${repo}/issues/${number}/comments${sinceIso ? `?since=${encodeURIComponent(sinceIso)}` : ""}`).map((c) => ({
      id: c.node_id || null,
      databaseId: c.id != null ? c.id : null,
      author: c.user ? { login: c.user.login } : null,
      authorAssociation: c.author_association || null,
      body: c.body || "",
      createdAt: c.created_at,
      url: c.html_url,
    }));
  const restReactions = (repo, databaseId) => (gh.api(`repos/${repo}/issues/comments/${databaseId}/reactions?per_page=100`) || []).map((r) => ({ content: REACTIONS[r.content] || String(r.content).toUpperCase(), user: r.user ? { login: r.user.login } : null }));
  const repoOfUrl = (u, home) => {
    const m = String(u || "").match(/\/repos\/([^/]+\/[^/]+)$/);
    return m ? m[1] : home;
  };
  // One REST issue with its comments (and the reactions of its `after` comments), its label
  // history and its «blocked by», as the bulk read gives them.
  const restNode = (repo, i) => {
    const comments = restComments(repo, i.number);
    for (const c of comments) if (/^\s*after\b/i.test(c.body) && c.databaseId != null) c.reactions = { nodes: restReactions(repo, c.databaseId) };
    const timeline = restPages(`repos/${repo}/issues/${i.number}/timeline`)
      .filter((e) => (e.event === "labeled" || e.event === "unlabeled") && e.label)
      .map((e) => ({ __typename: e.event === "labeled" ? "LabeledEvent" : "UnlabeledEvent", createdAt: e.created_at, actor: e.actor ? { login: e.actor.login } : null, label: { name: e.label.name } }));
    let blockers = [];
    try {
      blockers = restPages(`repos/${repo}/issues/${i.number}/dependencies/blocked_by`).map((b) => ({ id: b.node_id, number: b.number, state: String(b.state).toUpperCase(), url: b.html_url, repository: { nameWithOwner: repoOfUrl(b.repository_url, repo) } }));
    } catch (e) {
      if (!(e instanceof GhError && e.notFound)) throw e;
    }
    // REST counts the open blockers apart: those it counts and does not list are ones gh cannot read.
    const summary = i.issue_dependencies_summary;
    const hidden = summary && typeof summary.blocked_by === "number" ? Math.max(0, summary.blocked_by - blockers.filter((b) => b.state === "OPEN").length) : 0;
    return {
      id: i.node_id,
      number: i.number,
      title: i.title,
      body: i.body || "",
      url: i.html_url,
      createdAt: i.created_at,
      closedAt: i.closed_at || null,
      state: String(i.state).toUpperCase(),
      author: i.user ? { login: i.user.login } : null,
      authorAssociation: i.author_association || "NONE",
      assignees: { nodes: (i.assignees || []).map((a) => ({ login: a.login })) },
      labels: { nodes: (i.labels || []).map((l) => ({ name: typeof l === "string" ? l : l.name })) },
      milestone: i.milestone ? { number: i.milestone.number, title: i.milestone.title, dueOn: i.milestone.due_on, description: i.milestone.description || "" } : null,
      blockedBy: { nodes: blockers },
      issueDependenciesSummary: { totalBlockedBy: blockers.length + hidden },
      comments: { totalCount: comments.length, nodes: comments },
      timelineItems: { nodes: timeline },
    };
  };
  const restIssues = (repo, query) => restPages(`repos/${repo}/issues?${query}`).filter((i) => !i.pull_request);

  return {
    overRest: () => overRest,

    // The login gh writes as. GraphQL first: it also names an App's installation token, where REST
    // `user` answers 403; REST when GraphQL is refused (a cloud session's proxy).
    viewer() {
      try {
        if (!overRest) return gh.graphql("ClerkViewer", Q_VIEWER).viewer.login;
      } catch (e) {
        let login = null;
        try {
          const u = gh.api("user");
          login = u && u.login;
        } catch {
          // REST cannot say either: the first refusal is the one to report
        }
        if (login) {
          if (graphqlRefused(e)) {
            overRest = true;
            say(REFUSED);
          }
          return login;
        }
        throw e;
      }
      return gh.api("user").login;
    },

    // Every open issue with the label `office` (or, in a life repository, every open issue), and
    // the repository's owner.
    openIssues(repo, { life = false } = {}) {
      return either(
        () => {
          let owner = null;
          const nodes = pages(gh, "ClerkOpenIssues", Q_OPEN, { ...split(repo), labels: life ? null : ["office"] }, (d) => {
            if (!d.repository) return null;
            owner = d.repository.owner.login;
            return d.repository.issues;
          });
          return { owner: owner || split(repo).owner, nodes };
        },
        () => ({ owner: split(repo).owner, nodes: restIssues(repo, `state=open${life ? "" : "&labels=office"}`).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((i) => restNode(repo, i)) }),
      );
    },

    closedSince(repo, sinceIso, { life = false } = {}) {
      return either(
        () => pages(gh, "ClerkClosedSince", Q_CLOSED, { ...split(repo), since: sinceIso, labels: life ? null : ["office"] }, (d) => d.repository && d.repository.issues),
        () => restIssues(repo, `state=closed&since=${encodeURIComponent(sinceIso)}${life ? "" : "&labels=office"}`).map((i) => restNode(repo, i)),
      );
    },

    // The people who may write in the repository. `logins` is null when GitHub will not say
    // (the caller then falls back on each issue's author association, and says why).
    collaborators(repo) {
      try {
        const nodes = either(
          () => pages(gh, "ClerkCollaborators", Q_COLLABORATORS, split(repo), (d) => d.repository && d.repository.collaborators),
          () => restPages(`repos/${repo}/collaborators?affiliation=all`),
        );
        return { logins: new Set(nodes.map((n) => n.login.toLowerCase())), why: null };
      } catch (e) {
        return { logins: null, why: e.message };
      }
    },

    // The pinned issues; over REST, none can be listed (the clerk then finds its own by number).
    pinned(repo) {
      return either(
        () => {
          const d = gh.graphql("ClerkPinned", Q_PINNED, split(repo));
          return (d.repository ? d.repository.pinnedIssues.nodes : []).map((n) => n.issue);
        },
        () => [],
      );
    },

    // The newest issues first (an account's own, or everybody's with no login); stops at the first that
    // `found` takes. Over REST only an account's own: everybody's would cost a request a hundred issues.
    findOwn(repo, login, found, max = 10) {
      return either(
        () => {
          let after = null;
          for (let i = 0; i < max; i += 1) {
            const d = gh.graphql("ClerkOwnIssues", Q_OWN, { ...split(repo), login, after });
            const conn = d.repository && d.repository.issues;
            if (!conn) return null;
            const hit = conn.nodes.find(found);
            if (hit) return hit;
            if (!conn.pageInfo.hasNextPage) return null;
            after = conn.pageInfo.endCursor;
          }
          return null;
        },
        () => (login ? restIssues(repo, `creator=${encodeURIComponent(login)}&state=all&sort=created&direction=desc`).map(fromRest).find(found) || null : null),
      );
    },

    // One issue by its own number; null when there is none (or it is a pull request).
    issue(repo, number) {
      try {
        const r = fromRest(gh.api(`repos/${repo}/issues/${number}`));
        return r.pull ? null : r;
      } catch (e) {
        if (e instanceof GhError && e.notFound) return null;
        throw e;
      }
    },

    pin(id) {
      either(
        () => gh.graphql("ClerkPin", M_PIN, { id }),
        () => {
          throw new ClerkError("pinning needs GraphQL, which GitHub refuses here");
        },
      );
    },

    createIssue(repo, title, body, labels) {
      return fromRest(gh.api(`repos/${repo}/issues`, { method: "POST", body: labels && labels.length ? { title, body, labels } : { title, body } }));
    },

    // «blocked by»: the task waits for the blocker. Each is { id, repo, number }.
    block(task, blocker) {
      either(
        () => gh.graphql("ClerkBlock", M_BLOCK, { issue: task.id, blocker: blocker.id }),
        () => {
          const b = gh.api(`repos/${blocker.repo}/issues/${blocker.number}`);
          gh.api(`repos/${task.repo}/issues/${task.number}/dependencies/blocked_by`, { method: "POST", body: { issue_id: b.id } });
        },
      );
    },

    // A reaction on a comment ({ id, databaseId, repo }): THUMBS_UP (done) or CONFUSED (refused).
    react(comment, content) {
      either(
        () => gh.graphql("ClerkReact", M_REACT, { subject: comment.id, content }),
        () => gh.api(`repos/${comment.repo}/issues/comments/${comment.databaseId}/reactions`, { method: "POST", body: { content: content === "THUMBS_UP" ? "+1" : "confused" } }),
      );
    },

    setBody(repo, number, body) {
      gh.api(`repos/${repo}/issues/${number}`, { method: "PATCH", body: { body } });
    },

    reopen(repo, number) {
      gh.api(`repos/${repo}/issues/${number}`, { method: "PATCH", body: { state: "open" } });
    },

    addLabels(repo, number, labels) {
      gh.api(`repos/${repo}/issues/${number}/labels`, { method: "POST", body: { labels } });
    },

    removeLabel(repo, number, label) {
      try {
        gh.api(`repos/${repo}/issues/${number}/labels/${encodeURIComponent(label)}`, { method: "DELETE" });
      } catch (e) {
        if (!(e instanceof GhError && e.notFound)) throw e; // already gone: the same result
      }
    },

    comment(repo, number, body) {
      gh.api(`repos/${repo}/issues/${number}/comments`, { method: "POST", body: { body } });
    },

    // Every comment of an issue (or those changed since a moment), oldest first, in GraphQL's shape
    // (with no reactions: `reactions` reads those of one comment).
    comments(repo, number, sinceIso) {
      return restComments(repo, number, sinceIso);
    },

    // The reactions on one comment, in GraphQL's shape ({ content: "THUMBS_UP" | "CONFUSED" | …, user }).
    reactions(repo, databaseId) {
      return restReactions(repo, databaseId);
    },

    // The repository's tags, newest pages first as GitHub gives them: [{ name, sha }].
    tags(repo) {
      return restPages(`repos/${repo}/tags`, 10).map((t) => ({ name: t.name, sha: t.commit && t.commit.sha }));
    },

    // When a commit was made (its committer's date).
    commitDate(repo, sha) {
      const c = gh.api(`repos/${repo}/commits/${sha}`);
      return c && c.commit && c.commit.committer ? c.commit.committer.date : null;
    },

    // The office's work already begun: open pull requests and branches, each with the branch's name.
    begun(repo) {
      const pulls = restPages(`repos/${repo}/pulls?state=open`).map((p) => ({ branch: p.head.ref, pull: p.number }));
      const refs = ["sketch", "build", "fix", "found", "clean"].flatMap((k) => restPages(`repos/${repo}/git/matching-refs/heads/${k}/`)).map((r) => ({ branch: r.ref.replace(/^refs\/heads\//, ""), pull: null }));
      return [...pulls, ...refs];
    },

    // A text file of the repository at a branch; null when it is not there.
    file(repo, branch, path) {
      try {
        const f = gh.api(`repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`);
        return f && f.type === "file" ? Buffer.from(f.content || "", "base64").toString("utf8") : null;
      } catch (e) {
        if (e instanceof GhError && e.notFound) return null;
        throw e;
      }
    },

    labels(repo) {
      return restPages(`repos/${repo}/labels`, 20).map((l) => ({ name: l.name, color: String(l.color || "").toLowerCase(), description: l.description || "" }));
    },

    createLabel(repo, label) {
      gh.api(`repos/${repo}/labels`, { method: "POST", body: { name: label.name, color: label.color, description: label.description } });
    },
  };
}
