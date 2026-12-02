# TODO

`awb` is a tool for one person. Keep every skill. Keep `archive/`. Do not delete an item unless the work is done.

## How to read this file

- `[ ]` is open work. `[x]` is done. Move a done item to the end of its section, or delete it when its claims pass.
- Each item names its claims for the proof. A task is done when each claim passes.
- Decisions that are already made are marked **Decided**. Do not ask about them again.
- Items marked **Blocked by** wait for another item. Do the other item first.
- A done item names its PR. PR 77 to PR 83 merged on 2026-11-30.

## Decided

- Video is not uploaded to GitHub. The video stays on disk and plays in the web UI.
- A PR gets screenshots only. A screenshot uploads with the same `gh` login that opens the draft PR.
- A PR is always a draft. Only the user moves it out of draft.
- One task is the default. A stack is the exception.
- All skills stay. One plugin, one top-level `skills/` folder.
- The run file `<repo>.run.md` and the rules file `<repo>.md` stay as two files. The daemon reads the run file. The launcher adds the rules file to the playbook.
- Windows support stays. Path code goes in one module.
- Coverage-based claim skipping is removed. The skip never fired in 123 gate results. See `docs/coverage-skip-decision.md`. To bring it back, a real run must keep a claim and save more than 10% of the attempt.

## Order of work

1. Add `## checks` to the run files of app, fender and k-repo (section "Klaviyo repos").
2. Run one real fix in each Klaviyo repo (section "Klaviyo repos").
3. Run the Windows claims on a Windows machine (section "Windows").
4. The rest, in any order.

## Proof run

- [ ] **Proof does not show that a test fails on broken code.** A pass on the first run does not show that the test can fail. The base run shows that a test fails on the old code, but only for a new test. Add a mutation step: break the changed code on a copy, run the tests, and require a failure. PR 78 skipped this item, because a browser claim needs the app at the base commit. PR 80 now starts the app at the base commit for the before screenshots. Try to reuse that run.
- [x] **`awb prove` client stops after a body timeout.** The client retries a cut stream up to 4 times, and the daemon sends keep-alive bytes (`AWB_BEAT_MS`, 30 seconds). `awb ship` makes one try, because a replay could open a second PR. A run of 321 seconds ended with the gate result in the client output. PR 78.
- [x] **The test writer times out under machine load.** `AWB_WRITER_TIMEOUT_MIN` sets the limit. A retry writes only the missing claims. PR 78.
- [x] **Two `awb prove` runs overlap on one seed folder.** Each cache key has a lock file with a 10 minute stale limit. Two builds at the same time run the seed command once. PR 78.
- [x] **No gate for the dark screenshot.** A claim with `screenshot: true` fails the gate with "no dark screenshot at 1440px" when `proof/screens/<id>.png` is missing. PR 78.

## PR body and evidence

Goal: `awb ship` makes a PR like https://github.com/klaviyo/fender/pull/77123. The PR has a clear before and after screenshot, and a short checklist of relevant checks that show real usage.

- [ ] **Before and after screenshots.** The code is in PR 80: `prove` runs the same tests on the merge base with a separate config, and writes `shots.json`. No run has proven it end to end. In the e2e run, the base image and the head image show the same page. Claim for the proof: a UI claim gives two images that differ, and a claim with no UI change gives none.
- [ ] **Add `## checks` to the run files.** The parser and the runner are in PR 80, but `repos/app.run.md`, `repos/fender.run.md` and `repos/k-repo.run.md` have no `## checks` section. Add one for each repo, and copy it to `~/.awb/repos/`. For Fender: `check-types`, `lint`, `format`, `check-cycles`, `prune-package` and `yarn constraints`.
- [ ] **Choose which PR template wins.** Today the `awb` body replaces the repo template and `/pr-draft`. PR 77123 keeps the Fender "Checklist for PR Authors". Choose one source for app, fender and k-repo. Tick only the true boxes.
- [ ] **Make the PR body short.** The body of klaviyo/app PR 169548 has about 180 lines, and about 30 of them help a reviewer. In `prBody` (`packages/daemon/src/ship.ts`), make these changes:
  - Remove the "Test Code" `<details>` block. It copies the proof test files that are not in the diff, and the tests in the diff already cover the claims.
  - Limit "PR Description" to 2 to 4 sentences that give the reason for the change. Do not add notes on edge cases or out-of-scope work to it.
  - Show one line for each behavior change in "Changes", not one line for each file. GitHub already shows the file list.
  - Show the exact test command and its output in the Test Plan.
  Claim for the proof: the PR 169548 inputs give a body of at most 60 lines, with no "Test Code" block, and with the test command in the Test Plan.
