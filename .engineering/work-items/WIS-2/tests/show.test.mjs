import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
function show(...args) {
  return spawnSync(process.execPath, ["dist/cli/index.js", "show", ...args], {
    encoding: "utf8",
  });
}
for (const [id, title] of [
  ["WIS-1", "Diagnose the local WIS development environment"],
  ["WIS-2", "Show a compact work item summary"],
]) {
  test("summary for " + id, () => {
    const r = show(id, "--json");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {
      id,
      title,
      type: "feature",
      criteria: ["AC-001"],
    });
    const human = show(id);
    assert.equal(human.status, 0);
    assert.ok(human.stdout.includes(id) && human.stdout.includes(title));
  });
}
test("missing ticket", () => {
  const r = show("MISSING-999", "--json");
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).errors[0].code, "WIS003");
});
