# TODO

`awb` is a tool for one person. Keep every skill. Keep `archive/`. Do not delete an item unless the work is done.

## How to read this file

- `[ ]` is open work. `[x]` is done. Move a done item to the end of its section, or delete it when its claims pass.
- Each item names its claims for the proof. A task is done when each claim passes.
- Decisions that are already made are marked **Decided**. Do not ask about them again.
- Items marked **Blocked by** wait for another item. Do the other item first.

## Decided

- Video is not uploaded to GitHub. The video stays on disk and plays in the web UI.
- A PR gets screenshots only. A screenshot uploads with the same `gh` login that opens the draft PR.
- A PR is always a draft. Only the user moves it out of draft.
- One task is the default. A stack is the exception.
- All skills stay. One plugin, one top-level `skills/` folder.
- The run file `<repo>.run.md` and the rules file `<repo>.md` stay as two files. The daemon reads the run file. The launcher adds the rules file to the playbook.
- Windows support stays. Path code goes in one module.
- Coverage-based claim skipping is not extended. See "Investigate coverage-based skipping".

## Order of work

1. Remove the video upload and add screenshots (section "PR body and evidence").
2. Put all path code in one module (section "Windows").
3. One task is the default, then make a stack easy to run (section "Simplify").
4. Run one real fix in each Klaviyo repo (section "Klaviyo repos").
5. Investigate coverage-based skipping, then keep it or remove it (section "Simplify").
6. The rest, in any order.

## Proof run

- [ ] **`awb prove` client stops after a body timeout.** A long proof run makes the client fail with `UND_ERR_BODY_TIMEOUT` and `TypeError: terminated`. The daemon keeps the run, and the gate result is in the log. The user sees a crash for a run that works. Make the client retry the wait, or make the daemon send keep-alive bytes. Claim for the proof: a run of more than 5 minutes ends with the gate result in the client output.
- [ ] **The test writer times out under machine load.** At a load of about 47, the writer stopped after 30 minutes with a test for one claim of five. Make the timeout a setting. Keep the tests that the writer finished, so a retry writes only the missing claims. The setting belongs with "Optional limits for the test writer" in "Proof cost".
- [ ] **Two `awb prove` runs overlap on one seed folder.** The log shows `ENOTEMPTY` on a seed folder after a second run started. Lock the seed folder for each task, or give each run its own folder.
- [ ] **No gate for the dark screenshot.** `build-ui.md` section 6 asks for a dark screenshot at 1440px of each main screen. No code checks that the agent took it. Add a claim type or a gate step that fails when the file is missing.
- [ ] **Proof does not show that a test fails on broken code.** A pass on the first run does not show that the test can fail. The base run shows that a test fails on the old code, but only for a new test. Add a mutation step: break the changed code on a copy, run the tests, and require a failure.

## PR body and evidence

Goal: `awb ship` makes a PR like https://github.com/klaviyo/fender/pull/77123. The PR has a clear before and after screenshot, and a short checklist of relevant checks that show real usage.

- [ ] **Remove the video upload to GitHub.** A reviewer must not download an MP4 for each claim. `uploadVideos` in `packages/daemon/src/ship.ts` makes a prerelease for each PR. Remove it. This also removes the old failure "ReleaseAsset.name already exists". Keep the video on disk in the task folder (`$AWB_HOME/tasks/<id>/proof/`). Claims for the proof:
  - `awb ship` makes no `gh release` call.
  - The PR body has no `.mp4` link.
  - The video file of each claim still exists after `awb ship`.
- [ ] **Watch a video in the UI for a PR and a claim.** The daemon serves the local video. The Task view and the PRs view play it in the page for each claim. The PR body has no link to the UI, because a reader cannot reach a local URL. Claim for the proof: a browser test opens the Task view of a shipped task and plays the video of one claim.
- [ ] **Upload screenshots.** Each browser claim gives one image for the PR body. `awb ship` uploads the images with the same `gh` login that opens the draft PR. A simple way: push the images in one extra commit on a separate branch, and link them by commit SHA in the PR body. Do not put the images in the PR branch, because they would merge into a shared repo. Claim for the proof: the draft PR body shows the image to a reader who can open the PR.
- [ ] **Before and after screenshots.** **Blocked by** "Upload screenshots". `prove` runs the base commit only to show that a test fails. For a UI claim, it must also capture a screenshot on the base commit and one on the head commit. Use the same viewport and the same steps. The PR body shows the two images side by side. Claim for the proof: a UI claim gives two images that differ, and a claim with no UI change gives none.
- [ ] **A short Test Plan checklist.** Replace the table of claims and videos in `prBody`. Rules:
  - One line for each real check. Each line names a file or a command and its result.
  - `[x]` only when an automated step ran. `[ ]` for a step that needs a person, with the exact manual steps.
  - Say that the new tests fail without the code change. The base run already proves this.
  - Give the suite result with counts, for example "79 suites, 858 tests".
  - The agent never ticks a box that no step checked, for example "tested on multiple browsers".
