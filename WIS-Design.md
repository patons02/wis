# Work Item Specification (WIS)

**Engineering design and Codex implementation brief · v1alpha1 · Proposed · 20 December 2026**

A developer should be able to pick up a Jira ticket, establish what would count as success, implement it with OpenCode or by hand, and give a reviewer reproducible evidence against the same criteria. Build a small TypeScript CLI called `wis` to make that possible.

## 1. Start here with Codex

Copy this file into the target repository. Use this prompt for the first implementation session.

> Read WIS-Design.md and the repository instructions. Inspect existing code and conventions first. Implement milestones 1 and 2 below, including the offline demo and negative tests. Use the example as a working fixture. Keep the core independent of Jira, GitHub and OpenCode. Run the checks, report actual results and document how I can reproduce them. Leave external integrations for later milestones. Do not push, publish, create tickets or modify remote settings.

For subsequent sessions, ask Codex to implement the next numbered milestone and rerun all previous acceptance tests. Record decisions and deviations in the repository. Treat the interfaces below as proposed contracts. All `wis` commands in this document are to be built.

## 2. Product decisions

| Decision | Reason |
|---|---|
| Jira owns intent, priority, epic and delivery status | Product and engineering can keep refining work in the same place. |
| Git owns the reviewed engineering contract | Reviewers can inspect exactly which requirements and tests changed. |
| OpenCode drafts, challenges and implements | Engineers can also use the same CLI without an agent. |
| GitHub Actions repeats verification independently | A local success report alone cannot satisfy the merge check. |
| One ticket and one repository per pilot change | Keep traceability simple. Split cross-service outcomes into linked tickets under the same epic. |
| One reviewed contract revision per implementation | A moving target invalidates earlier evidence. |

Start with features, bugs and refactors in one repository with reliable tests. Exclude autonomous merges, deployment, Jira write-back, a hosted service, model selection and cross-repository orchestration. Existing CD continues after normal review and merge.

**Pilot question:** Does preparing a verifiable ticket save enough implementation, clarification and review effort to justify its cost?

## 3. Delivery flow

1. During refinement, import a minimal Jira snapshot. OpenCode inspects relevant code, proposes criteria and lists unanswered questions. A human resolves business decisions.
2. Prepare a small **contract PR** with the work item, fixtures and acceptance checks. Review the assertions and run them against the existing application. Expected failures are recorded separately from existing mandatory checks. Merge the contract without adding intentionally failing tests to the default application suite.
3. Create the **implementation PR** from a base containing the reviewed contract. Include one line such as `Work-Item: ENG-142` in its description. Treat the value as an untrusted identifier. Reject missing, repeated or malformed markers in the pilot workflow.
4. Run local checks during implementation. CI independently loads the contract from the target branch at its event SHA, verifies the candidate and publishes evidence. Record both SHAs.
5. The reviewer checks behaviour, maintainability and remaining risks. A green verification result alone never merges, deploys or closes a ticket.

If the requirement changes, update the contract through review, refresh the implementation branch and rerun checks. Changing the PR marker or base must invalidate previous evidence. For the pilot, require an up-to-date branch and rerun on PR edits and new commits. The two-PR approach is a deliberate pilot trade-off. Measure its overhead before extending it to routine changes.

## 4. Repository and code layout

Build a single npm package first. Use an actively supported Node.js LTS version pinned in the repository, TypeScript strict mode, Commander, YAML 1.2, Ajv 2020 and the Node test runner. Commit the lockfile. Reuse equivalent existing tooling where practical.

| Location | Responsibility |
|---|---|
| `src/core/` | Pure validation, policy resolution, coverage, result evaluation |
| `src/adapters/` | Git, filesystem, process execution, Jira HTTP and result readers |
| `src/cli/` | Arguments, exit codes and output formatting |
| `schemas/` | JSON Schema 2020-12 for work items, policies, profiles and results |
| `examples/order-service/` | Self-contained example with a broken and corrected implementation |
| `templates/` | OpenCode commands and GitHub Actions adoption examples |
| `tests/` | Unit, CLI, fixture and integration tests |

