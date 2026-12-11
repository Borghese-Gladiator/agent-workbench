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
- The stack limit stays, at most 5 (`MAX_STACKS` in `packages/daemon/src/runner.ts`). Each stack runs its own build, test workers and Claude sessions. 10 stacks at once drove the load to 377 and hung the machine. Do not raise the limit above 5.
- A browser claim needs a video and a trace. The gate fails a browser claim with "no video or trace" when either one is missing. A `"proof":"test"` claim needs neither.

## Order of work

1. Add `## checks` to the run files of app, fender and k-repo (section "Klaviyo repos").
2. Run one real fix in each Klaviyo repo (section "Klaviyo repos").
3. Run the Windows claims on a Windows machine (section "Windows").
4. The rest, in any order.

## Proof run

- [ ] **Proof does not show that a test fails on broken code.** A pass on the first run does not show that the test can fail. The base run shows that a test fails on the old code, but only for a new test. Add a mutation step: break the changed code on a copy, run the tests, and require a failure. PR 78 skipped this item, because a browser claim needs the app at the base commit. PR 80 now starts the app at the base commit for the before screenshots. Try to reuse that run.

## PR body and evidence

Goal: `awb ship` makes a PR like https://github.com/klaviyo/fender/pull/77123. The PR has a clear before and after screenshot, short bullet points, and 2 or 3 checks that prove the ticket requirements with real usage. The body tells what works and what does not work.

- [ ] **Before and after screenshots.** The code is in PR 80: `prove` runs the same tests on the merge base with a separate config, and writes `shots.json`. No run has proven it end to end. In the e2e run, the base image and the head image show the same page. Claim for the proof: a UI claim gives two images that differ, and a claim with no UI change gives none.
- [ ] **Add `## checks` to the run files.** The parser and the runner are in PR 80, but `repos/app.run.md`, `repos/fender.run.md` and `repos/k-repo.run.md` have no `## checks` section. Add one for each repo, and copy it to `~/.awb/repos/`. For Fender: `check-types`, `lint`, `format`, `check-cycles`, `prune-package` and `yarn constraints`.
- [ ] **Choose which PR template wins.** Today the `awb` body replaces the repo template and `/pr-draft`. PR 77123 keeps the Fender "Checklist for PR Authors". Choose one source for app, fender and k-repo. Tick only the true boxes.
- [ ] **Make the PR body clear and complete.** The length of the body is not the goal. The body must be complete, specific, and contain no filler text. Today it is not clear and not complete. The body of klaviyo/app PR 169548 has about 180 lines, and about 30 of them help a reviewer. Its sentences are long, and its Test Plan is a long checklist of checks that do not relate to the ticket. In `prBody` (`packages/daemon/src/ship.ts`) and in the prompts that write the body, make these changes:
  - Use short bullet points, not long sentences.
  - Remove claim IDs such as `C1` and `C2` from the body. A reviewer does not know what they mean.
  - Add a "What works" list and a "What does not work" list. In "What does not work", name each known gap, each limit, and each case that the change does not cover.
  - In the Test Plan, show 2 or 3 checks that prove the ticket requirements. Remove the checks that do not relate to the ticket.
  - For each check, show the exact command and its output.
  - Give the reason for the change in "PR Description" as a few bullet points.
  - Show one line for each behavior change in "Changes", not one line for each file. GitHub already shows the file list.
  - Remove the "Test Code" `<details>` block. It copies the proof test files that are not in the diff, and the tests in the diff already cover the claims.
  Claim for the proof: the PR 169548 inputs give a body with no claim IDs, no "Test Code" block, a "What works" list, a "What does not work" list, and a Test Plan of at most 3 checks. Each check maps to a ticket requirement and shows a command and its output.
- [ ] **Short claim lines in the Test Plan.** The code is in commit `005d128c` on the local branch `awb/short-test-plan` (`gate.ts`, `ship.ts`, `stacks.ts`, `task-routes.ts`, and their tests). The branch has no push and no PR. A claim gets an optional `short` line. The checklist shows `short`, or else the claim text, with no claim ID and no spec file name. One line at the top of the Test Plan tells whether the base run ran. `awb stack set` can change only the `short` lines of a done task, and `awb ship` can run again on a done task to update the body. It edits the PR that exists, with `gh pr edit`. Push the branch, then open a draft PR. Claim for the proof: `npm test` passes in `packages/daemon`, and a second `awb ship` on a done task updates the PR body and opens no new PR.
- [ ] **Read the ticket ID from the branch name.** The skill rules are in commit `d0f4b207`: each new ticket gets `assignee: "me"`, and each task in a stack gets a sub-ticket with `parentId`. The code part is in commit `005d128c` on `awb/short-test-plan`: in `ship.ts`, `ticketOf` also reads the ticket ID from the branch name. Claim for the proof: a branch named `awb/core-1289-quote-dd-repr`, with no ticket ID in its title, gives a body that links `CORE-1289`.
- [ ] **List every caller of a shared method in the PR.** PR 169548 changed `__repr__` on 6 data-dictionary attribute types. The PR did not show each code path that reads the repr: `repr()`, `!r`, a list in an f-string, and the `__lt__` sort order. The reviewer had to find them. When a fix changes a shared method, `skills/fix/SKILL.md` and `skills/feat/SKILL.md` must tell the agent to find each caller, and to put one table row for each path in "Reviewer notes": the path, the effect, and the proof. Claim for the proof: a fix that changes a dunder method gives a body with a caller table.

