const fs = require("node:fs");
const { review } = require("./rules.cjs");

// Danger provides git metadata from the local checkout. PR text stays data.
const event = process.env.GITHUB_EVENT_PATH
  ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"))
  : {};
const { warnings, failures } = review({
  added: danger.git.created_files,
  modified: danger.git.modified_files,
  deleted: danger.git.deleted_files,
  body: event.pull_request?.body ?? "",
});

for (const finding of failures) fail(finding);
for (const finding of warnings) warn(finding);

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    "## Danger review",
    "",
    ...failures.map((text) => "- **Failure** — " + text),
    ...warnings.map((text) => "- **Warning** — " + text),
  ];
  if (!failures.length && !warnings.length) lines.push("No findings.");
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
