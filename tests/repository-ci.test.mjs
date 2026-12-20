import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import rules from "../ci/danger/rules.cjs";

const review = (changes) =>
  rules.review({ added: [], modified: [], deleted: [], body: "", ...changes });

test("review allows a feature covered by a previously committed contract", () => {
  const result = review({
    modified: ["src/cli/index.ts"],
    body: "Implement show\r\nWork-Item: WIS-2\r\n",
  });
  assert.deepEqual(result, { warnings: [], failures: [] });
});

test("review flags ambiguous markers, missing coverage and mixed changes", () => {
  for (const body of ["", "Work-Item: BAD", "Work-Item: A-1\nWork-Item: B-1"]) {
    const result = review({ modified: ["src/cli/index.ts"], body });
    assert.equal(result.warnings.length, 2);
    assert.equal(result.failures.length, 0);
  }
  const mixed = review({
    added: [".engineering/work-items/WIS-2/work-item.yaml", "src/cli/show.ts"],
    body: "Work-Item: WIS-2",
  });
  assert.match(mixed.warnings[0], /separately/);
});

test("review distinguishes local ticket data from cleanup and documentation", () => {
  const file = ".wis/ENG-142/snapshot.json";
  for (const changes of [{ added: [file] }, { modified: ["sample/" + file] }]) {
    const result = review(changes);
    assert.equal(result.failures.length, 1);
    assert.ok(!result.failures[0].includes("ENG-142"));
  }
  assert.deepEqual(review({ deleted: [file], modified: ["README.md"] }), {
    warnings: [],
    failures: [],
  });
});

test("policy and schema changes prompt targeted review", () => {
  assert.equal(review({ modified: ["ci/verify.mjs"] }).warnings.length, 1);
  assert.equal(review({ added: ["schemas/result.schema.json"] }).warnings.length, 1);
  assert.equal(review({ added: ["schemas/a.json", "docs/a.md"] }).warnings.length, 0);
});

test("CI uses read-only jobs, pinned actions and PR-only Danger", () => {
  const workflow = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(workflow.on.push.branches, ["main"]);
  assert.ok(workflow.on.pull_request.types.includes("edited"));
  assert.ok(!("pull_request_target" in workflow.on));
  assert.equal(workflow.jobs.danger.if, "github.event_name == 'pull_request'");
  for (const job of Object.values(workflow.jobs)) {
    assert.ok(!job.permissions);
    for (const step of job.steps) {
      if (step.uses) assert.match(step.uses, /@[a-f0-9]{40}$/);
      if (step.uses?.startsWith("actions/checkout"))
        assert.equal(step.with["persist-credentials"], false);
      assert.doesNotMatch(step.run ?? "", /\$\{\{/);
    }
  }
  const commands = workflow.jobs.tests.steps.map((step) => step.run);
  for (const command of ["npm run typecheck", "npm test", "npm run selftest"])
    assert.ok(commands.includes(command));
  assert.match(workflow.jobs.danger.steps.at(-1).run, /--text-only --failOnErrors/);
});
