import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";
function setup(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "wis-init-"));
  t.after(() => fs.rmSync(cwd, { force: true, recursive: true }));
  return {
    cwd,
    init: (status = 0) => {
      const r = spawnSync(
        process.execPath,
        [path.resolve("dist/cli/index.js"), "init", "--json"],
        { cwd, encoding: "utf8" },
      );
      assert.equal(r.status, status, r.stdout + r.stderr);
      return JSON.parse(r.stdout);
    },
  };
}
test("init installs commands once, preserves edits and reports conflicts", (t) => {
  const { cwd, init } = setup(t);
  assert.equal(init().created.length, 7);
  assert.equal(init().preserved.length, 7);
  const commands = path.join(cwd, ".opencode/commands");
  for (const name of ["challenge", "refine", "spec", "implement", "verify"]) {
    const raw = fs.readFileSync(path.join(commands, name + ".md"), "utf8");
    const meta = parse(raw.split("---")[1]);
    assert.equal(meta.agent, name === "implement" ? "build" : "plan");
    assert.match(raw, /\$ARGUMENTS/);
    assert.ok(!raw.includes("!`"));
  }
  fs.writeFileSync(path.join(commands, "spec.md"), "custom");
  fs.unlinkSync(path.join(commands, "verify.md"));
  const r = init(1);
  assert.deepEqual(r.conflicts, [".opencode/commands/spec.md"]);
  assert.deepEqual(r.created, [".opencode/commands/verify.md"]);
  assert.equal(
    fs.readFileSync(path.join(commands, "spec.md"), "utf8"),
    "custom",
  );
});
test("init refuses symlink directories", (t) => {
  const { cwd, init } = setup(t);
  fs.symlinkSync(cwd, path.join(cwd, ".engineering"));
  assert.equal(init(2).errors[0].code, "WIS006");
});