- [ ] **Report the repo checks.** The playbook tells the agent to run lint, typecheck and unit tests. The gate does not check that they ran. Add a `## checks` section to the run file. The daemon runs each command for the changed packages, and puts each result in the checklist. For Fender: `check-types`, `lint`, `format`, `check-cycles`, `prune-package` and `yarn constraints`. The run-file parser must accept the new section.
- [ ] **Add the ticket link and the reviewer notes.** The PR title and first line carry the Linear ticket (for example `PERS-3274`). The body has a short list of trade-offs: a new dependency, a new export, a package that gets a new transitive dependency. The body names the owners that must approve, for example `@klaviyo/pls` for a package export. The CodeRabbit risk score is not under our control.
- [ ] **Choose which PR template wins.** Today the `awb` body replaces the repo template and `/pr-draft`. PR 77123 keeps the Fender "Checklist for PR Authors". Choose one source for app, fender and k-repo. Tick only the true boxes.
- [ ] **Test that a PR stays a draft.** `awb ship` opens a draft PR and never moves it out of draft. Add a test that fails if the code calls `gh pr ready`.

## Klaviyo repos (app, fender, k-repo)

The database shows no merged task for these repos. App has 2 done and 3 failed tasks. Fender has 5 closed tasks. K-repo has no task.

- [ ] **A real run for each repo.** Pick one small fix for each repo. Run it with `awb:fix` or `awb:feat` to a draft PR. Record the result here. K-repo has no proof yet.
- [ ] **Fender proof covers one package.** `fender-jest-proof.sh` is fixed to `client/app/personalization-orchestration`. PR 77123 changes `filter-builder`, `ascent-filter-builder` and the i18n files. Make the script take the package from the changed files, and run the jest config of that package.
- [ ] **Fender browser proof.** Jest cannot make a screenshot. Add a browser path for Fender, with Storybook or the `assetSource` app. Playwright opens the screen and takes the before and after images. The test writer cannot read the source, so each run file needs a short note on how to reach each screen, for example "open a flow, add a trigger filter".
- [ ] **Fender cross-package changes.** A new workspace dependency edits `.pnp.cjs`, `yarn.lock` and `tsconfig.json`. Add a step that runs `yarn constraints` and `turbo check-types` for the packages that depend on the changed one.
- [ ] **Remove the local paths from the run files.** `app.run.md`, `fender.run.md` and `k-repo.run.md` contain `/Users/timothy.shee/...`. Use `$HOME` or `$AWB_HOME`, so that a teammate can use the files. Put the shared files in a place the team can read.
- [ ] **Move the worktree environment into the run file.** A new Fender worktree needs `CI=true`, `SKIP_DIRENV_NIX_ENFORCEMENT=true` and `yarn exec turbo --filter`. Today this is only a note in `~/.awb/repos/fender.md`. Put it in `## setup` and `## test`, so a new agent cannot miss it.
- [ ] **App tests may use the main venv.** `bin/pytest` in a worktree can test the source of the main repo. Check that the proof run tests the worktree source. Claim for the proof: a failing test in the worktree fails the gate.
- [ ] **Multi-repo session proof.** `plan.md` adds `-C`. No run shows a Sentry issue that ends in a draft PR in `fender` from `~/Klaviyo/Repos`. Do this run by hand and record it.

## Simplify

- [ ] **One task is the default, a stack is the exception.** `awb run` with one task needs no stack concept in the output, the UI or the docs. Show a stack only when it has more than one task. Claim for the proof: a task made with `awb stack set` and one task runs, ships and shows in the UI with no stack label.
- [ ] **Make a stack easy to run.** A stack is hard today because of the base-branch chain, carried claims, `awb limit`, `--all-stopped` and the merge order table. Ideas to test, one at a time:
  - `awb stack set | awb run --wait` is the one documented path.
  - Turn `AWB_AUTORESUME` on by default, so a daemon restart needs no `--all-stopped`.
  - Set the stack limit once in a setting. Remove `awb limit` from the daily commands.
  - Show one line for each task in the live view: waiting, doing, proving, shipped, failed. Hide the rest.
  - Stop the stack on the first failed task, and show one command to retry it.
