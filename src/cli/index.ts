#!/usr/bin/env node
import { importTicket, drift } from "./tickets.js";
import { doctor } from "./doctor.js";
import { list, scaffold } from "./work.js";
import { compare } from "../adapters/git.js";
import { init } from "./init.js";
import { Command, CommanderError } from "commander";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { Invalid, resolve, rootDir, safe, validate } from "../core/contract.js";
import { run, type Check } from "../adapters/node.js";

const toolVersion = JSON.parse(
  fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
).version;
const cli = new Command()
  .name("wis")
  .version(toolVersion)
  .option("--json")
  .exitOverride();
const json = process.argv.includes("--json");
function print(value: unknown, summary?: string) {
  console.log(
    !json && summary ? summary : JSON.stringify(value, null, json ? 0 : 2),
  );
}
cli
  .command("init")
  .description("Install missing profile and OpenCode templates here")
  .action(() => {
    const report = init(process.cwd());
    print(report);
    if (!report.ok) process.exitCode = 1;
  });
cli
  .command("import <ref>")
  .description("Fetch a ticket into ignored local review files")
  .option(
    "--key <key>",
    "Choose a local key for a GitHub issue (default GH-number)",
  )
  .action(async (ref: string, opts: { key?: string }) => {
    print(await importTicket(rootDir(), ref, opts.key));
  });
cli
  .command("drift <key>")
  .description("Compare reviewed intent with the ticket source")
  .action(async (key: string) => {
    const result = await drift(rootDir(), key);
    print(result);
    process.exitCode = result.status === "unchanged" ? 0 : 1;
  });
cli
  .command("list")
  .description("List tracked work items")
  .action(() => {
    const items = list(rootDir());
    print(
      items,
      items.map((t) => t.key + "  " + t.title).join("\n") || "No work items",
    );
  });
cli
  .command("scaffold <key>")
  .description("Create an incomplete contract and a failing test")
  .action((key) => {
    print(scaffold(rootDir(), key));
  });
cli
  .command("doctor")
  .description("Check local prerequisites and report optional integrations")
  .action(() => {
    const result = doctor(rootDir());
    print(
      result,
      result.checks
        .map((c) =>
          [c.ok ? "OK" : c.required ? "ERROR" : "WARN", c.id, c.detail].join(
            " ",
          ),
        )
        .join("\n"),
    );
    if (!result.ok) process.exitCode = 1;
  });
