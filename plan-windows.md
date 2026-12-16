# Plan: the Windows section of docs/TODO.md

## Brief

Two code items from the "Windows" section of `docs/TODO.md`, and one item by reading only.

1. One path module. All platform and home-folder code moves to `packages/daemon/src/paths.ts`. A test fails when another file reads `process.platform` or `os.homedir`.
2. Claude writer sessions survive a daemon restart. `run()` records each child in the leftover file, and forgets it when the child ends.
3. Hook console window. The item needs a real Windows machine. This work only reads the code and reports.

## Changes

1. `packages/daemon/src/paths.ts` (new, replaces `platform.ts`)
   - Move `WIN`, `hide`, `needsShell`, `basenameOf`, `killTree`, `openCommand`, `commandOf`.
   - Add `isWindows`, `homeDir`, `samePath`, `containsPath`, `toRulePath`. Each one takes an optional `platform` argument, so the tests run on every OS.
2. Update every importer: `cost.ts`, `process.ts`, `notify.ts`, `task-helpers.ts`, `runner.ts`, `cli/main.ts`, `cli/launch.ts`, `cli/home.ts`, `cli/wt.ts`, `cli/doctor.ts`, `e2e/harness.ts`.
   - `launch.ts` drops its own `toRulePath`. `home.ts` drops its own `same`. `wt.ts` drops its own platform compare.
3. `packages/daemon/src/process.ts`
   - `run()` calls `remember(child.pid)` after the spawn, and `forget(child.pid)` when the child closes.
   - `startApp` keeps its calls.
4. Tests
   - Rename `platform.test.ts` to `paths.test.ts`, and import from `paths.ts`.
   - Add tests for `samePath`, `containsPath`, `toRulePath`, `homeDir`.
   - Add the guard test: no file under `packages/*/src`, `packages/*/test` or `e2e` reads `process.platform` or `homedir(`. `paths.ts` is exempt.
   - Add a restart test: a `run()` child is in the leftover file, `killLeftovers` ends it, and a finished child leaves no record.

## Tests

### Unit

- `node --test packages/daemon/test/paths.test.ts`
- `node --test packages/daemon/test/restart.test.ts`
- `node --test packages/daemon/test/stop.test.ts`
- `npm test`

### Manual

- None. The Windows run is not possible here. The e2e claim "the e2e tests pass on Windows" stays open.
