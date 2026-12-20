import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compare } from "../dist/adapters/git.js";
import { resolve, validate } from "../dist/core/contract.js";
const version = JSON.parse(
  fs.readFileSync(new URL("../package.json", import.meta.url)),
).version;

export function ticket(body) {
  const lines = body.split(/\r?\n/).filter((x) => /^\s*work-item\s*:/i.test(x));
  const match =
    lines.length === 1 &&
    /^Work-Item: ([A-Z][A-Z0-9_]*-[1-9][0-9]*)$/.exec(lines[0]);
  if (!match) throw Error("Expected exactly one Work-Item marker");
  return match[1];
}
export function classify(files, key) {
  if (!files.length) throw Error("Empty change");
  if (files.every((f) => f.startsWith(".engineering/work-items/" + key + "/")))
    return "contract";
  if (files.some((f) => /^\.(engineering|github|opencode|wis)\//.test(f)))
    throw Error("Mixed or protected changes need separate review");
  return "implementation";
}
export async function evaluate(root, body, base, head) {
  const key = ticket(body);
  if (![base, head].every((x) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x)))
    throw Error("Missing commit identity");
  const git = (...args) =>
    execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  if (git("rev-parse", "HEAD").trim() !== head) throw Error("Wrong checkout");
  git("merge-base", "--is-ancestor", base, head);
  const files = git(
    "diff",
    "--no-renames",
    "--name-only",
    "-z",
    base,
    head,
    "--",
  )
    .split("\0")
    .filter(Boolean);
  const kind = classify(files, key);
  if (kind === "contract") {
    if (git("diff", "--diff-filter=D", "--name-only", base, head, "--").length)
      throw Error("Contract deletion requires manual review");
    const plan = resolve(root, key);
    // No execution for unapproved contracts. Require a separate reviewer.
    return {
      kind,
      key,
      base,
      head,
      verdict: "validated",
      checks: plan.jobs.map((j) => j.id),
    };
  }
  const report = await compare(root, key, base, head, "verify", version);
  delete report.diagnostic;
  validate("result", report);
  const plan = resolve(root, key);
  if (
    report.headSha !== head ||
    report.baseSha !== base ||
    report.scope !== "passed" ||
    report.candidate.length !== plan.jobs.length ||
    report.baseline.length !== plan.jobs.length
  )
    throw Error("Incomplete result");
  const mapping = plan.item.spec.acceptance.map((a) => ({
    id: a.id,
    requirements: a.requirements,
    check: a.check,
  }));
  return {
    kind,
    key,
    base,
    head,
    verdict: report.verdict,
    mapping,
    result: { ...report, source: "ci" },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const pr = JSON.parse(
    fs.readFileSync(process.env.GITHUB_EVENT_PATH),
  ).pull_request;
  process.env.WIS_ISOLATE = "docker";
  const out = path.resolve("wis-output");
  fs.mkdirSync(out, { recursive: true });
  let summary = "WIS verification blocked before completion.";
  try {
    const r = await evaluate(
      path.resolve("candidate"),
      pr.body ?? "",
      pr.base.sha,
      pr.head.sha,
    );
    fs.writeFileSync(path.join(out, "result.json"), JSON.stringify(r, null, 2));
    summary = "### WIS " + r.key + " · " + r.verdict + "\n\n";
    if (r.kind === "contract")
      summary +=
        "Contract validation only. Require human review before implementation.";
    else {
      summary +=
        "| Criterion | Requirements | Check | Outcome |\n|---|---|---|---|\n";
      for (const m of r.mapping)
        summary +=
          "| " +
          m.id +
          " | " +
          m.requirements.join(", ") +
          " | " +
          m.check +
          " | " +
          r.result.criteria.find((c) => c.id === m.id).outcome +
          " |\n";
      if (r.verdict !== "passed") process.exitCode = 1;
    }
  } catch (err) {
    const code = /^WIS\d{3}$/.test(err.code) ? err.code : "incomplete";
    fs.writeFileSync(
      path.join(out, "result.json"),
      JSON.stringify({ verdict: "blocked", code }),
    );
    summary += " (" + code + ")";
    process.exitCode = 1;
  } finally {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
  }
}