## Review, learning and evals

Goal: `awb` finds its own mistakes before a person does, and gets better each night. These items say what to build and why. They do not say how.

- [ ] **Automatic adversarial code review.** A proof claim shows that the code does what the claim says. It does not show that the code is good. Before `awb ship`, a second agent reviews the diff with no access to the context of the writer, so that it does not trust the choices of the writer. Its standard is a strong human review, for example https://github.com/klaviyo/app/pull/173620#pullrequestreview-6281128970. That review gives a `file:line` and the reason for each note. It names the most simple alternative. It finds a test that does not cover the changed path, and a PR body that does not match the code. A real problem goes back to the writer to fix. An optional note goes to the reviewer in the PR. Claim for the proof: on a diff with a known defect of that kind, the review finds the defect before the PR opens.
- [ ] **Dreaming: learn from each day.** Each night, an agent reads the sessions of the day. It finds each correction from the user, each request that the user had to make two times, and each job that the user did more than one time. For each one, it proposes an exact change to a memory file or a skill. It changes no real file. The user reads the proposals in the morning and approves or rejects each one. A mistake then occurs one time, not each week. Claim for the proof: a day with a known correction gives a proposal that would prevent it, and no real file changes.
- [ ] **Standup: show everything, then pick.** Today the `standup` skill prints the final text, and the user removes lines by hand. In the new version, the user sees every item from the day: commits, PRs, tasks and tickets. The user picks the items to keep, and the result is the final standup text. The scheduled job still works with no user present. Claim for the proof: the user makes the final standup from the full list with picks only, and edits no text.
- [ ] **Evals: measure each change.** A change to a skill, a prompt or the gate can make `awb` better or worse, and today nothing measures which. An eval is a fixed set of small, real tasks with known good results. Run the set before and after a change, and compare the scores: claims passed, PRs that a person would merge, time and cost. Dreaming proposes changes, and evals show which changes to keep. Claim for the proof: one change to a skill gives a before score and an after score from the same set of tasks.

## Klaviyo repos (app, fender, k-repo)

The database shows no merged task for these repos. App has 2 done and 3 failed tasks. Fender has 5 closed tasks. K-repo has no task. The shared run files are in `repos/` in this repo.

- [ ] **A real run for each repo.** Pick one small fix for each repo. Run it with `awb:fix` or `awb:feat` to a draft PR. Record the result here. K-repo has no proof yet. A run needs `awb stack set` with one test claim. For Fender, the test imports `../client/shared/filter-builder/src/...`. For app, run `direnv exec . make worktree-setup` in the worktree first.
- [ ] **Fender browser proof.** `repos/fender.browser.run.md` has a Storybook `## start` block. No run has proven it, and the exact Storybook URL form is not checked. The test writer cannot read the source, so each run file needs a short note on how to reach each screen, for example "open a flow, add a trigger filter".
- [ ] **Fender cross-package changes.** `repos/fender.md` names `yarn constraints` and `turbo check-types` for the packages that depend on the changed one. No step runs them. Add them to the `## checks` section of the Fender run file.
- [ ] **App tests may use the main venv.** The app run file runs `make -s check-worktree-env` before pytest. That check printed "Environment OK" on the main checkout. Claim for the proof, not run: a failing test in the worktree fails the gate.
- [ ] **Multi-repo session proof.** `plan.md` adds `-C`. No run shows a Sentry issue that ends in a draft PR in `fender` from `~/Klaviyo/Repos`. Do this run by hand and record it.

## Simplify

- [ ] **Fix the task time in the playbook.** `packages/cli/playbook.md` says "Each task can take 30 minutes or more". 25 finished tasks have a median attempt time of about 8 minutes (2 to 18 minutes for most, 40 to 68 minutes for 3 tasks). Change the line to the real range, so that agents do not over-plan the wait.
- [ ] **Use fewer browser claims.** A browser claim builds the app, starts it, and runs a browser writer session, so it is the slowest and most expensive claim. In `skills/feat/SKILL.md` and the playbook, tell the agent to use a `"proof":"test"` claim for any logic, an API result, or a helper. Use a browser claim only for what a user must see on the page. Aim for at most 3 browser claims for each task.
- [ ] **Prefer fewer, larger tasks.** Each task has a fixed cost: a worktree, the setup, a build for each proof, and a PR. In `skills/feat/SKILL.md`, raise the split limit from "about 6 claims" and tell the agent to merge small tasks that change the same files. Split only when two parts can ship alone. When the parts do not depend on each other, make separate one-task stacks that run in parallel, not one linear stack.
- [ ] **Make a stack easy to run.** Ideas that stay open:
  - Show one line for each task in the live view: waiting, doing, proving, shipped, failed. Hide the rest.

