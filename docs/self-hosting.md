# Develop WIS with WIS

Use a trusted checkout, Git, Node.js 24, npm and OpenCode 2. The checked-in .engineering profile and .opencode commands are specific to this repository. Skip wis init and npm link here. OpenCode must have a model configured for interactive development. No model credentials are needed for the CLI or command-discovery checks.

## First run

```sh
npm ci --ignore-scripts
npm run opencode:check
npm run --silent wis -- doctor
npm run --silent wis -- verify WIS-1
npm run selftest
```

If you need the OpenCode 2 CLI, install @opencode/cli@2 and check `opencode --version`. The command check starts a short-lived loopback server and waits for command discovery. It does not send a model prompt. The WIS wrapper rebuilds the CLI from src in this checkout. Keep dist disposable. Run the wrapper serially. Selftest compiles clean snapshots of HEAD and verifies the completed doctor ticket. It does not check uncommitted edits.

## First feature for you to build

WIS-2 is an intentionally unsolved work item. It asks for a compact `wis show KEY` command. Its acceptance tests live outside the usual npm test glob so the default suite stays green while the item is pending.

1. Create a branch from this clean checkout with `git switch -c feature/wis-show`. Start `opencode` at repository root.
2. In the interactive terminal, enter `/wis-start`, then `/wis-challenge WIS-2`. Inspect the contract and its two-file scope before proceeding.
3. Enter `/wis-implement WIS-2`. Expect three failing assertions before the edit. Review tool requests. The command asks the model to implement the change, rebuild, run the checks and leave a diff. It cannot guarantee model behaviour.
4. Run `/wis-verify WIS-2`. In a fresh session use `/wis-review WIS-2` and inspect the diff yourself. Use the interactive slash menu. A literal slash string sent through opencode run may be forwarded as plain prompt text.
5. Before committing, run these checks from the root. Save the base SHA for the next step.

```sh
base=$(git rev-parse HEAD)
npm run --silent wis -- verify WIS-2
node dist/cli/index.js scope WIS-2 --base "$base"
npm run typecheck
npm test
git diff
git status --short
```

After you commit the implementation, compare both snapshots in the same shell:

```sh
head=$(git rev-parse HEAD)
npm run --silent wis -- verify WIS-2 --base "$base" --head "$head"
node dist/cli/index.js evidence WIS-2 --base "$base" --head "$head"
```

Check the baseline failures, candidate passes and scope. Include a standalone `Work-Item: WIS-2` line in the PR body. The consumer CI workflow is opt-in. The CLI never pushes or merges.

## Work from a real issue

Use `/wis-import owner/repository#42` or `/wis-import ENG-142` for a configured Jira account. Prefer running imports in a separate terminal when credentials are needed. Avoid giving the agent access to tokens. Review the local snapshot before sharing its contents with a model. Public issues require no GitHub token.

Use the returned key, e.g. `/wis-refine GH-42`, then `/wis-spec GH-42`. For a local feature without a tracker, describe the goal to OpenCode and use a new key with /wis-spec. The scaffold command creates incomplete YAML and one failing placeholder. Replace the placeholder with meaningful behaviour tests. No raw ticket text should be published without review.

Run /wis-challenge, validate the contract and check the failure before committing it separately from implementation. Start implementation from a clean branch containing the reviewed contract. The scope check compares against that base. Use `npm run --silent wis -- list` and `npm run --silent wis -- status GH-42` to inspect local progress. Local status and Git evidence are separate.

## Trust and limits

- Use local verification on trusted code only. The local runner executes tests with your OS privileges. Prompts are instructions, not a sandbox.
- The wis-typescript build profile is restricted to the WIS toolchain. Run npm ci in the verifier first. For each Git snapshot WIS checks package.json, package-lock.json and tsconfig.json against the verifier, copies the matching installed dependency set and runs the fixed TypeScript compiler. It never installs candidate dependencies or runs candidate npm scripts. Toolchain changes need separate review and matching verifier pins.
- With Docker isolation enabled the build uses a read-only source mount and a writable dist mount. The test container mounts the compiled snapshot read-only. Smoke checks are intentionally smaller than npm test. Always run the full suite separately.
- To replay development of WIS-1 with preserved history, run `npm run selftest -- BASE_SHA HEAD_SHA` with the full contract and doctor implementation commit IDs. This also requires the original baseline assertion failure.

### Reproduce the original WIS-1 comparison

If your clone includes the original PR commits, run this from the self-hosting checkout after installing dependencies:

```sh
npm run selftest -- 10d9195d6a5c7fc9391a92300469052b28ee2f6e9fc5513dcd9a4b3212059239 19b27befba7f83eb368674256f45a5a074235e800e42a9949ebb4fddead5f412
```

The first revision contains the tests and no doctor command. The second adds doctor within the agreed scope. In a shallow clone or after a squash merge, use the no-argument selftest to check the current committed build instead.
