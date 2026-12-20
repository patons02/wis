import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { profiles } from "../core/contract.js";

function version(command: string) {
  const result = spawnSync(command, ["--version"], {
    encoding: "utf8",
    timeout: 5000,
  });
  return result.status === 0
    ? result.stdout.trim().split("\n")[0]
    : "unavailable";
}
export function doctor(root: string) {
  const git = version("git"),
    oc = version("opencode");
  const checks: {
    id: string;
    ok: boolean;
    detail: string;
    required: boolean;
  }[] = [];
  function check(id: string, ok: boolean, detail: string, required = true) {
    checks.push({ id, ok, detail, required });
  }
  check(
    "node",
    Number(process.versions.node.split(".")[0]) >= 24,
    process.version + " (requires 24+)",
  );
  check(
    "git",
    git.startsWith("git version"),
    git + " (needed for scope and commit checks)",
    false,
  );
  check(
    "opencode",
    /\bv?2\./.test(oc),
    oc + " (install @opencode/cli@2 for interactive commands)",
    false,
  );
  try {
    const { repo, team } = profiles(root);
    const required = [...team.required, ...repo.required];
    const missing = required.filter((id) => {
      const targets = repo.runners[id]?.targets;
      return (
        !targets?.length ||
        targets.some(
          (target) =>
            !fs
              .statSync(path.join(root, target), { throwIfNoEntry: false })
              ?.isFile(),
        )
      );
    });
    check(
      "profiles",
      !missing.length,
      missing.length
        ? "Missing targets: " + missing.join(", ")
        : "Team and repository profiles loaded",
    );
    if (repo.build === "wis-typescript") {
      const installed = fs.existsSync(
        path.join(root, "node_modules/typescript/bin/tsc"),
      );
      check(
        "typescript",
        installed,
        installed ? "Local compiler installed" : "Run npm ci --ignore-scripts",
      );
    }
  } catch {
    check(
      "profiles",
      false,
      "Check .engineering/team.yaml and .engineering/repository.yaml",
    );
  }
  return { ok: checks.every((c) => c.ok || !c.required), checks };
}