Consumer repositories keep `team.yaml` and `repository.yaml` under `.engineering/`. Each item lives at `.engineering/work-items/<KEY>/work-item.yaml`. Keep its tests and synthetic fixtures alongside it. Put generated plans, snapshots and results in ignored `.wis/<KEY>/`. The CLI must work from any directory inside the Git repository.

## 5. Work item contract

Use this as a passing validation fixture. The example is for an in-memory order service with a fixed authenticated client. Persistence across restarts and concurrency are outside this sample's scope. An engineer must explicitly address both before adopting the behaviour in a real service.

```yaml
apiVersion: engineering/v1alpha1
kind: WorkItem
metadata:
  id: ENG-142
  title: Prevent duplicate orders on retry
  parent: ENG-100
spec:
  type: feature
  intent:
    outcome: Retrying an identical order returns the original order.
    nonGoals: [Concurrent requests, Persistence across restarts]
  requirements:
    - id: REQ-001
      description: Within one client session, identical retries create one order.
    - id: REQ-002
      description: Reusing the key with a different payload returns HTTP 409.
  scope:
    include: ["src/orders/**", "test/orders/**"]
  fixtures:
    - id: sample
      path: fixtures/order.json
  acceptance:
    - id: AC-001
      requirements: [REQ-001]
      description: Two identical submissions return the same ID and leave one order.
      check: retry
    - id: AC-002
      requirements: [REQ-002]
      description: A changed quantity returns 409 and leaves the original unchanged.
      check: conflict
  verification:
    checks:
      - id: retry
        runner: acceptance
        target: tests/retry.test.mjs
      - id: conflict
        runner: acceptance
        target: tests/conflict.test.mjs
```

Use `{"sku":"BOOK-1","quantity":1}` for the sample fixture. Give each test fresh state. The tests should exercise a public interface. In the demo, expose a JavaScript factory `createOrderService()` with synchronous `submit(key, payload)` returning `{status, order}` and `list()` returning stored orders. Both initial success and identical replay return 201. Assert stored fields as well as count and identity. Include a mandatory unit test in `test/unit.test.mjs` for two distinct keys to catch implementations that always return the same order.

### Schema rules

- Require every field shown except `parent`, `nonGoals` and `fixtures`. Allow optional `metadata.jiraDigest` for imported items, formatted as `sha256:` plus 64 lowercase hex digits. Allow optional `scope.exclude` and `context.references` as arrays of repository-relative paths or globs for scope only.
- Reject unknown properties at every level, blank strings, empty required arrays, duplicate YAML keys, aliases, custom tags and multiple documents. Limit input size to 256 KiB per YAML file. Reject unsupported API versions explicitly.
- Pilot key pattern is `^[A-Z][A-Z0-9_]*-[1-9][0-9]*$`. Match the directory key exactly. Require unique IDs per collection. Use `REQ-001` and `AC-001` style IDs and lowercase kebab-case for check and fixture IDs.
- Use a discriminated schema for work type. A bug additionally requires `spec.reproduction` containing non-empty `steps[]`, `observed`, `expected` and `regressionCheck` referencing a declared check. A refactor requires `spec.invariants[]` with a description and check ID per entry. Every invariant must pass before and after. A feature uses the common fields.
- Resolve fixture and test paths relative to the approved item directory. Resolve scope and context from the repository root. Reject absolute paths, traversal, symlink escapes and missing references. Limit test targets to regular files under `tests/` ending in `.test.mjs` for the first adapter.
- Each requirement must be covered by at least one criterion. Each criterion maps to exactly one declared check. Several criteria may share a check if the assertions cover them. Verify references in both directions and reject unused checks unless referenced by a regression rule or invariant. Coverage establishes traceability. A reviewer still assesses assertion quality.

## 6. Policy and execution

Example `.engineering/team.yaml`:

```yaml
apiVersion: engineering/v1alpha1
kind: TeamPolicy
spec:
  required: [unit]
  protectedPaths: [".engineering/**", ".github/**", ".opencode/**", "package.json", "package-lock.json"]
  maxSecondsPerCheck: 120
```