- [ ] **Short claim lines in the Test Plan.** The code is in commit `005d128c` on the local branch `awb/short-test-plan` (`gate.ts`, `ship.ts`, `stacks.ts`, `task-routes.ts`, and their tests). The branch has no push and no PR. A claim gets an optional `short` line. The checklist shows `short`, or else the claim text, with no claim ID and no spec file name. One line at the top of the Test Plan tells whether the base run ran. `awb stack set` can change only the `short` lines of a done task, and `awb ship` can run again on a done task to update the body. It edits the PR that exists, with `gh pr edit`. Push the branch, then open a draft PR. Claim for the proof: `npm test` passes in `packages/daemon`, and a second `awb ship` on a done task updates the PR body and opens no new PR.
- [ ] **Read the ticket ID from the branch name.** The skill rules are in commit `d0f4b207`: each new ticket gets `assignee: "me"`, and each task in a stack gets a sub-ticket with `parentId`. The code part is in commit `005d128c` on `awb/short-test-plan`: in `ship.ts`, `ticketOf` also reads the ticket ID from the branch name. Claim for the proof: a branch named `awb/core-1289-quote-dd-repr`, with no ticket ID in its title, gives a body that links `CORE-1289`.
- [ ] **List every caller of a shared method in the PR.** PR 169548 changed `__repr__` on 6 data-dictionary attribute types. The PR did not show each code path that reads the repr: `repr()`, `!r`, a list in an f-string, and the `__lt__` sort order. The reviewer had to find them. When a fix changes a shared method, `skills/fix/SKILL.md` and `skills/feat/SKILL.md` must tell the agent to find each caller, and to put one table row for each path in "Reviewer notes": the path, the effect, and the proof. Claim for the proof: a fix that changes a dunder method gives a body with a caller table.
- [x] **Remove the video upload to GitHub.** `uploadVideos` and every `gh release` call are gone. A test checks that `awb ship` makes no `gh release` call, that the body has no `.mp4` link, and that the video file stays on disk. PR 80.
- [x] **Watch a video in the UI for a PR and a claim.** The Task view plays the video of a claim. Two browser tests check it. PR 80.
- [x] **Upload screenshots.** `screenshotsCommit` writes a tree-only commit. The images go to `refs/heads/awb-shots-<pr>`, and the PR body links them by commit SHA. The PR branch does not carry the images. PR 80.
- [x] **A short Test Plan checklist.** The table of claims and videos is replaced by a checklist: one line for each claim, the suite counts, the base run line, the checks, and an open reviewer line for a claim with no screenshot. PR 80.
- [x] **Report the repo checks.** `parseChecks` reads the `## checks` section, `runChecks` runs each command with `{files}`, and a failed check refuses the ship. PR 80.
- [x] **Add the ticket link and the reviewer notes.** `ticketOf` sets the PR title and first line. `tradeoffsOf` lists new dependencies and exports. `ownersOf` reads `.github/CODEOWNERS`. PR 80.
- [x] **Test that a PR stays a draft.** A source test fails if `ship.ts` or `task-routes.ts` names `gh pr ready` or `--ready`. PR 80.

## Klaviyo repos (app, fender, k-repo)

The database shows no merged task for these repos. App has 2 done and 3 failed tasks. Fender has 5 closed tasks. K-repo has no task. The shared run files are in `repos/` in this repo.

