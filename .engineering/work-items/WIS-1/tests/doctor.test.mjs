import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
function doctor(cwd) {
  return spawnSync(
    process.execPath,
    [resolve("dist/cli/index.js"), "doctor", "--json"],
    { cwd, encoding: "utf8" },
  );
}
test("doctor checks the WIS checkout without a provider", () => {
  const r = doctor(process.cwd());
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const { checks } = JSON.parse(r.stdout);
  for (const id of ["node", "profiles", "typescript"])
    assert.equal(checks.find((c) => c.id === id)?.ok, true);
  for (const id of ["git", "opencode"])
    assert.ok(checks.some((c) => c.id === id));
});
test("reports missing profiles by name", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "wis-doctor-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  mkdirSync(join(cwd, ".engineering"));
  const r = doctor(cwd);
  assert.equal(r.status, 1, r.stderr);
  assert.equal(
    JSON.parse(r.stdout).checks.find((c) => c.id === "profiles").ok,
    false,
  );
});
