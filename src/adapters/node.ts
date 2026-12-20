import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { Parser, type Result } from "tap-parser";
import { safe } from "../core/contract.js";

export function parseTap(data: string, target?: string) {
  const parser = new Parser({ strict: true });
  let assertions = 0,
    otherFailures = 0;
  let tests = 0,
    invalid = false;
  parser.on("result", (r: Result) => {
    if (!r.closingTestPoint && r.name !== target) tests++;
    if (!r.ok && !r.closingTestPoint) {
      if (r.diag?.code === "ERR_ASSERTION") assertions++;
      else otherFailures++;
    }
    if (r.skip || r.todo || r.tapError) invalid = true;
  });
  parser.on("extra", () => {
    invalid = true;
  });
  parser.end(data);
  const result = parser.results;
  if (
    !tests ||
    invalid ||
    !result ||
    result.bailout ||
    result.skip ||
    result.todo ||
    !/^1\.\.\d+\s*$/m.test(data)
  )
    return {
      tests,
      outcome: "error",
      reason: "WIS011: incomplete, skipped or invalid TAP",
    };
  if (!result.ok) {
    if (
      assertions &&
      !otherFailures &&
      !result.failures.some((f) => f.tapError)
    )
      return { tests, outcome: "failed", reason: "assertion" };
    return { tests, outcome: "error", reason: "Non-assertion failure" };
  }
  return { tests, outcome: "passed" };
}
export type Check = {
  id: string;
  tests: number;
  outcome: string;
  durationMs: number;
  reason?: string;
};
export async function run(
  root: string,
  id: string,
  targets: string[],
  seconds: number,
): Promise<Check> {
  const start = Date.now();
  let tests = 0;
  for (const target of targets) {
    const remaining = seconds * 1000 - (Date.now() - start);
    const result = await new Promise<{
      tests: number;
      outcome: string;
      reason?: string;
    }>((done) => {
      const isolated = process.env.WIS_ISOLATE === "docker";
      const container = "wis-" + randomUUID();
      const testArgs = [
        "--test",
        "--test-reporter=tap",
        safe(isolated ? "/app" : root, target),
      ];
      const child = spawn(
        isolated ? "docker" : process.execPath,
        isolated
          ? [
              "run",
              "--name",
              container,
              "--rm",
              "--network=none",
              "--read-only",
              "--cap-drop=ALL",
              "--security-opt=no-new-privileges",
              "--pids-limit=128",
              "--memory=512m",
              "--cpus=1",
              "--user",
              String(process.getuid!()) + ":" + String(process.getgid!()),
              "--mount",
              "type=bind,source=" + root + ",target=/app,readonly",
              "--workdir=/app",
              "--tmpfs",
              "/tmp:rw,nosuid,nodev,size=64m",
              "node:24.24.0-bookworm-slim",
              "node",
              ...testArgs,
            ]
          : testArgs,
        {
          cwd: root,
          env: {},
          detached: true,
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
      let output = "",
        failure = "";
      function stop(reason: string) {
        failure = reason;
        if (isolated)
          spawnSync("docker", ["rm", "-f", container], {
            env: {},
            stdio: "ignore",
            timeout: 5000,
          });
        if (child.pid)
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
      }
      const timer = setTimeout(() => stop("Timeout"), Math.max(1, remaining));
      const cancel = () => stop("Cancelled");
      process.once("SIGINT", cancel);
      process.once("SIGTERM", cancel);
      child.stdout.setEncoding("utf8").on("data", (s: string) => {
        if (output.length + s.length > 1048576) stop("Output limit");
        else output += s;
      });
      child.on("error", () => {
        failure = "Spawn failed";
      });
      child.once("close", (code, signal) => {
        clearTimeout(timer);
        process.off("SIGINT", cancel);
        process.off("SIGTERM", cancel);
        if (failure || signal)
          return done({
            tests: 0,
            outcome: "error",
            reason: failure || String(signal),
          });
        try {
          const parsed = parseTap(output, testArgs[2]);
          if (code !== 0 && parsed.outcome === "passed")
            return done({
              ...parsed,
              outcome: "error",
              reason: "Abnormal exit",
            });
          done(parsed);
        } catch {
          done({ tests: 0, outcome: "error", reason: "Invalid TAP" });
        }
      });
    });
    tests += result.tests;
    if (result.outcome !== "passed")
      return { ...result, tests, id, durationMs: Date.now() - start };
  }
  return { tests, id, outcome: "passed", durationMs: Date.now() - start };
}