- [ ] **A real run for each repo.** Pick one small fix for each repo. Run it with `awb:fix` or `awb:feat` to a draft PR. Record the result here. K-repo has no proof yet. A run needs `awb stack set` with one test claim. For Fender, the test imports `../client/shared/filter-builder/src/...`. For app, run `direnv exec . make worktree-setup` in the worktree first.
- [ ] **Fender browser proof.** `repos/fender.browser.run.md` has a Storybook `## start` block. No run has proven it, and the exact Storybook URL form is not checked. The test writer cannot read the source, so each run file needs a short note on how to reach each screen, for example "open a flow, add a trigger filter".
- [ ] **Fender cross-package changes.** `repos/fender.md` names `yarn constraints` and `turbo check-types` for the packages that depend on the changed one. No step runs them. Add them to the `## checks` section of the Fender run file.
- [ ] **App tests may use the main venv.** The app run file runs `make -s check-worktree-env` before pytest. That check printed "Environment OK" on the main checkout. Claim for the proof, not run: a failing test in the worktree fails the gate.
- [ ] **Multi-repo session proof.** `plan.md` adds `-C`. No run shows a Sentry issue that ends in a draft PR in `fender` from `~/Klaviyo/Repos`. Do this run by hand and record it.
- [x] **Fender proof covers one package.** `repos/fender-jest-proof.sh` reads the package from the test import and runs the jest config of that package. A test with no package uses the package of the changed files. The check used a stub `yarn`, not a real Fender checkout. PR 83.
- [x] **Remove the local paths from the run files.** The shared files use `${AWB_HOME:-$HOME/.awb}/repos`. A test fails on any `/Users/<name>` or `/home/<name>` path. PR 83.
- [x] **Move the worktree environment into the run file.** `CI=true` and `SKIP_DIRENV_NIX_ENFORCEMENT=true` are in `## setup` and `## test` of the Fender run file. A test fails if either is missing. PR 83.

## Simplify

- [ ] **Remove the stack limit.** This replaces the earlier decision to keep `awb limit`. The default limit of 2 makes independent stacks wait in a queue. Remove `awb limit`, the `config.json` value and `AWB_MAX_STACKS`, so that every stack starts at once. Claim for the proof: with 4 stacks set, `awb run` on each one starts 4 runs at the same time, and `awb limit` is an unknown command.
- [ ] **Fix the task time in the playbook.** `packages/cli/playbook.md` says "Each task can take 30 minutes or more". 25 finished tasks have a median attempt time of about 8 minutes (2 to 18 minutes for most, 40 to 68 minutes for 3 tasks). Change the line to the real range, so that agents do not over-plan the wait.
- [ ] **Use fewer browser claims.** A browser claim builds the app, starts it, and runs a browser writer session, so it is the slowest and most expensive claim. In `skills/feat/SKILL.md` and the playbook, tell the agent to use a `"proof":"test"` claim for any logic, an API result, or a helper. Use a browser claim only for what a user must see on the page. Aim for at most 3 browser claims for each task.
- [ ] **Prefer fewer, larger tasks.** Each task has a fixed cost: a worktree, the setup, a build for each proof, and a PR. In `skills/feat/SKILL.md`, raise the split limit from "about 6 claims" and tell the agent to merge small tasks that change the same files. Split only when two parts can ship alone. When the parts do not depend on each other, make separate one-task stacks that run in parallel, not one linear stack.
- [ ] **Make a stack easy to run.** Ideas that stay open:
  - Show one line for each task in the live view: waiting, doing, proving, shipped, failed. Hide the rest.
- [x] **One task is the default, a stack is the exception.** `awb stack set` prints no stack header for one task. A one-task panel shows the task title, with no progress bar and no stack cost. PR 79.
- [x] **Make a stack easy to run, ideas 1, 2 and 5.** `awb stack set | awb run --wait` is the one documented path. `AWB_AUTORESUME` is on unless it is `0`. A stopped run prints `to retry it: awb retry <task> --wait`. The idea to remove `awb limit` is rejected, because `awb limit` already stores its value in `config.json`. PR 79.
- [x] **Put all skills in one folder, and list them in the README.** The plugin and the skills are at the repo root. A test fails when a skill folder has no row in the README table. PR 79.
- [x] **Make the logging stack optional.** `awb doctor` checks Alloy and Loki only when `AWB_LOKI_URL` or `AWB_ALLOY_URL` is set. With neither, it prints `logging: local files only`. PR 79.
- [x] **Investigate coverage-based skipping, then keep it or remove it.** Decision: remove it. The skip fired 0 times in 123 gate results, and it saves about 3 seconds of a 176 second attempt. The code is removed, and the full rerun of carried claims stays. See `docs/coverage-skip-decision.md`. PR 82.

