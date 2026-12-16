# Plan: remove coverage-based claim skipping

## Brief

The TODO item "Investigate coverage-based skipping, then keep it or remove it" asks for numbers first.
I measured the numbers from `~/.awb/awb.db` and `~/.awb/logs`.
The skip saved no time and no cost, because it never skipped a claim.
The code goes.

Measurement:

- 123 gate results, 67 tasks, 56 consecutive gate pairs on one task.
- 0 gate rows carry a `kept` sha. The skip never fired.
- 7 task folders have `passes.json`. All 7 are `{}`. 7 `proof/claim-files.json` files exist. All 7 are `{}`.
- The only Node task that ran after the feature landed (`8a78d26f`, vitest) wrote `passes.json = {}`.
- Since the feature landed on 2026-11-24, 10 gate results ran. 4 pairs of consecutive gates exist. 3 pairs share the head sha, and still no claim was kept.
- The head test run of a Node claim takes about 3 s at the median and 100 s at p90. The skip must fire to save that time. It did not fire once.

## Changes

1. `packages/daemon/src/prove.ts`: remove `NODE_V8_COVERAGE`, the `claim-files.json` write, `readPasses`, `savePasses`, `keptClaims`, `changedSince`, the kept log line, the `kept.json` write, the `skip` arguments, and the `all` argument. Run every test claim on every proof run.
2. `packages/daemon/src/gate.ts`: remove `kept` from `GateInput` and `GateRow`, and the "kept from <sha>" text in `claimTable`.
3. `packages/daemon/src/task-routes.ts`: remove the `b.all` argument.
4. `packages/cli/src/main.ts` and `packages/cli/src/help.ts`: remove the `--all` flag.
5. Delete `packages/daemon/src/claim-files.ts` and `packages/daemon/test/claim-files.test.ts`.
6. Delete `docs/plan-proof-cost.md`. It plans the removed code.
7. `packages/daemon/test/prove-tests.test.ts`: replace the kept-claim test with a test that a second proof run runs the claim again.
8. `packages/daemon/test/gate.test.ts`: remove the kept-claim test.

Kept: `carriedClaims` in `task-helpers.ts` and the full rerun of carried claims.

## Tests

### Unit

- `prove-tests.test.ts`: a second `prove` with no change runs the test claim again. It does not read a saved pass.
- `prove-tests.test.ts`: a change to a loaded file makes the gate fail on broken code. This test stays, without its kept assertion.
- `gate.test.ts`: every row comes from the report.

### Manual

Backend. Run a python test script:

1. Run `npm test`. Check that every test passes.
2. Run `npm run e2e`. Check that every test passes.
3. Run `awb prove --all` on a task. Check that it runs the proof as for `awb prove`, because the CLI ignores an unknown flag.
