import { buildSnapshot } from "./build.js";
import { randomUUID } from "node:crypto";
import { validate } from "../core/contract.js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { minimatch } from "minimatch";
import { Invalid, resolve, safe } from "../core/contract.js";
import { run, type Check } from "./node.js";

function git(root: string, ...args: string[]) {
  return execFileSync("git", ["--no-replace-objects", "-C", root, ...args], {
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}
function names(root: string, ...args: string[]) {
  return new TextDecoder("utf8", { fatal: true })
    .decode(git(root, ...args))
    .split("\0")
    .filter(Boolean);
}
function commit(root: string, sha: string) {
  if (
    !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(sha) ||
    git(root, "cat-file", "-t", sha).toString().trim() !== "commit"
  )
    throw new Invalid("WIS009", "Expected full commit SHA");
  return git(root, "rev-parse", sha + "^{tree}")
    .toString()
    .trim();
}
// Materialise only regular blobs. Checkout filters and export attributes must not alter the inputs.
function snapshot(root: string, sha: string, out: string) {
  for (const row of names(root, "ls-tree", "-rz", sha)) {
    const tab = row.indexOf("\t");
    const [mode, , oid] = row.slice(0, tab).split(" ");
    const name = row.slice(tab + 1);
    if (
      !["100644", "100755"].includes(mode) ||
      name.split("/").includes(".git")
    )
      throw new Invalid("WIS006", "Unsupported tree entry " + name);
    const file = safe(out, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, git(root, "cat-file", "blob", oid), {
      flag: "wx",
      mode: mode === "100755" ? 0o755 : 0o644,
    });
  }
}
type Plan = ReturnType<typeof resolve>;
function scope(
  root: string,
  base: string,
  head: string | undefined,
  plan: Plan,
) {
  const diff = (...refs: string[]) =>
    names(
      root,
      "diff",
      "--no-ext-diff",
      "--no-renames",
      "--name-only",
      "-z",
      ...refs,
      "--",
    );
  const changed = [
    ...new Set(
      head
        ? diff(base, head)
        : [
            ...diff("--cached", base),
            ...diff(),
            ...names(root, "ls-files", "--others", "--exclude-standard", "-z"),
          ],
    ),
  ].sort();
  const { include, exclude = [] } = plan.item.spec.scope;
  const protectedPaths = [
    ".engineering/**",
    ".github/**",
    ".wis/**",
    ...plan.team.protectedPaths,
    ...exclude,
  ];
  const fixed = plan.jobs.flatMap((job) => job.targets);
  const blocked = changed.filter((name) => {
    const matches = (pattern: string) =>
      minimatch(name, pattern, {
        dot: true,
        nonegate: true,
        nocomment: true,
        noext: true,
        nobrace: true,
      });
    if (!head) {
      const p = safe(root, name);
      if (fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) return true;
    }
    return (
      fixed.includes(name) ||
      protectedPaths.some(matches) ||
      !include.some(matches)
    );
  });
  if (
    !head &&
    names(root, "ls-files", "-s", "-z").some((x) => /^(120000|160000) /.test(x))
  )
    throw new Invalid("WIS006", "Unsupported index entry");
  if (blocked.length)
    throw new Invalid(
      "WIS006",
      "Outside approved scope: " + blocked.join(", "),
    );
  return changed;
}
async function checks(dir: string, plan: Plan) {
  const results: Check[] = [];
  for (const j of plan.jobs) {
    const c = await run(dir, j.id, j.targets, plan.team.maxSecondsPerCheck);
    if (c.reason === "Cancelled") throw new Error("Cancelled");
    results.push(c);
  }
  return results;
}
export async function compare(
  root: string,
  key: string,
  base: string,
  head: string | undefined,
  operation: string,
  toolVersion: string,
) {
  if (!/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(key))
    throw new Invalid("WIS009", "Invalid key");
  if (git(root, "rev-parse", "--show-prefix").toString().trim())
    throw new Invalid("WIS006", "Run from the repository root");
  const contractDigest = commit(root, base);
  const candidateDigest = head ? commit(root, head) : null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wis-git-"));
  try {
    const before = path.join(tmp, "base"),
      after = path.join(tmp, "head");
    snapshot(root, base, before);
    const plan = resolve(before, key);
    const changed = scope(root, base, head, plan);
    if (head) snapshot(root, head, after);
    if (operation === "scope") return { key, changed, scope: "passed" };
    if (!head)
      throw new Invalid("WIS009", "--head required for commit verification");
    const name = ".wis/" + key + "/git-result.json";
    if (operation === "evidence") {
      const file = safe(root, name);
      if (!fs.existsSync(file))
        throw new Invalid("WIS003", "Missing Git evidence");
      const r = JSON.parse(fs.readFileSync(file, "utf8"));
      validate("result", r);
      if (
        r.key !== key ||
        r.toolVersion !== toolVersion ||
        r.baseSha !== base ||
        r.headSha !== head ||
        r.contractDigest !== contractDigest ||
        r.candidateDigest !== candidateDigest
      )
        throw new Invalid("WIS012", "Stale Git evidence");
      return r;
    }
    if (plan.repo.build === "wis-typescript") {
      buildSnapshot(before);
      buildSnapshot(after);
    }
    const baseline = await checks(before, plan);
    const candidate = await checks(after, plan);
    const spec = plan.item.spec;
    const proof = baseline.find(
      (c) => c.id === spec.reproduction?.regressionCheck,
    );
    const missing = !!spec.reproduction && proof?.reason !== "assertion";
    const broken = spec.invariants?.some(
      (i) => baseline.find((c) => c.id === i.check)?.outcome !== "passed",
    );
    const inconclusive =
      missing || [...baseline, ...candidate].some((c) => c.outcome === "error");
    const verdict = inconclusive
      ? "inconclusive"
      : broken || candidate.some((c) => c.outcome !== "passed")
        ? "failed"
        : "passed";
    const criteria = spec.acceptance.map(({ id, check }) => ({
      id,
      check,
      outcome: candidate.find((c) => c.id === check)!.outcome,
    }));
    const result = {
      apiVersion: "engineering/v1alpha1",
      kind: "WorkItemResult",
      source: "local",
      key,
      baseSha: base,
      headSha: head,
      contractDigest,
      candidateDigest,
      scope: "passed",
      baseline,
      candidate,
      criteria,
      toolVersion,
      verdict,
    };
    validate("result", result);
    const dest = safe(root, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const temp = dest + "." + randomUUID();
    fs.writeFileSync(temp, JSON.stringify(result, null, 2) + "\n", {
      flag: "wx",
    });
    fs.renameSync(temp, dest);
    return {
      ...result,
      ...(missing
        ? { diagnostic: "WIS008: regression assertion not demonstrated" }
        : {}),
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
