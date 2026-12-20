import test from "node:test";
import assert from "node:assert/strict";
import { ticket, classify, evaluate } from "../ci/verify.mjs";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const body = "Work-Item: ENG-142";
test("reject malformed, missing and duplicate markers", () => {
  for (const value of [
    "",
    body + "\n" + body,
    body + " extra",
    body + "\n work-item: ENG-2",
  ])
    assert.throws(() => ticket(value));
  assert.equal(ticket("Text\r\n" + body), "ENG-142");
});
test("classify only single-key contracts separately", () => {
  const input = ".engineering/work-items/ENG-142/tests/retry.test.mjs";
  assert.equal(classify([input], "ENG-142"), "contract");
  for (const files of [
    [],
    [input, "src/orders/service.mjs"],
    [".github/workflows/change.yml"],
  ])
    assert.throws(() => classify(files, "ENG-143"));
});
test("simulate GitHub-linked contract, failure, fix, stale base and protected edit", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wis-ci-"));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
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
      { cwd: root, encoding: "utf8" },
    ).trim();
  const snapshot = () => {
    git("add", ".");
    git("commit", "-qm", "step");
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  fs.cpSync("examples/order-service", root, {
    recursive: true,
    filter: (p) => !p.endsWith("/.wis"),
  });
  fs.writeFileSync(path.join(root, ".gitignore"), ".wis/\n");
  const start = snapshot();
  // CI validates reviewed GitHub metadata entirely offline.
  const contract = path.join(
    root,
    ".engineering/work-items/ENG-142/work-item.yaml",
  );
  const yaml = fs
    .readFileSync(contract, "utf8")
    .replace(
      "metadata:",
      "metadata:\n  githubIssue: example/service#42\n  githubDigest: sha256:" +
        "a".repeat(64),
    );
  fs.writeFileSync(contract, yaml);
  const target = path.join(
    root,
    ".engineering/work-items/ENG-142/tests/retry.test.mjs",
  );
  fs.appendFileSync(target, "\n");
  const base = snapshot();
  assert.equal((await evaluate(root, body, start, base)).verdict, "validated");
  const src = path.join(root, "src/orders/service.mjs");
  fs.appendFileSync(src, "\n");
  const fail = snapshot();
  assert.equal((await evaluate(root, body, base, fail)).verdict, "failed");
  fs.copyFileSync("tests/fixed.mjs", src);
  const pass = snapshot();
  assert.equal((await evaluate(root, body, base, pass)).verdict, "passed");
  await assert.rejects(evaluate(root, body, base, fail), /checkout/);
  fs.appendFileSync(target, "\n");
  await assert.rejects(evaluate(root, body, base, snapshot()), /Mixed/);
});
