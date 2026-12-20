import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
const read = (file) => parse(readFileSync(file, "utf8"));
test("caller uses immutable revision and reruns on body changes", () => {
  const caller = read("templates/github/wis.yml");
  assert.ok(caller.on.pull_request.types.includes("edited"));
  assert.match(
    caller.jobs.wis.uses,
    /^patons02\/wis\/\.github\/workflows\/wis-verify\.yml@(?:[0-9a-f]{40}|[0-9a-f]{64})$/,
  );
  assert.deepEqual(caller.permissions, { contents: "read" });
});
test("workflow has read-only access, pinned actions and mandatory reporting", () => {
  const wf = read(".github/workflows/wis-verify.yml");
  assert.deepEqual(Object.keys(wf.on), ["workflow_call"]);
  assert.deepEqual(wf.permissions, { contents: "read" });
  const steps = wf.jobs.verify.steps;
  for (const step of steps) {
    if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/);
    if (step.uses?.startsWith("actions/checkout"))
      assert.equal(step.with["persist-credentials"], false);
    assert.doesNotMatch(step.run ?? "", /\$\{\{|cd candidate/);
  }
  assert.equal(
    steps.find((s) => s.id === "report").with["if-no-files-found"],
    "error",
  );
  assert.equal(steps.at(-1).if, "always()");
  assert.match(steps.at(-1).run, /REPORT/);
});
