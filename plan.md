# Plan: awb pause

## Brief

Add `awb pause`. It lets the current task of each active run end, and then it starts no next task. The run ends with the reason `paused`. When the daemon starts again, it resumes each paused run from its first `waiting` task, the same as a run that a restart stopped.

The flow for a restart:

1. `awb pause`
2. `awb daemon stop --when-idle`
3. `awb daemon start`. The daemon resumes the paused runs. With `AWB_AUTORESUME=0`, run `awb run --all-stopped`.

`awb stop <stack> --after-task` keeps the reason `stopped by you`. A restart does not resume that run.

## Changes

- `packages/daemon/src/stacks.ts`: add `PAUSED = "paused"`. `restartedStacks()` and `markResumed()` also match runs with the reason `paused`.
- `packages/daemon/src/runner.ts`: the soft stop keeps a reason for each stack. `stopAfterTask(stackId, reason)` takes the reason. Add `pauseAll()`.
- `packages/daemon/src/task-routes.ts`: add `POST /api/pause`.
- `packages/cli/src/main.ts`, `help.ts`, `README.md`: add `awb pause`.

## Tests

### Unit

- `packages/daemon/test/restart.test.ts`: `pauseAll` lets the current task end, starts no next task, and gives the reason `paused`. Then `resumeStopped` starts the run again from the next `waiting` task.

### Manual

1. Start a stack with 2 or more tasks: `awb run <stack>`.
2. Run `awb pause`. The output shows the run and says that it ends after the current task.
3. Run `awb daemon stop --when-idle`. It waits until the current task ends.
4. Run `awb daemon start`, then `awb stacks`. The run is `running` on the next task.
