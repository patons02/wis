import { cpSync, copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = mkdtempSync(join(tmpdir(), "wis-"));
function cli(op, expected) {
  const r = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL("../dist/cli/index.js", import.meta.url)),
      op,
      "ENG-142",
      "--json",
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, expected, r.stdout + r.stderr);
  return JSON.parse(r.stdout);
}
try {
  cpSync(new URL("../examples/order-service/", import.meta.url), root, {
    recursive: true,
    filter: (p) => !p.endsWith("/.wis"),
  });
  cli("validate", 0);
  const before = cli("verify", 1);
  assert.deepEqual(
    before.candidate.map((c) => c.outcome),
    ["failed", "failed", "passed"],
  );
  console.log(
    "Baseline: retry and conflict failed as expected. Independent keys passed.",
  );
  copyFileSync(
    new URL("./fixed.mjs", import.meta.url),
    join(root, "src/orders/service.mjs"),
  );
  assert.equal(cli("evidence", 1).errors[0].code, "WIS012");
  const after = cli("verify", 0);
  assert.equal(after.verdict, "passed");
  assert.deepEqual(cli("evidence", 0), after);
  console.log(
    "Fixed: all three checks passed. Evidence refreshed and verified locally.",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
