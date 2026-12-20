# Trial WIS in GitHub Actions

Use a disposable consumer repository and GitHub-hosted Linux runners. This workflow is advisory until independently validated. The caller is a template so WIS development PRs need no ticket marker.

## Set up the trial

1. Copy the contents of examples/order-service, including .engineering, to the consumer repository root. Ignore .wis/. Use a small repository with regular files and self-contained Node tests.
2. Copy templates/github/wis.yml into .github/workflows/wis.yml on the default branch. Review the workflow, CLI and action pins before adoption. Both WIS references point to commits in this stack. If the stack is squashed, refresh the verifier pin first, then pin the caller to the commit containing the refreshed workflow. Confirm both revisions are fetchable.
3. Open a PR whose body contains exactly one standalone line `Work-Item: ENG-142`. Update the branch to include the latest base before each review. The workflow compares the event SHA pair and rejects an unrelated or stale checkout. GitHub must enforce up-to-date branches separately when the target moves.
4. Inspect the WIS / Verify summary and seven-day JSON artefact. Contract-only changes receive structural validation and need explicit human approval. Implementation changes run the base and candidate tests. Never approve a change solely from an artefact.

## Sandbox checklist

| Trial | Expected observation |
|---|---|
| Change only a comment in the broken service | Two criteria fail and the job fails |
| Replace src/orders/service.mjs with tests/fixed.mjs from WIS | All three candidate checks pass |
| Edit a protected test alongside the fix | Blocked before execution |
| Edit the body to duplicate the marker | New run fails |
| Change only the selected contract | Structural validation only |
| Cancel verification or prevent artefact upload | No successful required check |

The workflow does not permit mixed changes or standalone policy maintenance. Review those through a separate maintainer process before enforcing any ruleset. Use required workflows or equivalent organisation controls to protect caller identity and review workflow changes. Verify the exact check name in your organisation. A PR-controlled caller can be changed, so a check name alone is insufficient.

## Execution boundaries

The runner builds pinned tooling with no candidate install step. Each test receives one read-only snapshot inside a disposable Docker container with networking disabled and no credentials passed. The host evaluates TAP and writes the summary. Test output can be misleading, so retain human review. The Node image uses a version tag. Pin an approved image digest before enforcement. This pilot assumes hosted Linux, Docker, public tooling access and a complete Git history.

Local tests use temporary repositories and the local Node adapter. They do not exercise GitHub permissions, Docker availability, image pulls, actual trigger behaviour or required-check identity. Complete the checklist in a sandbox before making it mandatory.

## Ticket sources

Use the local work item key in the PR body even when the source is GitHub Issues. For example, an import of example/service#42 normally uses Work-Item: GH-42. The pinned verifier accepts both source metadata formats. CI reads the approved contract from Git and performs no ticket lookups. Run drift separately in a trusted environment. Neither Jira nor GitHub issue credentials are required by the verifier.
