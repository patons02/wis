import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { stringify } from "yaml";
import { Invalid, resolve, safe } from "../core/contract.js";
import { jira } from "../adapters/jira.js";
import { validKey, type Ticket } from "../adapters/tickets.js";

function save(root: string, ticket: Ticket) {
  const { key, title, description, metadata, snapshot, questions } = ticket;
  const prefix = ".wis/" + key + "/";
  const dir = safe(root, prefix.slice(0, -1));
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const ignore = safe(root, ".wis/.gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n", { flag: "wx" });
  if (fs.existsSync(path.join(root, ".git"))) {
    try {
      for (const name of ["snapshot.json", "draft.yaml", "questions.json"])
        execFileSync(
          "git",
          ["-C", root, "check-ignore", "-q", "--", prefix + name],
          { stdio: "ignore" },
        );
    } catch {
      throw new Invalid(
        "WIS006",
        "Refusing to write ticket data to tracked or unignored files",
      );
    }
  }
  const draft = {
    apiVersion: "engineering/v1alpha1",
    kind: "WorkItem",
    metadata: { id: key, title, ...metadata },
    spec: {
      intent: { outcome: description },
      requirements: [],
      scope: { include: [] },
      acceptance: [],
      verification: { checks: [] },
    },
  };
  const files = {
    "snapshot.json": JSON.stringify(snapshot, null, 2),
    "questions.json": JSON.stringify(
      [
        ...questions,
        "Confirm the desired outcome and work type.",
        "Define requirements, scope and acceptance checks.",
      ],
      null,
      2,
    ),
    "draft.yaml": stringify(draft),
  };
  for (const name of Object.keys(files)) safe(root, prefix + name);
  const preserved = fs.existsSync(path.join(dir, "draft.yaml"));
  for (const [name, data] of Object.entries(files)) {
    const dest = path.join(dir, name);
    if (name === "draft.yaml") {
      if (!preserved) fs.writeFileSync(dest, data, { mode: 0o600, flag: "wx" });
    } else {
      const temp = path.join(dir, randomUUID());
      fs.writeFileSync(temp, data + "\n", { mode: 0o600, flag: "wx" });
      fs.renameSync(temp, dest);
    }
  }
  return {
    key,
    status: "imported",
    directory: prefix,
    draft: preserved ? "preserved" : "created",
    ...metadata,
  };
}
export async function importTicket(root: string, ref: string) {
  return save(root, await jira(ref));
}
export async function drift(root: string, key: string) {
  const meta = resolve(root, validKey(key)).item.metadata;
  if (!meta.jiraDigest) return { key, status: "unlinked" };
  const current = (await jira(key)).metadata.jiraDigest;
  return {
    key,
    status: current === meta.jiraDigest ? "unchanged" : "changed",
    reviewed: meta.jiraDigest,
    current,
  };
}