## Proof cost

Video and trace stay on for browser claims, and stay on disk. The gate needs them as evidence. Do not reduce them.

- [x] **Optional limits for the test writer.** `AWB_WRITER_MODEL`, `AWB_WRITER_MAX_TURNS` and `AWB_WRITER_MAX_USD` set the flags of the writer session. With no setting, the writer arguments have no flag. A bad value stops the daemon before any session. PR 78.
- [x] **Do not repeat the base run for the same test.** `base.json` keeps the result with the hash of the test file and the merge base sha. A second `awb prove` with the same hash does not switch to the base commit. A changed test file runs the base run again. PR 78.
- [x] **Question: can the writer run count as the proof run?** The test writer spends about 7% of its session time on its own suite runs (113 of 1692 seconds, 38 runs). That share is small, so keep the independent proof run. The count does not cover the browser writer, which used 18982 seconds in 39 sessions. PR 78 measured this.

## Windows

- [ ] **One path module for every path task.** `packages/daemon/src/paths.ts` holds every platform check, the home folder, the path compare and the process kill. A test fails if another file reads `process.platform` or `os.homedir`. PR 77. Two claims need a Windows machine and are not proven:
  - The unit tests of `paths.ts` run on macOS, Linux and Windows in CI.
  - The e2e tests pass on Windows with no change to the test files.
- [ ] **Hook processes can open a console window.** Claude Code starts `hook-send.ts` on each tool call (`PreToolUse` and `PostToolUse` with matcher `*`). Our code cannot set `windowsHide` for them. Find out on Windows whether a window opens. If it does, send the events from one long-lived process, or use an HTTP hook, in place of a new `node` process for each call. Keep the draft PR block in `blockReason`. `docs/windows-hook-notes.md` has what the code shows: the hook command uses POSIX quoting, which `cmd.exe` does not read, so a path with a space can break.
- [x] **Claude writer sessions survive a daemon restart.** `run()` records each child in the leftover file with its start time, and removes it when the child ends. `killLeftovers` ended a `sh -c sleep 120` child after a forced restart. PR 77.

## UI

- [x] **Simplify the UI code.** The UI code is about 150 lines smaller (1568 to 1421), and `e2e/ui.e2e.ts` still passes. PR 81. The line for each part:
  - Command palette: cut.
  - Schedule tab: cut. `awb schedule` keeps its function.
  - `stepStates` and the `State` alias in `select.ts`: cut.
  - Stacks status filter: keep.
  - Tasks filters: keep.
  - PRs view: no change. It has no filter control.
- [x] **The Stacks State column hides the real status.** The column shows the real task status. With the Closed filter, the row state reads "closed". PR 81.
- [x] **The Stacks tables have different column widths.** One `colgroup` with a fixed layout fits every table. A test checks the same header position in two tables. PR 81.
- [x] **Failed-claim actions on the task page.** A failed claim row has "Rewrite this test", its last reason and a video link. The callout has "Retry task" and links to the first failed claim row. PR 81.
- [x] **Failed claims across tasks.** Skipped. The task page change is enough.

## A background test-writer agent stalls for 10 minutes and writes no test

### What we know

