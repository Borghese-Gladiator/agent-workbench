# Plan: proof run and proof cost

## Brief

docs/TODO.md has defects in the proof run and the proof cost.

1. The `awb prove` client can stop on a body timeout during a long run.
2. Two proof runs can write the same seed folder at the same time.
3. No code checks the dark screenshot at 1440px that `build-ui.md` asks for.
4. Proof does not show that a test fails on broken code (mutation step).
5. The test writer timeout has no group of limits for the model, the turns and the cost.
6. The base run repeats when its inputs did not change.

The change touches the CLI stream reader, the seed folder, the gate, the writer and the base run.

## Changes

1. `packages/daemon/src/task-routes.ts`
   - The keep-alive line already goes out on a proof stream. Read the interval from `AWB_BEAT_MS`, default 30000. The code no longer waits 30 s to prove that the line resets the client idle timeout.
2. `packages/daemon/src/seed.ts`
   - Lock the seed folder with a lock file, the same way `home.ts` takes the daemon lock. A second run waits, then uses the published cache. A stale lock older than 10 minutes is removed.
   - Publish the cache with one `renameSync`. Keep the existing catch for a lost race.
3. `packages/daemon/src/gate.ts`
   - Add the claim field `screenshot`. A claim with `screenshot: true` needs the file `proof/screens/<id>.png`, in dark mode at 1440px.
   - `GateInput` gets `darkShot(id)`. A missing file adds the reason `no dark screenshot at 1440px`.
   - Export `claimSpecs(report, id)` and `reportSpecs(report)` for the base cache.
4. `packages/daemon/src/stacks.ts`
   - `validateTasks` accepts `screenshot: true` and no other value.
5. `packages/daemon/src/prove.ts`
   - `claimsMarkdown` says which claim needs the dark screenshot, and where to save it.
   - `gateFromDisk` passes `darkShot` and merges the base reports of the cache.
   - The base run runs only for a claim that passes on the head commit, when its base result is not in `proof/base/`.
   - `runBaseTests` saves one base report for each claim at `proof/base/<id>.json` with the test hash and the base sha.
6. `packages/daemon/src/writer.ts`
   - `writerLimits(env)` reads `AWB_WRITER_MODEL`, `AWB_WRITER_MAX_TURNS` and `AWB_WRITER_MAX_USD`. No value and no flag. A bad value throws before the session starts.
   - `runClaude` adds the matching `claude` flags.
7. `packages/daemon/src/main.ts` reads `writerLimits()` at daemon start, so a bad value stops the daemon at once.
8. `packages/cli/README.md` lists the new settings.
9. `packages/cli/playbook.md` and `packages/cli/skills/build-ui.md` name the `screenshot` claim field.

## Not changed

- The coverage-based skip (`claim-files.ts`, `passes.json`, `carriedClaims`).
- The mutation step for a browser claim. The base run needs the app at the base commit for that. It is the same work as "Before and after screenshots" in the PR body section, and that item is blocked. This item is reported as partial.

## Tests

### Unit

- `packages/daemon/test/prove-tests.test.ts`
  - the writer has no limit flag when no setting is set
  - the writer has `--model`, `--max-turns` and `--max-budget-usd` when a setting is set
  - a bad value throws `AWB_WRITER_...` with the value before the session
  - the second proof with the same test hash and the same merge base does not run the base commit
  - a changed test file runs the base commit again
  - two `seedCache` calls at the same time run the seed command once
  - a claim with `screenshot` fails the gate when the file is missing, and passes when it exists
- `packages/daemon/test/gate.test.ts`
  - `darkShot` false gives `no dark screenshot at 1440px`
- `packages/daemon/test/attach-proof.test.ts`
  - a proof stream sends a keep-alive line, and the client reads the result after a wait longer than its idle timeout

Run: `npm test`

### Manual (backend: node script)

A node script starts the daemon with a stub writer that sleeps. It runs `awb prove` with `AWB_BEAT_MS=100`. Assert that the output has the claim table and the gate result, and that the client does not print a timeout error. Then run two `awb prove` commands at the same time on two tasks of one repo with a `## seed` section. Assert that the seed command runs one time, and that both proofs pass.
