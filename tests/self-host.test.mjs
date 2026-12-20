import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";
const run = (cwd, ...args) =>
  spawnSync(
    process.execPath,
    [path.resolve("dist/cli/index.js"), ...args, "--json"],
    { cwd, encoding: "utf8" },
  );
test("tracked work items validate and resolve in this checkout", () => {
  const items = JSON.parse(run(".", "list").stdout);
  for (const key of ["WIS-1", "WIS-2"]) {
    assert.ok(items.some((item) => item.key === key));
    const res = run(".", "resolve", key);
    assert.equal(res.status, 0, res.stdout);
    assert.equal(JSON.parse(res.stdout).repo.build, "wis-typescript");
  }
});
test("namespaced OpenCode entry points use explicit roles and no prompt shell expansion", () => {
  for (const name of [
    "start",
    "import",
    "refine",
    "spec",
    "challenge",
    "implement",
    "review",
    "verify",
  ]) {
    const raw = fs.readFileSync(
      ".opencode/commands/wis-" + name + ".md",
      "utf8",
    );
    assert.equal(
      parse(raw.split("---")[1]).agent,
      ["refine", "challenge", "review"].includes(name) ? "plan" : "build",
    );
    assert.ok(!raw.includes("!`"));
    if (name !== "start") assert.ok(raw.includes("$ARGUMENTS"));
  }
});
test("scaffold is incomplete and cannot replace an existing ticket", (t) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), "wis-author-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, ".engineering"));
  assert.equal(run(root, "scaffold", "DEV-1").status, 0);
  assert.equal(run(root, "validate", "DEV-1").status, 2);
  assert.equal(run(root, "scaffold", "DEV-1").status, 2);
  assert.equal(run(root, "scaffold", "../DEV-2").status, 2);
});
test("status distinguishes missing, failed and stale evidence", (t) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), "wis-evidence-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync("examples/order-service", root, {
    recursive: true,
    filter: (p) => !p.endsWith("/.wis"),
  });
  const status = () => JSON.parse(run(root, "status", "ENG-142").stdout).status;
  assert.equal(status(), "unverified");
  assert.equal(run(root, "verify", "ENG-142").status, 1);
  assert.equal(status(), "failed");
  fs.appendFileSync(path.join(root, "src/orders/service.mjs"), "\n");
  assert.equal(status(), "stale");
});
