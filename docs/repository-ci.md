# Repository checks

[CI](../.github/workflows/ci.yml) runs on pull requests, pushes to main and manual dispatch. This is separate from the reusable WIS consumer workflow. No repository secrets or bot setup are required.

**Typecheck and tests** uses the Node version in .nvmrc. It runs the TypeScript check, builds the CLI and runs the full Node test suite including the offline demo. The final step compiles two clean snapshots of the checked-out commit and verifies WIS-1 and its evidence. This smoke test does not replace a ticket's own baseline and candidate comparison. Pending acceptance tests such as WIS-2 stay outside the default suite.

**Danger** runs on pull requests only. It compares the base SHA with the checked-out merge result using local Git and reads the PR description from the event file. Read findings in the Actions job summary and log. It does not post comments or require a write token.

- Added or modified files in .wis/ fail the check. Remove them from the PR and review whether private data was exposed. Deleting tracked local data is allowed.
- Warnings flag missing or ambiguous work item markers, unexplained test coverage, mixed contract and implementation edits, and changes needing policy or schema review. Previously committed acceptance tests can cover implementation changes without a new test diff.
- A marker is a review hint. Danger does not establish that a contract is valid or approved.

## Run locally

From the repository root with Node 24 and a trusted checkout:

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run selftest
npm ci --prefix ci/danger --ignore-scripts
ci/danger/node_modules/.bin/danger local --base origin/main --dangerfile ci/danger/dangerfile.js --text-only --failOnErrors
```

Fetch origin/main first if needed. Local Danger checks committed changes. Add --staging for staged changes. Without a GitHub event file the PR description is empty. Danger has its own lockfile to keep review dependencies out of the WIS compiler and snapshot builds.

Treat both jobs as checks on contributor code. A PR can change the workflow or Dangerfile. Keep maintainer review for these files. Required checks and branch protection are configured separately in GitHub.
