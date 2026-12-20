# WIS · Work Item Specification

WIS links a ticket's requirements to executable checks. This early TypeScript CLI validates local YAML contracts, resolves mandatory repository checks and records which acceptance criteria passed.

For Codex, OpenCode 2 and other coding agents, start with [AGENTS.md](AGENTS.md). It covers plain-language requests, contract review and verification.

## Build WIS features from OpenCode 2

From a trusted checkout with Node.js 24 and OpenCode 2 configured:

```sh
npm ci --ignore-scripts
npm run opencode:check
npm run --silent wis -- doctor
git switch -c feature/wis-show
opencode
```

Start with `/wis-start` in the terminal UI. WIS-1 is the completed doctor feature. WIS-2 is a real starter feature with a contract and failing acceptance tests. Review it with `/wis-challenge WIS-2` and use `/wis-implement WIS-2` when ready. [Follow the self-hosting guide](docs/self-hosting.md) for verification, importing tickets and creating your own contracts.

## Try the offline example

Use Node.js 24 on Linux or macOS. The tested version is pinned in `.nvmrc`. Install dependencies once, then run the demo without any Jira, GitHub or model credentials.

```sh
npm ci
npm run demo
```

The demo copies a synthetic order service to a temporary directory. It verifies that retrying an order creates a duplicate and a conflicting payload goes unchallenged. It then replaces the implementation in the copy, detects stale evidence and checks all three behaviours again. Success means the demo observed both the expected failures and the subsequent fix.

## Inspect a ticket

From the repository root, build the CLI and enter the example application.

```sh
npm run build
cd examples/order-service
node ../../dist/cli/index.js validate ENG-142
node ../../dist/cli/index.js resolve ENG-142 --json
node ../../dist/cli/index.js verify ENG-142
node ../../dist/cli/index.js evidence ENG-142 --json
```

The checked-in example is intentionally broken. The last two commands should exit 1. See the [ticket](examples/order-service/.engineering/work-items/ENG-142/work-item.yaml) and [reference fix](tests/fixed.mjs). Local evidence goes in the ignored `.wis/ENG-142/result.json`.

| Command | Purpose |
| --- | --- |
| validate | Check schemas, references, coverage, policy and target paths without running tests |
| resolve | Show the item, policy, repository profile and ordered jobs |
| verify | Run local Node tests and write a result |
| evidence | Read the last result and flag changes to inputs |

Exit codes are 0 for success, 1 for unmet checks or stale evidence, 2 for invalid input and 3 for execution errors. Append `--json` for structured output.

## Development

Run `npm run typecheck` and `npm test` from the repository root. The tests build the CLI, exercise invalid contracts and run the full demo. See the [design](WIS-Design.md) for the proposed delivery workflow.

## Pilot boundaries

Run verification only on trusted code. Tests execute with your local OS permissions. An empty child environment and a timeout do not isolate filesystem or network access. The local digest scans regular files except directories named .git, .wis, node_modules, dist and coverage. Symlinks are rejected. Keep credentials and generated output outside the sample.

A working-tree pass does not establish Git scope, baseline regression proof or approval. Use the commit comparison below for Git evidence. This version supports the Node test adapter only. The npm package is marked private to avoid accidental registry publication.

## Compare two commits

Use the built CLI in the root of a trusted Git repository containing an approved contract on the base revision. Supply full commit IDs. For example, with one implementation commit following a contract commit:

```sh
base=$(git rev-parse HEAD^)
head=$(git rev-parse HEAD)
wis scope ENG-142 --base "$base"
wis verify ENG-142 --base "$base" --head "$head"
wis evidence ENG-142 --base "$base" --head "$head"
```

Omitting the head for scope checks the index, working tree and untracked files. Commit verification uses clean temporary snapshots and the base policy. Git tree IDs and commit IDs bind the separate git-result.json report. The pilot accepts regular files only, with a 64 MiB Git buffer per invocation. The default profile expects self-contained tests. WIS itself opts into the locked TypeScript build profile. Scope violations exit 2 before execution.