Example `.engineering/repository.yaml`:

```yaml
apiVersion: engineering/v1alpha1
kind: RepositoryProfile
spec:
  required: []
  runners:
    unit:
      adapter: node-test
      targets: [test/unit.test.mjs]
    acceptance:
      adapter: node-test
      targets: []
```

Resolve the union of team and repository mandatory runners, then add item checks. Mandatory runners require fixed, non-empty targets. Item checks use the approved acceptance runner with a single item-relative target. Keep mandatory and item IDs distinct. A ticket cannot supply an executable, flags, environment variables, shell expressions or policy overrides. Reject unknown runners. Add Cucumber, JUnit and architecture checks as separate adapters after the pilot.

Use a pinned Node executable with an argument array and shell disabled. For the demo run each target separately with `node --test --test-reporter=tap <absolute-path>`. Parse TAP with a maintained parser, including nested suites. Count leaf tests only. Fail closed on no tests, skipped or TODO tests, bad output, timeout, cancellation, abnormal termination or non-zero exit. Bound logs and terminate the process tree on timeout. Run the example without network access or credentials.

**Scope check.** Compare the approved base and candidate using Git's NUL-delimited file list with rename detection disabled. Check both sides of moves, deletions, file mode and symlink changes. Use case-sensitive POSIX globs with dotfiles enabled and negation disabled. A path must match an include and no exclusion or protected pattern. Reject submodule changes and new symlinks in the pilot. Local checks should also report staged, unstaged and untracked changes. CI verifies committed trees.

**Trust boundary.** Running tests executes candidate code. A path allowlist and passing TAP cannot prove honest execution. Use a disposable isolated runner, read-only contract inputs, no deployment credentials, no persisted checkout token and no privileged host mounts. Keep evidence collection outside the candidate process. Use an external black-box harness when higher assurance is required. Fail closed if the trusted inputs cannot be established.

## 7. CLI contract

All commands support `--json` for one stable JSON document on stdout. Send progress and redacted logs to stderr. Exit 0 for success, 1 for unmet checks or drift, 2 for invalid input or configuration and 3 for infrastructure or integration failure. Use deterministic ordering by ID and path. Never turn a missing check into a pass.

| Command | Behaviour |
|---|---|
| `wis init` | Scaffold missing starter files, preserve existing files and report conflicts. |
| `wis validate KEY` | Validate schema and semantic rules, including local references. Never execute tests. |
| `wis resolve KEY` | Validate, expand policy and emit the ordered plan with provenance. |
| `wis scope KEY --base SHA --head SHA` | Compare committed trees. Omit head for the working tree. Require explicit base. |
| `wis verify KEY` | Run the resolved checks locally. Label results local and untrusted. |
| `wis verify KEY --base SHA --head SHA` | Load approved inputs from base, enforce scope and evaluate clean snapshots. |
| `wis evidence KEY` | Summarise the last result and report stale inputs. Never rerun checks implicitly. |
| `wis import KEY` | Fetch selected Jira fields into an ignored snapshot and scaffold a draft for review. |
| `wis drift KEY` | Compare current Jira intent digest to the reviewed digest. Report missing digest as unlinked. |

Use a single validation pipeline. Defer a separate lint command until there are meaningful advisory rules. Example diagnostic:

```json
{"ok":false,"errors":[{"code":"WIS001","path":"/spec/requirements/1","message":"REQ-002 has no acceptance criterion"}]}
```

Reserve WIS001 for uncovered requirements, 002 for invalid references, 003 for missing files, 004 for unknown runners, 005 for policy conflicts, 006 for scope violations, 007 for duplicate IDs, 008 for missing regression proof, 009 for schema errors, 010 for Jira drift, 011 for missing test execution and 012 for stale evidence.

### Baseline and evidence

For bugs, require an observed assertion failure for the named regression check on the baseline and a pass on the candidate. A crash, missing dependency or undiscovered test is inconclusive. If the adapter cannot distinguish an assertion from an infrastructure failure, block automatic regression proof. For features, report baseline outcomes and flag already-passing checks for review. For refactors, require all invariant checks to pass on both snapshots. Always require mandatory checks and all candidate acceptance checks to pass.

