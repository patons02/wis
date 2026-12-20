import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  cpSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse, stringify } from "yaml";
import { resolve as plan } from "../dist/core/contract.js";
import { run, parseTap } from "../dist/adapters/node.js";

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "wis-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync("examples/order-service", root, {
    recursive: true,
    filter: (p) => !p.endsWith("/.wis"),
  });
  const file = join(root, ".engineering/work-items/ENG-142/work-item.yaml");
  const item = parse(readFileSync(file, "utf8"));
  return { root, file, item };
}
for (const [name, code, edit] of [
  ["coverage", "WIS001", (s) => s.acceptance.pop()],
  ["duplicate", "WIS007", (s) => (s.requirements[1].id = "REQ-001")],
  ["runner", "WIS004", (s) => (s.verification.checks[0].runner = "shell")],
  ["path traversal", "WIS006", (s) => (s.fixtures[0].path = "../outside")],
  [
    "unsupported version",
    "WIS009",
    (_, i) => (i.apiVersion = "engineering/v9"),
  ],
  ["missing reproduction", "WIS009", (s) => (s.type = "bug")],
  ["missing invariant", "WIS009", (s) => (s.type = "refactor")],
  ["unknown check", "WIS002", (s) => (s.acceptance[0].check = "other")],
  ["policy override", "WIS009", (s) => (s.verification.command = "true")],
  ["missing fixture", "WIS003", (s) => (s.fixtures[0].path = "missing.json")],
]) {
  test(name, (t) => {
    const { root, file, item } = setup(t);
    edit(item.spec, item);
    writeFileSync(file, stringify(item));
    assert.throws(() => plan(root, "ENG-142"), { code });
  });
}
test("reject symlinks", (t) => {
  const { root, file, item } = setup(t);
  symlinkSync(file, join(root, "linked"));
  item.spec.context = { references: ["linked"] };
  writeFileSync(file, stringify(item));
  assert.throws(() => plan(root, "ENG-142"), { code: "WIS006" });
});
test("resolve from a nested directory", (t) => {
  const { root } = setup(t);
  const r = spawnSync(
    process.execPath,
    [resolve("dist/cli/index.js"), "resolve", "ENG-142", "--json"],
    { cwd: join(root, "src"), encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stdout);
  assert.deepEqual(
    JSON.parse(r.stdout).jobs.map((j) => j.origin),
    ["item", "item", "team"],
  );
});
test("malformed or missing TAP never passes", () => {
  for (const input of [
    "junk",
    "1..0\n",
    "ok 1\n",
    "ok 1\n1..2\n",
    "junk\nok 1\n1..1\n",
  ])
    assert.notEqual(parseTap(input).outcome, "passed");
});
for (const [name, body, result] of [
  ["empty", "", "error"],
  ["skip", "test.skip('skip',()=>{})", "error"],
  ["todo", "test.todo('todo')", "error"],
  ["timeout", "setInterval(()=>{},1000)", "error"],
  [
    "nested",
    "describe('suite',()=>{test('one',()=>{});test('two',()=>{})})",
    "passed",
  ],
]) {
  test(name, async (t) => {
    const { root } = setup(t);
    writeFileSync(
      join(root, "sample.test.mjs"),
      "import {test,describe} from 'node:test';" + body,
    );
    const check = await run(
      root,
      "sample",
      ["sample.test.mjs"],
      name === "timeout" ? 0.4 : 5,
    );
    assert.equal(check.outcome, result, JSON.stringify(check));
    if (name === "nested") assert.equal(check.tests, 2);
    if (name === "timeout") assert.equal(check.reason, "Timeout");
  });
}
test("offline demo", () => {
  const r = spawnSync(process.execPath, ["tests/demo.mjs"], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
});
