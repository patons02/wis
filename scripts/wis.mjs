// Use the checkout's compiler and CLI, even when another wis is installed globally.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
function node(...args) {
  const r = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
rmSync("dist", { recursive: true, force: true });
node("node_modules/typescript/bin/tsc", "--noEmitOnError");
node("dist/cli/index.js", ...process.argv.slice(2));