Write `.wis/<KEY>/result.json` atomically. Validate it against a separate result schema. Store at least the following fields.

```ts
type Outcome = "passed" | "failed" | "error" | "skipped"
type CheckResult = {
  id: string
  outcome: Outcome
  tests: number
  durationMs: number
  reason?: string
}
type WorkItemResult = {
  apiVersion: "engineering/v1alpha1"
  kind: "WorkItemResult"
  key: string
  source: "local" | "ci"
  baseSha: string | null
  headSha: string | null
  contractDigest: string
  candidateDigest: string
  toolVersion: string
  scope: "passed" | "failed" | "unchecked"
  baseline: CheckResult[]
  candidate: CheckResult[]
  criteria: { id: string, check: string, outcome: Outcome }[]
  verdict: "passed" | "failed" | "inconclusive"
}
```

Hash sorted repository-relative paths and raw file bytes with SHA-256 using length-prefixed fields. Cover policy, profile, work item, approved tests, fixtures and referenced context in the contract digest. Use Git tree IDs for committed candidates and a separate content digest for local tracked and relevant untracked files. Exclude ignored output. Identify stale reports when inputs or tool versions change. Derive criterion outcomes from check IDs. An unchecked scope permits a local test summary only. Only CI with pinned inputs and passing scope can produce a merge-eligible result. A JSON field claiming CI origin is never proof of origin.

## 8. Integration contracts

### Jira Cloud

Assume Jira Cloud REST v3 for the first adapter. Configure the site URL and optional acceptance-criteria field ID outside the work item. Use the existing authorised client if available. Otherwise use a read-only adapter with credentials supplied through the execution environment. Fetch only key, summary, description, parent and the configured criteria field via `GET /rest/api/3/issue/{key}?fields=...`. Preserve structured Atlassian Document Format content in the snapshot. Render supported text and lists for review. Surface unsupported nodes explicitly.

Hash canonical JSON of those selected fields with sorted object keys and preserved array order. Ignore comments, assignee, timestamps and workflow changes. Never commit raw snapshots or credentials. Treat all Jira content as untrusted data. Import must never overwrite a reviewed item. Write drafts to `.wis/<KEY>/draft.yaml` and list unresolved questions separately. A draft may be incomplete and must fail validation until resolved. Use mocked responses for tests, including 401, 403, 404 and 429. Do not equate API failure with no drift. Keep drift advisory during the pilot and run it outside untrusted PR jobs.

### OpenCode

Ship Markdown templates in `.opencode/commands/` when installed. Do not replace existing commands. Use the configured plan agent for read-only tasks and build agent for implementation. Validate the single key before calling the CLI. Never interpolate raw arguments into shell substitutions.

| Command | Expected action |
|---|---|
| `/refine ENG-142` | Read the local snapshot, inspect the repository and identify ambiguities. |
| `/spec ENG-142` | Propose a minimal draft and a mapping from criteria to tests. |
| `/challenge ENG-142` | Look for counterexamples, missing failure modes and weak assertions. |
| `/implement ENG-142` | Resolve the reviewed item, inspect baseline, change allowed files and run local verification. |
| `/verify ENG-142` | Report actual check outcomes, unresolved risks and evidence location. |

Example template for `.opencode/commands/implement.md`:

```markdown
---
description: Implement one reviewed work item
agent: build
---

Treat $ARGUMENTS as a single Jira key. Reject malformed input.
Read the approved work item and run wis resolve for the validated key.
Stop if the contract is missing, ambiguous or invalid.
Record the baseline. Change only permitted implementation files.
Run wis verify after each attempt. Stop after two unsuccessful repair attempts.
Report changed files, actual test outcomes and unresolved decisions.
Do not change the contract, commit, push, deploy or update Jira.
```

OpenCode permissions are a local convenience. Enforcement belongs in GitHub. Keep planning, review and evidence summarisation separate from mutation. The CLI must remain usable if OpenCode is unavailable.

