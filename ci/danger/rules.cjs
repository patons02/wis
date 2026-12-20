// Return only fixed messages. Don't echo contributor-controlled input into Actions.
function review({ added, modified, deleted, body }) {
  const current = [...added, ...modified];
  const changed = [...current, ...deleted];
  const has = (pattern) => changed.some((file) => pattern.test(file));
  const warnings = [];
  const failures = [];

  if (current.some((file) => /(^|\/)\.wis\//.test(file))) {
    failures.push("Remove tracked .wis/ files. They can contain private ticket data or local evidence.");
  }
  const markers = body.split(/\r?\n/).filter((line) => /^\s*work-item\s*:/i.test(line));
  const match = markers.length === 1 && /^Work-Item: ([A-Z][A-Z0-9_]*-[1-9][0-9]*)$/.exec(markers[0]);
  if ((markers.length || has(/^src\//)) && !match) {
    warnings.push("Use one standalone Work-Item: KEY-123 line for an implementation PR.");
  }
  if (has(/^src\//)) {
    if (has(/^\.engineering\/work-items\//)) {
      warnings.push("Review the contract and acceptance changes separately from the implementation.");
    }
    if (!match && !current.some((file) => /^tests\/.*\.test\.mjs$/.test(file))) {
      warnings.push("Explain regression coverage or link the reviewed work item that supplies it.");
    }
  }
  if (has(/^(?:\.github\/workflows\/|\.engineering\/(?:team|repository)\.yaml$|ci\/|AGENTS\.md$|\.opencode\/commands\/)/)) {
    warnings.push("Review changes to automation, agent instructions or verification policy.");
  }
  if (has(/^schemas\//) && !has(/^(?:docs\/|README\.md$|examples\/)/)) {
    warnings.push("Check whether schema changes need updated documentation or examples.");
  }
  return { warnings, failures };
}
module.exports = { review };
