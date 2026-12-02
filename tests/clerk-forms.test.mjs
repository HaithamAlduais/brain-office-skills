// the life repository's issue form, and an issue written with it as GitHub writes one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LINES, order } from "../skills/brain/clerk/order.mjs";

const form = readFileSync(new URL("../skills/brain/clerk/forms/task.yml", import.meta.url), "utf8");
const labels = [...form.matchAll(/^\s+label: (.+)$/gm)].map((m) => m[1].trim());

test("each box of the form is a line the clerk reads, spelled the same, and none is required", () => {
  assert.deepEqual(labels, ["Minutes", "Start", "Deadline", "Per day", "Repeat", "From", "Until", "Follow-up"]);
  for (const l of labels) assert.ok(LINES.includes(l), l);
  assert.doesNotMatch(form, /required: true/);
  assert.doesNotMatch(form, /^labels:/m, "a life repository's task needs no label");
});

test("an issue written with the form is read: the boxes typed in count, the ones left empty do not", () => {
  const box = (label, value) => `### ${label}\n\n${value || "_No response_"}`;
  const body = labels.map((l) => box(l, { Minutes: "45", Deadline: "2026-12-10", Repeat: "mon wed", From: "2026-12-07" }[l])).join("\n\n");
  const settings = { timezone: "UTC", repos: [{ repo: "owner/life", kind: "life", budgets: { total: { "*": 120 } } }] };
  const one = (extra) => order([{ repo: "owner/life", number: 1, title: "Water the plants", body, createdAt: "2026-12-01T08:00:00Z", labels: [], ...extra }], settings, "2026-12-07", "07:00").tasks[0];
  const t = one({});
  assert.deepEqual([t.minutes, t.inputs.deadline, t.inputs.start, t.inputs.perDay, t.notRead], [45, "2026-12-10", null, null, []]);
  const r = one({ labels: ["repeat"], body: body.replace("### Deadline\n\n2026-12-10", "### Deadline\n\n_No response_") });
  assert.deepEqual(r.inputs.repeat, { days: ["mon", "wed"], from: "2026-12-07", until: null, ok: true });
  assert.equal(r.reason, "repeats mon wed; next 12-07 45");
});
