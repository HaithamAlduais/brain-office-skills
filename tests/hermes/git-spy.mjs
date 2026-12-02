// git as the dispatcher calls it, for its tests: each call's token (GH_TOKEN of its environment) and arguments are kept,
// one JSON line each, in GIT_SPY; then the real git runs them.
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
appendFileSync(process.env.GIT_SPY, `${JSON.stringify({ token: process.env.GH_TOKEN ?? null, args })}\n`);
const r = spawnSync("git", args, { stdio: "inherit" });
process.exit(r.status ?? 1);
