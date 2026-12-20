import { spawn, execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const version = execFileSync("opencode", ["--version"], {
  encoding: "utf8",
}).trim();
if (!/\bv?2\./.test(version))
  throw Error("OpenCode 2 required. Install @opencode/cli@2.");
const expected = readdirSync(".opencode/commands")
  .filter((n) => /^wis-.*\.md$/.test(n))
  .map((n) => n.slice(0, -3));
if (!expected.length) throw Error("No WIS commands installed");
const server = spawn(
  "opencode",
  ["serve", "--hostname", "127.0.0.1", "--port", "0"],
  { stdio: ["ignore", "pipe", "pipe"] },
);
let output = "";
for (const stream of [server.stdout, server.stderr])
  stream.on("data", (chunk) => {
    if (output.length < 8192) output += chunk;
  });
try {
  const end = Date.now() + 25000;
  let missing = expected;
  while (Date.now() < end && server.exitCode === null) {
    await wait(250);
    const port = /server listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(
      output,
    )?.[1];
    const password =
      /server password (\S+)/.exec(output)?.[1] ??
      process.env.OPENCODE_SERVER_PASSWORD;
    if (!port || !password) continue;
    const auth = Buffer.from(
      (process.env.OPENCODE_SERVER_USERNAME || "opencode") + ":" + password,
    ).toString("base64");
    const res = await fetch("http://127.0.0.1:" + port + "/api/command", {
      headers: { Authorization: "Basic " + auth },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw Error("OpenCode command query failed: " + res.status);
    const { data } = await res.json();
    missing = expected.filter((name) => !data.some((row) => row.name === name));
    if (!missing.length) break;
  }
  if (missing.length)
    throw Error("OpenCode did not register: " + missing.join(", "));
  console.log(
    version + " loaded " + expected.map((name) => "/" + name).join(", "),
  );
} finally {
  server.kill();
}