- [ ] **Put all skills in one folder, and list them in the README.** Keep one plugin. Move `packages/cli/plugin/skills` to a top-level `skills/` folder, so each skill is easy to find. The root README has a table of every skill with one line for each: `feat`, `fix`, `triage`, `respond`, `review`, `standup`, `worktrees`. Claim for the proof: a test fails when a skill folder has no row in the README table.
- [ ] **Make the logging stack optional.** Move `infra/logging` out of the default path. `awb doctor` checks Alloy and Loki only when `AWB_LOKI_URL` or `AWB_ALLOY_URL` is set. `awb logs` keeps reading the JSON files. The README shows the stack as an add-on.
- [ ] **Investigate coverage-based skipping, then keep it or remove it.** The code skips a claim when its test and its files did not change:
  - `NODE_V8_COVERAGE` in `prove`, `packages/daemon/src/claim-files.ts`, and `passes.json` in the task folder.
  - The gate row text "kept from <sha>" in `packages/daemon/src/gate.ts`.
  - `awb prove --all` in `packages/cli/src/main.ts`.
  - The kept-pass log line in `packages/daemon/src/prove.ts`.
  - `carriedClaims` in `packages/daemon/src/task-helpers.ts`, which adds the passed test claims of the tasks below.

  It works for Node test claims only. Browser claims and Python tests always run. Steps:
  1. Measure on the real runs in `~/.awb/awb.db` and the logs: how much time and cost the skip saves.
  2. Write the numbers here.
  3. If the saving is small, remove all the code above, and keep the full rerun of carried claims. If the saving is large, keep it and simplify it.
  4. Until the decision, do not extend the code: no `coverage.py` for Python, no skip for carried tasks.

## Proof cost

Video and trace stay on for browser claims, and stay on disk. The gate needs them as evidence. Do not reduce them.

- [ ] **Optional limits for the test writer.** Add a setting for the model, the turn count and the cost of one writer session. No setting has a default. With no setting, `runClaude` in `packages/daemon/src/writer.ts` passes no flag, as it does now. With a setting, it passes the matching `claude` flag. The writer timeout from "Proof run" belongs with these settings. Claims for the proof:
  - With no setting, the writer arguments have no model flag, no turn flag and no cost flag.
  - With each setting, the writer arguments have the matching flag and value.
  - A value that is not valid fails with a clear message before the session starts.
- [ ] **Do not repeat the base run for the same test.** The base run is not a repeat. It proves that a test fails on the old code. But it runs again on each proof run, also when the test file and the merge base did not change. Save the base result with the hash of the test file and the merge base sha. Reuse the result when both match. Run the base commit only for claims that pass on the head commit. Claims for the proof:
  - A second `awb prove` with the same test hash and the same merge base does not switch the worktree to the base commit.
  - A changed test file runs the base run again for that claim only.
- [ ] **Question: can the writer run count as the proof run?** The test writer runs the tests in its own session, and `runRepoTests` runs them again. The second run is independent of the writer, and the gate needs that. Decide whether to keep both. A cheaper option: keep the proof run, and tell the writer to run its tests only once at the end. Measure the share of writer time that goes to test runs before a change.

## Windows

