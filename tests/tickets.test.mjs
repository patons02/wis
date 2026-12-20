import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse, stringify } from "yaml";
import { digest } from "../dist/adapters/tickets.js";

function setup(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "wis-sources-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.cpSync("examples/order-service", cwd, {
    recursive: true,
    filter: (p) => !p.endsWith("/.wis"),
  });
  execFileSync("git", ["init", "-q"], { cwd });
  const file = (name) => path.join(cwd, name);
  const reviewed = file(".engineering/work-items/ENG-142/work-item.yaml");
  const read = () => parse(fs.readFileSync(reviewed, "utf8"));
  function link(metadata) {
    const item = read();
    Object.assign(item.metadata, metadata);
    fs.writeFileSync(reviewed, stringify(item));
  }
  function invoke(cmd, ref, response, status = 0, env = {}) {
    const preload =
      'globalThis.fetch=async(url,options)=>{if(options.method!=="GET"||options.redirect!=="error")throw Error();(await import("node:fs")).writeFileSync("request",String(url));return Response.json(' +
      JSON.stringify(response) +
      ",{status:" +
      (typeof response === "number" ? response : 200) +
      "})}";
    const r = spawnSync(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(preload),
        path.resolve("dist/cli/index.js"),
        cmd,
        ref,
        "--json",
      ],
      {
        cwd,
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          WIS_JIRA_SITE: "https://example.atlassian.net",
          WIS_JIRA_EMAIL: "bot@example.invalid",
          WIS_JIRA_TOKEN: "fake-secret",
          ...env,
        },
      },
    );
    assert.equal(r.status, status, r.stderr + r.stdout);
    assert.doesNotMatch(r.stdout + r.stderr, /fake-secret/);
    return JSON.parse(r.stdout);
  }
  return { file, read, link, invoke, cwd };
}
const issue = {
  key: "ENG-142",
  fields: {
    summary: "Synthetic",
    description: {
      type: "doc",
      version: 1,
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Retry once" }],
                },
              ],
            },
          ],
        },
        { type: "extension" },
      ],
    },
    parent: { key: "ENG-10", fields: { summary: "private" } },
    comment: "private",
    status: "private",
    customfield_42: "Replay safely",
  },
};
test("Jira import, local privacy, reviewed drift and safe reimport", (t) => {
  const { file, read, link, invoke, cwd } = setup(t);
  const env = { WIS_JIRA_CRITERIA_FIELD: "customfield_42" };
  const original = read();
  const r = invoke("import", "ENG-142", issue, 0, env);
  assert.deepEqual(read(), original);
  const url = new URL(fs.readFileSync(file("request"), "utf8"));
  assert.equal(
    url.searchParams.get("fields"),
    "summary,description,parent,customfield_42",
  );
  const snapshot = fs.readFileSync(file(".wis/ENG-142/snapshot.json"), "utf8");
  assert.doesNotMatch(snapshot, /private|fake-secret/);
  assert.match(snapshot, /Retry once/);
  assert.match(snapshot, /Unsupported Jira node/);
  assert.match(snapshot, /Replay safely/);
  assert.equal(
    execFileSync("git", ["ls-files", "-o", "--exclude-standard", ".wis"], {
      cwd,
      encoding: "utf8",
    }),
    "",
  );
  const draft = file(".wis/ENG-142/draft.yaml");
  assert.equal(
    parse(fs.readFileSync(draft, "utf8")).metadata.jiraDigest,
    r.jiraDigest,
  );
  fs.writeFileSync(draft, "manual edit");
  assert.equal(invoke("drift", "ENG-142", issue, 1).status, "unlinked");
  link({ jiraDigest: r.jiraDigest });
  const changed = (fields) => ({
    ...issue,
    fields: { ...issue.fields, ...fields },
  });
  assert.equal(
    invoke(
      "drift",
      "ENG-142",
      changed({ comment: "new", status: "done" }),
      0,
      env,
    ).status,
    "unchanged",
  );
  const updated = changed({ customfield_42: "different" });
  assert.equal(invoke("drift", "ENG-142", updated, 1, env).status, "changed");
  assert.equal(invoke("import", "ENG-142", updated, 0, env).draft, "preserved");
  assert.equal(fs.readFileSync(draft, "utf8"), "manual edit");
  assert.equal(read().metadata.jiraDigest, r.jiraDigest);
});
test("canonical hashes preserve ordering of arrays only", () => {
  assert.equal(
    digest({ x: 1, y: { a: 1, b: 2 } }),
    digest({ y: { b: 2, a: 1 }, x: 1 }),
  );
  assert.notEqual(digest([1, 2]), digest([2, 1]));
});
test("failures are never reported as unchanged", (t) => {
  const { link, invoke, file } = setup(t);
  link({ jiraDigest: digest({}) });
  for (const code of [401, 403, 404, 429])
    assert.match(
      invoke("drift", "ENG-142", code, 3).errors[0].message,
      new RegExp(String(code)),
    );
  invoke("import", "ENG-142", issue, 2, {
    WIS_JIRA_SITE: "https://example.invalid",
  });
  invoke("import", "../ENG-142", issue, 2);
  invoke("import", "ENG-142", {}, 3);
  assert.ok(!fs.existsSync(file(".wis/ENG-142/snapshot.json")));
});