function digest(root: string, contract: boolean) {
  const h = createHash("sha256");
  function walk(dir: string) {
    for (const name of fs.readdirSync(path.join(root, dir)).sort()) {
      if ([".git", ".wis", "node_modules", "dist", "coverage"].includes(name))
        continue;
      if (!dir && (name === ".engineering") !== contract) continue;
      const rel = path.join(dir, name),
        full = safe(root, rel),
        stat = fs.statSync(full);
      if (stat.isDirectory()) walk(rel);
      if (stat.isFile())
        for (const data of [Buffer.from(rel), fs.readFileSync(full)])
          h.update(data.length + ":").update(data);
    }
  }
  walk("");
  return "sha256:" + h.digest("hex");
}
for (const op of [
  "validate",
  "resolve",
  "verify",
  "evidence",
  "scope",
  "status",
]) {
  const cmd = cli.command(op + " <key>");
  if (["scope", "verify", "evidence"].includes(op))
    cmd.option("--base <sha>").option("--head <sha>");
  cmd.action(async (key: string, opts: { base?: string; head?: string }) => {
    if (opts.base || opts.head || op === "scope") {
      if (!opts.base) throw new Invalid("WIS009", "--base required");
      const result = await compare(
        rootDir(),
        key,
        opts.base,
        opts.head,
        op,
        toolVersion,
      );
      process.exitCode =
        !result.verdict || result.verdict === "passed"
          ? 0
          : result.verdict === "failed"
            ? 1
            : 3;
      return print(result);
    }
    const root = rootDir(),
      plan = resolve(root, key);
    if (op === "validate") return print({ ok: true, key }, key + " valid");
    if (op === "resolve") return print(plan);
    const dir = safe(root, ".wis/" + key),
      file = safe(root, ".wis/" + key + "/result.json");
    const contractDigest = digest(root, true),
      candidateDigest = digest(root, false);
    if (op === "status") {
      const checks = plan.jobs.map((j) => j.id);
      if (!fs.existsSync(file))
        return print({ key, checks, status: "unverified" });
      const r = JSON.parse(fs.readFileSync(file, "utf8"));
      validate("result", r);
      const fresh =
        r.key === key &&
        r.contractDigest === contractDigest &&
        r.candidateDigest === candidateDigest &&
        r.toolVersion === toolVersion;
      return print({
        key,
        checks,
        status: fresh ? r.verdict : "stale",
        criteria: fresh ? r.criteria : [],
      });
    }
    if (op === "evidence") {
      if (!fs.existsSync(file)) throw new Invalid("WIS003", "No local result");
      const previous = JSON.parse(fs.readFileSync(file, "utf8"));
      validate("result", previous);
      if (
        previous.key !== key ||
        previous.contractDigest !== contractDigest ||
        previous.candidateDigest !== candidateDigest ||
        previous.toolVersion !== toolVersion
      )
        throw new Invalid("WIS012", "Stale evidence");
      process.exitCode = previous.verdict === "passed" ? 0 : 1;
      return print(previous);
    }
    const candidate: Check[] = [];
    for (const job of plan.jobs) {
      const check = await run(
        root,
        job.id,
        job.targets,
        plan.team.maxSecondsPerCheck,
      );
      candidate.push(check);
      if (check.reason === "Cancelled") throw new Error("Cancelled");
    }
    const criteria = plan.item.spec.acceptance.map(({ id, check }) => ({
      id,
      check,
      outcome: candidate.find((c) => c.id === check)!.outcome,
    }));
    const verdict = candidate.some((c) => c.outcome === "error")
      ? "inconclusive"
      : candidate.every((c) => c.outcome === "passed")
        ? "passed"
        : "failed";
    const result = {
      apiVersion: "engineering/v1alpha1",
      kind: "WorkItemResult",
      source: "local",
      key,
      baseSha: null,
      headSha: null,
      toolVersion,
      scope: "unchecked",
      baseline: [],
      contractDigest,
      candidateDigest,
      candidate,
      criteria,
      verdict,
    };
    validate("result", result);
    safe(root, ".wis/" + key);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, randomUUID());
    fs.writeFileSync(tmp, JSON.stringify(result, null, 2) + "\n", {
      flag: "wx",
    });
    fs.renameSync(tmp, file);
    print(
      result,
      [
        key + " local checks: " + verdict + " (scope unchecked)",
        ...candidate.map(
          (c) =>
            c.id +
            " " +
            c.outcome +
            " " +
            c.tests +
            " tests " +
            (c.reason ?? ""),
        ),
        ...criteria.map((c) => c.id + " " + c.outcome),
      ].join("\n"),
    );
    process.exitCode = verdict === "passed" ? 0 : verdict === "failed" ? 1 : 3;
  });
}
try {
  await cli.parseAsync();
} catch (e) {
  if (e instanceof CommanderError && e.exitCode === 0) process.exitCode = 0;
  else {
    const err =
      e instanceof Invalid
        ? e
        : new Invalid("CLI", e instanceof Error ? e.message : "Unknown error");
    print(
      {
        ok: false,
        errors: [{ code: err.code, path: err.location, message: err.message }],
      },
      err.code + " " + err.message,
    );
    process.exitCode =
      err.code === "WIS012"
        ? 1
        : e instanceof Invalid || e instanceof CommanderError
          ? 2
          : 3;
  }
}
