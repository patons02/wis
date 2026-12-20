import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { Invalid, safe } from "../core/contract.js";

// This is a WIS-specific build profile, not a ticket-controlled command runner.
// Use only the verifier's locked dependencies. Never install from a candidate.
const tools = fileURLToPath(new URL("../../", import.meta.url));
export function buildSnapshot(dir: string) {
  for (const name of ["package.json", "package-lock.json", "tsconfig.json"]) {
    const expected = fs.readFileSync(path.join(tools, name));
    if (!fs.readFileSync(safe(dir, name)).equals(expected))
      throw new Invalid(
        "WIS005",
        "WIS build input differs from verifier: " + name,
      );
  }
  for (const name of ["node_modules", "dist"]) {
    if (fs.existsSync(safe(dir, name)))
      throw new Invalid("WIS005", "Unexpected tracked " + name);
  }
  const lock = JSON.parse(
    fs.readFileSync(path.join(tools, "package-lock.json"), "utf8"),
  );
  for (const [name, entry] of Object.entries(
    lock.packages as Record<string, { version: string }>,
  )) {
    if (!name) continue;
    const source = safe(tools, name);
    const installed = JSON.parse(
      fs.readFileSync(path.join(source, "package.json"), "utf8"),
    );
    if (installed.version !== entry.version)
      throw new Invalid("WIS005", "Run npm ci in the verifier checkout");
    fs.cpSync(source, safe(dir, name), { recursive: true });
  }
  const args = ["node_modules/typescript/bin/tsc", "--noEmitOnError"];
  const opts = { cwd: dir, env: {}, timeout: 90000, stdio: "pipe" as const };
  try {
    if (process.env.WIS_ISOLATE === "docker") {
      fs.mkdirSync(path.join(dir, "dist"));
      execFileSync(
        "docker",
        [
          "run",
          "--rm",
          "--network=none",
          "--read-only",
          "--cap-drop=ALL",
          "--security-opt=no-new-privileges",
          "--pids-limit=128",
          "--memory=768m",
          "--cpus=1",
          "--user",
          process.getuid!() + ":" + process.getgid!(),
          "--mount",
          "type=bind,source=" + dir + ",target=/app,readonly",
          "--mount",
          "type=bind,source=" + path.join(dir, "dist") + ",target=/app/dist",
          "--workdir=/app",
          "node:24.24.0-bookworm-slim",
          "node",
          ...args,
        ],
        opts,
      );
    } else execFileSync(process.execPath, args, opts);
  } catch {
    throw new Error(
      "WIS snapshot build failed. Check the compiler with npm run typecheck and verify the configured runtime.",
    );
  }
}
