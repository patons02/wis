import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { parse, stringify } from "yaml";
function fixture(t, type = "feature") {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "wis-test-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.cpSync("examples/order-service", cwd, {
    recursive: true,
    filter: (p) => !p.endsWith("/.wis"),
  });
  const file = (p) => path.join(cwd, p);
  fs.writeFileSync(file(".gitignore"), ".wis/\n");
  const item = file(".engineering/work-items/ENG-142/work-item.yaml");
  const doc = parse(fs.readFileSync(item, "utf8"));
  doc.spec.type = type;
  if (type === "bug")
    doc.spec.reproduction = {
      steps: ["Retry"],
      expected: "one",
      observed: "two",
      regressionCheck: "retry",
    };
  if (type === "refactor")
    doc.spec.invariants = [
      { description: "Replay returns original", check: "retry" },
    ];
  fs.writeFileSync(item, stringify(doc));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        ...args,
      ],
      { cwd, encoding: "utf8" },
    ).trim();
  git("init", "-q");
  function commit() {
    git("add", ".");
    git("commit", "-qm", "fixture", "--allow-empty");
    return git("rev-parse", "HEAD");
  }
  const cli = (op, base, head, status = 0) => {
    const r = spawnSync(
      process.execPath,
      [
        path.resolve("dist/cli/index.js"),
        op,
        "ENG-142",
        "--json",
        "--base",
        base,
        ...(head ? ["--head", head] : []),
      ],
      { cwd, encoding: "utf8" },
    );
    assert.equal(r.status, status, r.stdout + r.stderr);
    return JSON.parse(r.stdout);
  };
  const fix = () =>
    fs.copyFileSync("tests/fixed.mjs", file("src/orders/service.mjs"));
  return { file, git, commit, cli, fix };
}
test("proof requires an actual regression, evidence binds both commits", (t) => {
  const { commit, fix, cli, file } = fixture(t, "bug");
  const base = commit();
  fix();
  const head = commit();
  fs.writeFileSync(file("src/orders/service.mjs"), "invalid working tree");
  const r = cli("verify", base, head);
  assert.equal(r.verdict, "passed");
  assert.equal(r.baseline.find((c) => c.id === "retry").reason, "assertion");
  assert.equal(cli("evidence", base, head).headSha, head);
  assert.equal(cli("evidence", base, commit(), 1).errors[0].code, "WIS012");
  assert.equal(cli("verify", head, head, 3).verdict, "inconclusive");
});
test("crash cannot prove a bug", (t) => {
  const { commit, fix, cli, file } = fixture(t, "bug");
  fs.writeFileSync(file("src/orders/service.mjs"), "throw new Error()");
  const base = commit();
  fix();
  assert.equal(cli("verify", base, commit(), 3).verdict, "inconclusive");
});
test("refactor requires passing invariants on both sides", (t) => {
  const { commit, fix, cli } = fixture(t, "refactor");
  const broken = commit();
  fix();
  const good = commit();
  assert.equal(cli("verify", broken, good, 1).verdict, "failed");
  assert.equal(cli("verify", good, commit()).verdict, "passed");
});
test("scope includes untracked, staged and unstaged paths, moves and protected deletions", (t) => {
  const { commit, file, cli, git } = fixture(t);
  const base = commit();
  fs.writeFileSync(file("src/orders/.new"), "a");
  git("add", "src/orders/.new");
  fs.writeFileSync(file("src/orders/.other"), "a");
  fs.appendFileSync(file("src/orders/service.mjs"), "\n");
  assert.equal(cli("scope", base).changed.length, 3);
  fs.renameSync(file("src/orders/service.mjs"), file("moved.mjs"));
  fs.unlinkSync(file(".engineering/team.yaml"));
  const err = cli("scope", base, commit(), 2).errors[0];
  assert.equal(err.code, "WIS006");
  assert.match(err.message, /team.yaml.*moved.mjs/);
});
test("blocked mixed change and symlinks", (t) => {
  const { commit, file, cli, fix } = fixture(t);
  const base = commit();
  fix();
  fs.symlinkSync("service.mjs", file("src/orders/link"));
  assert.equal(cli("scope", base, commit(), 2).errors[0].code, "WIS006");
  fs.unlinkSync(file("src/orders/link"));
  fs.appendFileSync(file("test/unit.test.mjs"), "\n");
  assert.equal(cli("verify", base, commit(), 2).errors[0].code, "WIS006");
});
