import fs from "node:fs";
import { Invalid, readItem, safe } from "../core/contract.js";
import { validKey } from "../adapters/tickets.js";
import { stringify } from "yaml";

export function list(root: string) {
  const dir = safe(root, ".engineering/work-items");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .sort()
    .filter(
      (key) =>
        /^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(key) &&
        fs.existsSync(safe(dir, key + "/work-item.yaml")),
    )
    .map((key) => {
      try {
        const { metadata, spec } = readItem(root, key);
        return { key, title: metadata.title, type: spec.type };
      } catch (err) {
        if (!(err instanceof Invalid)) throw err;
        return { key, title: "[incomplete: " + err.code + "]", type: null };
      }
    });
}

export function scaffold(root: string, key: string) {
  validKey(key);
  const prefix = ".engineering/work-items/" + key + "/";
  const dir = safe(root, prefix.slice(0, -1));
  if (fs.existsSync(dir))
    throw new Invalid("WIS006", "Work item exists. Preserve existing files.");
  fs.mkdirSync(safe(root, ".engineering/work-items"), { recursive: true });
  fs.mkdirSync(dir);
  fs.mkdirSync(safe(dir, "tests"));
  const item = {
    apiVersion: "engineering/v1alpha1",
    kind: "WorkItem",
    metadata: { id: key, title: "" },
    spec: {
      type: "feature",
      intent: { outcome: "" },
      requirements: [{ id: "REQ-001", description: "" }],
      scope: { include: [] },
      acceptance: [
        {
          id: "AC-001",
          description: "",
          requirements: ["REQ-001"],
          check: "behaviour",
        },
      ],
      verification: {
        checks: [
          {
            id: "behaviour",
            runner: "acceptance",
            target: "tests/behaviour.test.mjs",
          },
        ],
      },
    },
  };
  fs.writeFileSync(safe(dir, "work-item.yaml"), stringify(item), {
    flag: "wx",
  });
  fs.writeFileSync(
    safe(dir, "tests/behaviour.test.mjs"),
    "import test from 'node:test'\nimport assert from 'node:assert/strict'\ntest('AC-001',()=>assert.fail('Replace with a real behavioural assertion'))\n",
    { flag: "wx" },
  );
  return {
    key,
    directory: prefix,
    status: "incomplete",
    next: "Complete YAML and replace the failing assertion before review.",
  };
}