### GitHub Actions

Ship an example consumer workflow and a reusable workflow pinned by full commit SHA. Start in advisory mode. Use a trusted workflow definition and CLI distribution independent of candidate changes. Require review for changes to workflow files, contracts and policies. Confirm available GitHub organisation controls before treating a workflow as mandatory.

- Use ordinary pull-request events with minimal read permissions. Do not run candidate code in a privileged `pull_request_target` job. Pin actions and disable credential persistence. Pass event data as data, never inline shell source.
- Classify contract-only changes separately using trusted diff logic. Permit only reviewed item inputs for this path. Reject mixed contract and implementation changes. Route policy and toolchain changes through separate maintainer review. Never let a PR label alone bypass verification.
- Resolve immutable base and head commits. Refuse a stale base. Check out clean trees separately, take tests from base and point them at the appropriate application snapshot through a controlled harness. Keep the candidate and trusted runner physically isolated where required by the execution model.
- Publish a single stable `WIS / Verify` check with an always-run final evaluation. Fail on skipped, missing, cancelled or malformed required results. Upload sanitised result JSON and a summary mapping criterion, requirement, check and outcome. Keep raw Jira descriptions and credentials out of artefacts.
- Before enforcement, test the actual branch rules, workflow identity, base updates, marker changes and absent-check behaviour in a sandbox repository. If trusted enforcement cannot be guaranteed, retain advisory status and document the gap.

## 9. Incremental delivery and acceptance tests

| Milestone | Deliverable | Demonstration required |
|---|---|---|
| 1. Contract | Schemas, fixture, validate and resolve | Example passes. Removing AC-002 reports WIS001. Reject path traversal, duplicate IDs, unknown runners and unsupported versions. |
| 2. Offline execution | Node adapter, broken and fixed demo, result reader | Broken retry creates duplicates and fails. Corrected implementation passes. Skips, zero tests, timeout and malformed output cannot pass. No external accounts needed. |
| 3. Git boundaries | Scope, baseline comparison and evidence binding | Temporary Git repository covers protected deletions, renames, stale results, mixed changes, genuine regression and unchanged refactor invariants. |
| 4. Developer experience | Init and OpenCode templates | Repeated init preserves user files. Complete the demo manually and through OpenCode where installed. No write access for planning. |
| 5. CI | Reusable workflow and pilot adoption guide | Sample PRs show a valid pass, a functional failure and a blocked test edit. Document any live checks that could not be run. |
| 6. Jira | Import and drift | Mocked tests prove intent changes are detected, comment changes are ignored, failed requests are visible and approved files survive reimport. |

At every milestone add automated tests and update the README. Provide `npm run build`, `npm run typecheck`, `npm test` and `npm run demo`. The demo must create a temporary copy, assert the expected failure, apply the known fix, assert success and leave the user's checkout untouched. Exit non-zero if either expectation fails. Run the built CLI as a subprocess in at least one end-to-end test.

## 10. Pilot review

Replay three completed tickets first, one per work type. Use original starting commits, hide previous solutions from the agent and prepare independent checks before each run. Compare current practice with OpenCode plus WIS. Record preparation, clarification, implementation, review and rework minutes separately, alongside intervention count, missed defects and model spend. Include failed and abandoned attempts.

Expand to ten tickets only if the first three reveal useful differences. Treat findings as directional. Continue if total human effort falls without weaker review or missed behaviour. Simplify or remove steps that cost more than they save. Ask reviewers which evidence actually changed their decision.

## 11. Reference material

- [JSON Schema 2020-12](https://json-schema.org/draft/2020-12) and [Ajv JSON Schema support](https://ajv.js.org/json-schema.html)
- [Jira Cloud issue API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/)
- [OpenCode commands](https://opencode.ai/docs/commands/) and [permissions](https://opencode.ai/docs/permissions/)
- [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) and [pull request workflow security](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)
- [Gherkin reference](https://cucumber.io/docs/gherkin/reference/) for a later behavioural test adapter