- [ ] **One path module for every path task.** Do it for the whole code base, not one fix at a time. Make one module, for example `packages/daemon/src/paths.ts`, that handles every path task: the home folder, a shell path, a path in a PR body, a path in a run file, `/` and `\`, a symlink, a path with a space, and a process group. No other file calls `path.join` on a user path, or reads `process.platform` or `os.homedir`. Do this item before the two items below. Claims for the proof:
  - A test fails when a file outside `paths.ts` reads `process.platform`.
  - The unit tests of `paths.ts` run on macOS, Linux and Windows in CI.
  - The e2e tests pass on Windows with no change to the test files.
- [ ] **Claude writer sessions survive a daemon restart.** `run()` in `packages/daemon/src/process.ts` adds each child to the `groups` set in memory only. `remember` records only the app process from `startApp`. After a restart, `killLeftovers` cannot find the writer sessions. The old sessions keep running while the resumed run starts new ones. Record each `run()` child in the leftover file, and forget it when it ends. Claim for the proof: after a forced daemon restart in the middle of a writer session, `killLeftovers` ends that session.
- [ ] **Hook processes can open a console window.** Claude Code starts `hook-send.ts` on each tool call (`PreToolUse` and `PostToolUse` with matcher `*`). Our code cannot set `windowsHide` for them. Find out on Windows whether a window opens. If it does, send the events from one long-lived process, or use an HTTP hook, in place of a new `node` process for each call. Keep the draft PR block in `blockReason`.

## UI

- [ ] **Simplify the UI code.** The UI has grown past the gate. Review these parts and cut each one to the least code that works: the command palette, the filters of each view (the status filter in Stacks, the filters in Tasks and PRs), the Schedule tab, and the selectors in `packages/daemon/ui/select.ts`. Keep the Task view, the PRs view and the video player, because the gate needs them. For each part, write one line in this item: keep, cut, or merge. Do this item before the other UI items, because some of them may become not needed. Claim for the proof: the UI code is smaller in lines, and `e2e/ui.e2e.ts` still passes.
- [ ] **The Stacks State column hides the real status.** The dark 1440px screenshot of the Stacks page shows "Seed merged task" as Done and "Seed closed task" as Waiting. The State column uses `stepStates` in `packages/daemon/ui/select.ts`, which maps merged to done and closed to waiting. The Merged and Closed filters then list rows with a different label. Show the real task status in the column. Claim for the proof: with the Closed filter, the row state reads "Closed".
- [ ] **The Stacks tables have different column widths.** Each stack has its own table, so the Task, Branch and USD columns do not line up from one stack to the next. Use one fixed column layout for all tables.
- [ ] **Failed-claim actions on the task page.** The task page shows the failed claim ids in a callout, and each claim row shows its reasons. Retry is in the page header. The Rewrite form is in the Verification tab. Put a "Rewrite this test" button in each failed claim row. The button calls the same route as `awb prove --rewrite C1`. Show the last reason and the video link in the row. A failed task shows one "Retry task" button next to the callout. Claims for the proof:
  - A failed claim row has a "Rewrite this test" button. A passed claim row has none.
  - A click on the button starts the rewrite for that claim only.
  - The callout links to the first failed claim row.
- [ ] **Failed claims across tasks.** Do this only if the task page change is not enough. The Live page lists tasks that need attention. Add one list of every failed claim with its task, its reason and a link to the claim row. The list has a filter by repository.

## Flaky unit test

One unit test fails in some runs of `npm test`. It passes when the same code runs again.

### What we know

- The failure shows `code: 'ERR_ASSERTION'` and `operator: 'throws'`.
- It failed in 2 of about 9 runs on 2026-11-19.
- The two failures happened when another suite ran at about the same time: first the browser suite, then a second `npm test` that started right after it.
- The next 4 runs passed in a row (266 tests). The code did not change between a failing run and a passing run.
- The pre-commit hook runs `npm test`. A failure in the hook stops the commit. A second commit attempt passed.

### What we do not know

- The name of the failing test. The output was not saved in either failing run.
- The cause. One guess is a port clash: some tests start a real daemon, and the browser suite starts one as well. We did not test this guess.

### Next steps

1. Run `npm test` many times, one run at a time, and save the output of each run to a file. Look for a run with `fail` above 0, and find the test name in that file.
2. Run `npm test` while `npm run e2e` runs. If the failure appears often, the cause is shared ports or shared state.
3. When the test is known, fix its cause. Do not add a retry.
4. Until then, if the pre-commit hook fails on a test that your change did not touch, run the commit again.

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
- [ ] **Client keep-alive test.** No run longer than 5 minutes has tested it. When it works, mark the "body timeout" and "writer times out" items in "Proof run".

### Not done

- [ ] **Rerun the pilot from the worktree code.** Use `lm-expense-chatbot-pwa` with its own `AWB_HOME`. The run costs about 5 USD. Check that no claim ends with "no test file", and find why the earlier run ended without `awb ship`. The earlier pilot (attempt e39d1a3c) passed C1 to C4 on the old code.
- [ ] **Read the generated tests.** Open `c1.spec.ts`, `c2.spec.ts` and `c3.spec.ts` of the pilot task and check that they test the claims.
- [ ] **Add `## seed` to the `run.md` of the expense app.** The History claims need one History entry in the seed data.
- [ ] **Run the other 10 brainstormed tasks** for `lm-expense-chatbot-pwa`. Each task has its own worktree. Run at most 5 at one time (`AWB_MAX_STACKS`). Do this after the pilot passes.
- [ ] **Two tasks in the same file collide in one database.** The prompt asks for unique titles. No state isolation exists. Decide if the prompt is enough.
