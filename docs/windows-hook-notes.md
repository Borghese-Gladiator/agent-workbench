# Hook console window on Windows: what the code shows

The item asks for a real Windows machine. This file records only what the code shows.

## What starts the hook process

- `packages/cli/src/launch.ts` `awbSettings` writes one hook entry for each of `HOOK_EVENTS`.
- `PreToolUse` and `PostToolUse` have matcher `*`. Each tool call runs the command one time.
- The command is `node --disable-warning=ExperimentalWarning <hook-send.ts>`.
- Claude Code starts that command itself. `awb` sets no spawn options for it. No `windowsHide` reaches it.

## What the code cannot decide

- Windows `CreateProcess` makes a console window for a console process when the parent has no console, or when the creation flags say so. Claude Code chooses the flags. We do not control them.
- The command string goes through the shell on Windows, because `hookCommand` quotes with `quote` from `run-md.ts`. That function writes POSIX single quotes. On Windows `cmd.exe` does not read `'...'` as a quote. A path with a space can break. This is a separate defect, and it shows on Windows only.
- Therefore the code cannot answer "does a window open". A run on Windows must answer it.

## Option if a window opens

1. Start one long-lived sender process from the `SessionStart` hook, and keep it alive with a pipe or a lock file.
2. Send each event to that process over a local socket.
3. Keep `blockReason` and the exit code 2 path. A process that blocks must return to Claude Code on the same tool call, so the blocking check stays in a short process or in an HTTP hook.
4. Or use an HTTP hook: Claude Code posts the payload to the daemon, and the daemon answers with the block decision.

The `blockReason` rule for `gh pr create` and `gh pr ready` stays in every option.

## Status

Open. Needs a Windows machine.