## Proof cost

Video and trace stay on for browser claims, and stay on disk. The gate needs them as evidence. Do not reduce them.

## Windows

- [ ] **One path module for every path task.** `packages/daemon/src/paths.ts` holds every platform check, the home folder, the path compare and the process kill. A test fails if another file reads `process.platform` or `os.homedir`. PR 77. Two claims need a Windows machine and are not proven:
  - The unit tests of `paths.ts` run on macOS, Linux and Windows in CI.
  - The e2e tests pass on Windows with no change to the test files.
- [ ] **Hook processes can open a console window.** Claude Code starts `hook-send.ts` on each tool call (`PreToolUse` and `PostToolUse` with matcher `*`). Our code cannot set `windowsHide` for them. Find out on Windows whether a window opens. If it does, send the events from one long-lived process, or use an HTTP hook, in place of a new `node` process for each call. Keep the draft PR block in `blockReason`. `docs/windows-hook-notes.md` has what the code shows: the hook command uses POSIX quoting, which `cmd.exe` does not read, so a path with a space can break.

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

### Found cause: a browser call with no time limit (spend-lens, 2026-12-03)

- Task `e16fd4e5` (spend-lens, `awb/analysis-explore`), claim C6. The writer timed out after 30 minutes in 3 runs and wrote no test. The other 7 claims passed.
- In each run, the agent called `browser_click` on the "Pivot" radio of a segmented control. In run 3 the call started at 02:38:55 and returned "Connection closed" at 03:08:00. It made no other call in that time.
- The radio is an `<input type="radio" class="sr-only">` inside a `<label>`. Playwright finds the 1px input, but the label takes the pointer. A `click` or `check` by role retries the actionability check forever. A scratch page shows the same: `getByRole('radio').click({ timeout: 5000 })` times out, and a click on the label text works.
- The MCP `browser_*` call has no time limit, so one call can use the whole writer limit. This explains at least some of the stalls above. The 8 to 9 minute stalls may be the same cause.
- [ ] **Put a time limit on each writer browser call.** Start the Playwright MCP server with an action time limit, for example `--timeout-action 15000`, so that a blocked call fails in 15 seconds and the agent can try a different locator. Claim for the proof: a writer on a page with an `sr-only` radio inside a label writes a test in less than 5 minutes.
- [ ] **Tell the writer how to use a hidden input.** In the writer prompt: when a click on a radio or a checkbox fails, click its label text.
- [ ] **Log a long tool call.** When one writer tool call takes more than 2 minutes, write a warning to `awb logs` with the tool name and the target. The gate row now says only "timeout after 30 min".
- The app fix is in spend-lens: the `Segmented` input covers its label with `opacity: 0`, not `sr-only`.

### Next steps

1. Rerun the pilot from the worktree code and check that no claim ends with "no test file".
2. If a stall occurs again, save the writer log and the subagent log of that run.
3. To test the guesses, run one claim 3 times with the global hooks and 3 times with `--setting-sources ""`. Allow 12 minutes for each run.
4. The writer has `Read`, `Glob` and `Grep` with no path limit. It read app source files in test run A2. Decide if this needs a limit.

## Open requests from the `awb prove` session

### Ideas that wait for a pilot rerun

These ideas have no proof yet. Do not merge them before a real run shows that they help.

- [ ] **Run the generator in the foreground.** A prompt rule that says "call the generator in the foreground and wait for it". Test run A2 stalled in no way with background mode, so the rule may not help.
- [ ] **Retry a claim that has no test file.** `eachClaim` takes a check for the test file. It runs the writer once more and then ends with "no test file". A stalled run costs about 10 minutes and 2 USD, so each retry is expensive.

### Not done

- [ ] **Rerun the pilot from the worktree code.** Use `lm-expense-chatbot-pwa` with its own `AWB_HOME`. The run costs about 5 USD. Check that no claim ends with "no test file", and find why the earlier run ended without `awb ship`. The earlier pilot (attempt e39d1a3c) passed C1 to C4 on the old code.
- [ ] **Read the generated tests.** Open `c1.spec.ts`, `c2.spec.ts` and `c3.spec.ts` of the pilot task and check that they test the claims.
- [ ] **Add `## seed` to the `run.md` of the expense app.** The History claims need one History entry in the seed data.
- [ ] **Run the other 10 brainstormed tasks** for `lm-expense-chatbot-pwa`. Each task has its own worktree. Run at most 5 at one time (`AWB_MAX_STACKS`). Do this after the pilot passes.
- [ ] **Two tasks in the same file collide in one database.** The prompt asks for unique titles. No state isolation exists. Decide if the prompt is enough.
