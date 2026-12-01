# Decision: coverage-based claim skipping is removed

Date: 2026-11-30
Item: "Investigate coverage-based skipping, then keep it or remove it" in `docs/TODO.md`.

## Decision

Remove the code. Keep the full rerun of carried claims.

The skip did not save time or cost, because it never skipped a claim.
In the runs that exist, every proof run ran every test claim.

## Numbers

Source: `~/.awb/awb.db` (read only) and `~/.awb/logs/*.jsonl`.

| Measure | Value |
| --- | --- |
| Gate results | 123 |
| Tasks with a gate result | 67 |
| Consecutive gate pairs on one task | 56 |
| Pairs where both gates have the same head sha | 35 |
| Gate rows that carry a `kept` sha | 0 |
| Task folders with `passes.json` | 7 |
| `passes.json` files that are `{}` | 7 |
| `proof/claim-files.json` files | 7 |
| `claim-files.json` files that are `{}` | 7 |
| Gate results since the feature landed (2026-11-24T23:28Z) | 10 |
| Consecutive gate pairs since then (3 of them share the head sha) | 4 |
| Pairs since then with a kept claim | 0 |

Test run time that the skip could avoid:

| Measure | Value |
| --- | --- |
| Head test runs measured | 26 |
| Median | 3.1 s |
| p90 | 99.5 s |
| Largest | 917.6 s |

The skip needs two runs on one task to save anything. A skip on the median run saves about 3 s of a 176 s attempt. The largest possible saving in the whole history is bounded by the 26 measured head runs, which total 1688 s over about 70 245 s of attempts. The skip fired zero times, so the real saving is 0 s and 0 USD.

## Why the skip did not fire

- `NODE_V8_COVERAGE` is written into the shell command of `runRepoTests`. Only the head run (`name === "junit"`) sets it. The Node test claims that ran are vitest and pytest. Both write `{}`.
- For Python claims this is expected: V8 coverage cannot see Python. The TODO item says Python has no list.
- For the one vitest task (`8a78d26f`) the cause is not known. It wrote `{}` for every claim. `prove` then saved `passes.json = {}`, and the next run had nothing to keep.
- A claim also needs `git diff --name-only <sha>..HEAD`, a stable test hash and the same task folder. Three of the four recent same-sha pairs had all of that and still kept nothing.

## What was removed

- `packages/daemon/src/prove.ts`: `NODE_V8_COVERAGE`, `claim-files.json`, `readPasses`, `savePasses`, `keptClaims`, `changedSince`, the kept log line, `kept.json`, the `skip` arguments and the `all` argument.
- `packages/daemon/src/gate.ts`: `kept` on `GateInput` and `GateRow`, and the "kept from <sha>" text.
- `packages/daemon/src/task-routes.ts`: the `all` body field.
- `packages/cli/src/main.ts`, `packages/cli/src/help.ts`: the `--all` flag.
- `packages/daemon/src/claim-files.ts` and `packages/daemon/test/claim-files.test.ts`: deleted.
- `docs/plan-proof-cost.md`: deleted. It plans the removed code.

Kept: `carriedClaims` in `task-helpers.ts`. A carried claim always runs in full.

## When to bring it back

Bring it back only when a measured run shows a skip. Measure `kept.json` in task folders first. Add the feature when at least one real run shows a non-empty `kept.json`, and the saved time is more than 10% of the attempt.