Bug fixes require an assertion failure in the named baseline check. Crashes and missing regression proof are inconclusive. Refactor invariants must pass on both revisions. Review feature baseline passes to see whether the tests actually distinguish the change. A local result is never an approval.

## Installing the generic templates in another repository

Build WIS and put its CLI on your PATH (for example, run npm link in the built WIS checkout). In the target repository root run `wis init`. Review the two starter profiles and adjust the example unit target to an existing Node test. Ignore .wis/ in the target repository. Repeating init preserves edited files, reports conflicts and exits 1. No Jira account or model is needed for setup.

1. Use `/refine ENG-142` with supplied ticket text, then `/spec ENG-142` for a proposed contract.
2. Review the draft and tests with `/challenge ENG-142`. Validate and commit the agreed contract separately.
3. On a new implementation branch use `/implement ENG-142` only with trusted code.
4. Run `wis verify ENG-142` manually if necessary. Use `/verify ENG-142` for a read-only summary of that local evidence.

The plan commands request read-only behaviour. Configure actual permissions separately. The prompts are not an access control. Without OpenCode the CLI and npm demo exercise the same checks.

## GitHub Actions

See the [advisory workflow guide](docs/github-actions.md) for the pinned caller template, review boundaries and sandbox checklist. The reusable workflow runs only when called.

## Jira Cloud

Run from a repository with a WIS profile. Set WIS_JIRA_SITE to your HTTPS site (for example https://example.atlassian.net), WIS_JIRA_EMAIL to the account email and WIS_JIRA_TOKEN to its API token via a secret manager. Optionally set WIS_JIRA_CRITERIA_FIELD to a field such as customfield_12345. This adapter uses site-based Basic authentication, reads one issue and never writes to Jira.

```sh
wis import ENG-142
wis drift ENG-142 --json
```

Import creates .wis/ENG-142/{snapshot.json,draft.yaml,questions.json} and ignores local data. It refreshes the snapshot and questions but preserves any draft. Review unsupported rich text, resolve questions and write a complete contract under .engineering/work-items/ENG-142/work-item.yaml. Keep metadata.jiraDigest from the reviewed snapshot. Never commit private ticket text to a public repository. Run drift after the contract validates. On reimport reconcile changes before adopting the new digest printed by import.

Drift compares the selected fields (key, summary, structured description, parent key and optional criteria). Keep the site and field configuration consistent. Exit 0 means unchanged, 1 means changed or unlinked, 2 means invalid input and 3 means the check could not complete. Run imports outside pull request workflows. Credentials and raw snapshots do not belong in CI.

## GitHub Issues

Use a GitHub.com issue URL or a quoted repository reference. These examples use a fictional ticket. Public issues need no token. For private repositories supply WIS_GITHUB_TOKEN with read-only Issues access to that repository.

```sh
wis import 'example/service#42'
# Equivalent URL with a project-specific local key
wis import https://github.com/example/service/issues/42 --key ORDERS-42
```

The default key is GH-42. Choose a distinct key for another repository's issue 42. Each key has its own draft, snapshot and questions. Use the local key for OpenCode, verification and the PR marker (for example, Work-Item: ORDERS-42).

After review, keep both metadata.githubIssue and metadata.githubDigest from the draft when completing the work item. Run `wis drift ORDERS-42` against that reviewed contract. Drift reads the original repository and issue number automatically. It compares title and Markdown body, ignoring comments, labels, state and assignees. Changes in comments must be promoted to the issue body to affect drift. Jira and GitHub links are mutually exclusive. No PR imports, automatic ticket updates or comment writes.

Inspect source metadata and drafts before publishing. A private issue link can itself reveal confidential information. The CLI keeps import files local and cannot determine whether a public contract is appropriate.
