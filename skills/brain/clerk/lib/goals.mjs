// The goals of brain/goals.md in their fixed form (folder.md, 2), and which one an order serves. Looked up,
// never guessed: the goal whose `Milestones:` names the order's milestone; else the `Serves:` line of its
// sketch; else that line of the issue's own text; else none.
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

export function parseGoals(text) {
  const goals = [];
  for (const part of String(text || "").replace(/\r/g, "").split(/^## /m).slice(1)) {
    const [head, ...rest] = part.split("\n");
    const line = (name) => (rest.find((l) => l.startsWith(`${name}:`)) || "").slice(name.length + 1).trim();
    const heading = head.trim();
    if (!heading) continue;
    goals.push({ heading, metWhen: line("Met when"), milestones: line("Milestones").split(",").map((s) => s.trim()).filter(Boolean) });
  }
  return goals;
}

const servesLine = (text) => (String(text || "").match(/^Serves:[ \t]*(.+?)[ \t]*\r?$/m) || [])[1] || null;

// The goal's heading, or null. `read(path)` gives a file of the test branch, or null.
export function goalOf(order, goals, read) {
  const byMilestone = order.milestone && goals.find((g) => g.milestones.some((m) => same(m, order.milestone)));
  if (byMilestone) return byMilestone.heading;
  const folder = `brain/orders/${order.number}`;
  const serves = servesLine(read(`${folder}/sketch.md`) || read(`${folder}/v1/sketch.md`)) || servesLine(order.body);
  const named = serves && goals.find((g) => same(g.heading, serves));
  return named ? named.heading : null;
}
