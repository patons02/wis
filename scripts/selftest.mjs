import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const wis = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ["dist/cli/index.js", ...args, "--json"], {
      encoding: "utf8",
    }),
  );
const args = process.argv.slice(2);
const current = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const [base, head] = args.length ? args : [current, current];
if (!base || !head)
  throw Error(
    "Usage: npm run selftest -- BASE_SHA HEAD_SHA (WIS-1 contract and implementation commits)",
  );
const refs = ["--base", base, "--head", head];
const result = wis("verify", "WIS-1", ...refs);
if (args.length)
  assert.equal(
    result.baseline.find((c) => c.id === "doctor").reason,
    "assertion",
  );
assert.equal(result.candidate.find((c) => c.id === "doctor").outcome, "passed");
assert.equal(result.scope, "passed");
assert.equal(result.verdict, "passed");
assert.deepEqual(wis("evidence", "WIS-1", ...refs), result);
console.log(
  "WIS-1: clean snapshots compiled, candidate passed, scope and evidence verified.",
);