- The browser writer is a parent `claude -p` session. It starts the `playwright-test-generator` agent with the `Agent` tool.
- In 5 of 8 observed runs, the parent set no `run_in_background` value. `claude` ran the agent in the background, and the parent ended its turn at once.
- In those runs, the agent waited on one `mcp__playwright-test__browser_*` call for 8 to 9 minutes. The stall started 1 to 2 minutes into the agent. The tool was `browser_type` once and `browser_click` three times.
- At about 10:00 the call returned "The user doesn't want to proceed with this tool use". The agent wrote no file. `awb` read the last text of the parent and logged "success".
- In the 3 runs with `run_in_background: False`, the agent ended in 1.5 to 4.7 minutes and wrote files.
- `run()` in `packages/daemon/src/process.ts` kills a child only at `timeoutMs` (30 minutes). It has no 10 minute limit.
- The browser writer does not use `--setting-sources ""`, so the global hooks and permissions of the user load in it. A hook for compound `Bash` commands fired inside the writer in a test run.

### Scratch tests

- A1 and A2 ran the writer for one claim, with no foreground rule, the global hooks loaded, and a 240 second limit.
- A1 was not valid. The scratch folder had no `node_modules` link, so the agent searched for `@playwright/test`.
- A2 was valid. The `Agent` call had no `run_in_background` value. The agent made a browser call every 1 to 2 seconds, wrote `c3.spec.ts`, and did not stall.
- So background mode alone does not cause the stall. The 240 second limit is too short to see a stall of 8 to 9 minutes. Each run cost about 2 USD.

### What we do not know

- The cause of the stall. The guesses: a permission wait that nobody answers, the global hooks of the user, or a 10 minute limit on background agents in `-p` mode.

### Mitigation in `prove-writer-fixes`

- The prompt asks for the agent in the foreground and tells the parent to wait for the file of each claim.
- `eachClaim` runs the writer once for each claim. It retries once when a claim has no test file.

### Next steps

1. Rerun the pilot from the worktree code and check that no claim ends with "no test file".
2. If a stall occurs again, save the writer log and the subagent log of that run.
3. To test the guesses, run one claim 3 times with the global hooks and 3 times with `--setting-sources ""`. Allow 12 minutes for each run.
4. The writer has `Read`, `Glob` and `Grep` with no path limit. It read app source files in test run A2. Decide if this needs a limit.

## Open requests from the `awb prove` session

Already on `main`: the trace-only gate rule, one writer run for each claim (`eachClaim`), and the client keep-alive (the daemon sends an empty line every 30 seconds, and the client skips empty lines). The `readHint` side channel is removed.

### Ideas that wait for a pilot rerun

These ideas have no proof yet. Do not merge them before a real run shows that they help.

- [ ] **Run the generator in the foreground.** A prompt rule that says "call the generator in the foreground and wait for it". Test run A2 stalled in no way with background mode, so the rule may not help.
- [ ] **Retry a claim that has no test file.** `eachClaim` takes a check for the test file. It runs the writer once more and then ends with "no test file". A stalled run costs about 10 minutes and 2 USD, so each retry is expensive.
- [ ] **Browser claims need only a trace.** The rule is on `main`. It conflicts with "Video and trace stay on" in "Proof cost". Decide which text wins, and edit the other. The old gate test cases for "no video" still exist on `main`.
- [x] **Client keep-alive test.** A proof run of 321 seconds ended with the gate result in the client output, with and without keep-alive bytes. The "body timeout" and "writer times out" items in "Proof run" are marked done. PR 78.

### Not done

- [ ] **Rerun the pilot from the worktree code.** Use `lm-expense-chatbot-pwa` with its own `AWB_HOME`. The run costs about 5 USD. Check that no claim ends with "no test file", and find why the earlier run ended without `awb ship`. The earlier pilot (attempt e39d1a3c) passed C1 to C4 on the old code.
- [ ] **Read the generated tests.** Open `c1.spec.ts`, `c2.spec.ts` and `c3.spec.ts` of the pilot task and check that they test the claims.
- [ ] **Add `## seed` to the `run.md` of the expense app.** The History claims need one History entry in the seed data.
- [ ] **Run the other 10 brainstormed tasks** for `lm-expense-chatbot-pwa`. Each task has its own worktree. Run at most 5 at one time (`AWB_MAX_STACKS`). Do this after the pilot passes.
- [ ] **Two tasks in the same file collide in one database.** The prompt asks for unique titles. No state isolation exists. Decide if the prompt is enough.
