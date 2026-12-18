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
- A PR is always a draft. Only the user moves it out of draft. A click on the "Merge" button in the web UI is a move by the user.
- One task is the default. A stack is the exception.
- All skills stay. One plugin, one top-level `skills/` folder.
- The run file `<repo>.run.md` and the rules file `<repo>.md` stay as two files. The daemon reads the run file. The launcher adds the rules file to the playbook.
- Windows support stays. Path code goes in one module.
- Coverage-based claim skipping is removed. The skip never fired in 123 gate results. See `docs/coverage-skip-decision.md`. To bring it back, a real run must keep a claim and save more than 10% of the attempt.
- The stack limit stays, at most 5 (`MAX_STACKS` in `packages/daemon/src/runner.ts`). Each stack runs its own build, test workers and Claude sessions. 10 stacks at once drove the load to 377 and hung the machine. Do not raise the limit above 5.
- A browser claim needs a video and a trace. The gate fails a browser claim with "no video or trace" when either one is missing. A `"proof":"test"` claim needs neither.
- Manage everything locally. Each proof runs on the local stack with local logins. Never use `assetSource` (a deployed build on a real account) or `klaviyo-local-seed`. The proof makes its own data: its script creates the data through the local UI or the local app API. This replaces D1 and D2 in `docs/decision-local-validation.md`. A local copy of a remote service, such as AWS dev, is not in scope.
- Two tasks in the same file share one database. The unique-title rule in the prompt is enough. Add state isolation only when a real run shows a collision.

## Order of work

1. Start the items in "Clear: ready to start". Begin with "Local setup", because each proof uses the local setup. Then do the item "Add `## checks` to the run files".
2. Answer the questions in "Unclear: needs an answer first". Then move each answered item up to the clear list.
3. Run one real fix in each Klaviyo repo. This needs the user and their login.

## Clear: ready to start

Each item has a claim for the proof and no open question. Start any of them.

### Local setup

Goal: one working local setup, and every proof uses it. The user manages everything on this machine. An `awb` run does not need an API key or a token in a config file. It uses the logins that the user already has on this machine: `gh auth login`, `s2a-login`, and the OAuth login of each MCP server. `docs/decision-local-validation.md` has the decisions so far. The user starts the stack in their own terminal (D3), and the daemon uses the running URLs.

- [ ] **`awb doctor` checks the local setup.** For each repo, it checks that the app URL and the fender URL answer, and that `gh` is logged in. For each failed check, it prints the exact command to fix it, for example `s2a-login`, then `make up` in `app`. Claim for the proof: with fender stopped, `awb doctor` names fender and prints `yarn dev`, and with all parts running, it prints no failure.
- [ ] **A video of each feature, end to end, on the local app.** The user wants proof that they can watch: the full local app (app and fender), not Storybook. The run builds the feature, then records one video that uses it end to end through the UI. The proof script makes its own data through the local UI or the local app API, with no seed tool. It shows each state that the change touches, for example empty, with data, and error. The video plays on the task page in the web UI, and stays on disk. The PR gets one screenshot for each state, with the state name. `repos/fender.browser.run.md` starts Storybook today. Change it to use the running local URLs. Each run file needs a short note on how to reach each screen, because the test writer cannot read the source. Claim for the proof: one fender task gives a video of the local app that plays on the task page, and a screenshot of at least 3 states in the PR body.
- [ ] **Full proof scripts with results, and a "Copy" button.** Each claim saves its full script (the test, or the backend script) and the full output of its run. The task page shows both, and has a "Copy" button. The button copies one Markdown text: for each claim, the script in a code block, then the command and its output in a code block. The user pastes the text into GitHub. Claim for the proof: on a done task, the button copies Markdown that has each claim's script and output, and the text renders on GitHub with no edit.
- [ ] **No API key in a skill or a run file.** Find each place that asks for a key or a token, and change it to a local login. Known: `skills/triage/sources/sentry.md` falls back to `SENTRY_AUTH_TOKEN` when the Sentry MCP is not available. Change the fallback to tell the user to log in to the Sentry MCP. Claim for the proof: `grep -rE "_TOKEN|API_KEY" skills repos` finds no instruction to set a key.

### PR body and evidence

- [ ] **Before and after screenshots.** The code is in PR 80: `prove` runs the same tests on the merge base with a separate config, and writes `shots.json`. No run has proven it end to end. In the e2e run, the base image and the head image show the same page. Claim for the proof: a UI claim gives two images that differ, and a claim with no UI change gives none.
- [ ] **Add `## checks` to the run files.** The parser and the runner are in PR 80, but `repos/app.run.md`, `repos/fender.run.md` and `repos/k-repo.run.md` have no `## checks` section. Add one for each repo, and copy it to `~/.awb/repos/`. For Fender: `check-types`, `lint`, `format`, `check-cycles`, `prune-package` and `yarn constraints`.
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

- [ ] **One PR template for each kind of repo.** The user wants a different checklist for each kind of repo. The differences are generic: app is a backend, fender is a frontend, and k-repo is a monorepo. Write 3 templates, one for each kind. `prBody` in `packages/daemon/src/ship.ts` picks the template of the repo. A box is ticked only when the run proves it. Claim for the proof: a body for an app task, a fender task and a k-repo task each shows its own checklist, and each ticked box maps to a real result of the run.
- [ ] **PR taste file (`taste.md`).** Run this as a working session with the user, not as a background task. List about 20 recent PRs in app, fender and k-repo with `gh`. Use PRs of all authors, not only the user. The user marks each PR good or bad, with a reason. Write `taste.md`: 5 good examples, 5 bad examples, an "Always" list and a "Never" list. `prBody` reads it. Claim for the proof: a body for the PR 169548 inputs has no item from the "Never" list.

### Review, learning and evals

- [ ] **Automatic adversarial code review, after `awb ship`.** The review runs right after `awb ship` opens the draft PR. A second agent reviews the diff with no access to the context of the writer, so that it does not trust the choices of the writer. It uses the same review module as `awb review` (see below). Its standard is a strong human review, for example https://github.com/klaviyo/app/pull/173620#pullrequestreview-6281128970. Each note gives a `file:line` and the reason. It names the most simple alternative. It finds a test that does not cover the changed path, and a PR body that does not match the code. The user sees the PR, then the review results and the changes made. A real problem goes back to the writer, who fixes it in a new commit on the same draft PR. Assumption: the review notes show in the web UI and `awb` posts nothing on GitHub. Claim for the proof: on a diff with a known defect, the review finds it, and the web UI shows the PR link, the note and the fix commit.
- [ ] **Dreaming: learn from each week.** A weekly job runs in the workbench with the cron feature (`awb schedule`). It uses the same time of day as the standup job, so that `schedule.json` has one more job, on one day of the week. An agent reads the sessions of the week. It finds each correction from the user, each request that the user made two times, and each job that the user did more than one time. For each one, it changes the memory files that `awb` uses, such as project memory, by itself. It saves the text before and after each change, so that the user can review the run later and undo a change. A change to a skill is a proposal in the run record, not an applied change (assumption). The cron feature already saves each run (`job_runs`: state, end, output), and `awb schedule runs` and `awb schedule output` show them. The web UI has no page for this. Add a web UI page that lists each Dreaming run with its changes, each shown as before and after. Claim for the proof: a week with a known correction gives a change in a memory file that would prevent it. The job shows in `awb schedule status`, and the run shows in the web UI page with its before and after text.
- [ ] **Standup: thorough, on a schedule.** The standup must show what the user did, with nothing missing. It lists every commit, PR, task and ticket of the day. The user does not pick items. A scheduled job runs it with `awb schedule`, with no user present. The web UI shows the result of each run. The CLI can run it at any time. The web UI has no chat. Claim for the proof: a scheduled run saves the standup text, the web UI shows it, and each commit and PR of the day from the sources appears in it.
- [ ] **Evals: measure each change.** A change to a skill, a prompt or the gate can make `awb` better or worse, and today nothing measures which. An eval is a fixed set of 5 to 10 small, real tasks with known good results. The agent picks the set from the past implemented tasks in the store, and saves the set in the repo. Run the set before and after a change, and compare the scores: claims passed, PRs that a person would merge, time and cost. Claim for the proof: one change to a skill gives a before score and an after score from the same set of tasks.

### Usability

- [ ] **The task page contradicts itself.** Seen on the task "Declare a request contract for each route" (state: Failed). Cause not yet investigated. A stack-level ID (`T1/C1`) and a task-level ID (`C1`) may be mixed.
  - The banner says `T1/C1` and `T1/C2` did not pass. The claims table shows `C1` to `C4` as "Passed".
  - The header says "5 / 7" claims passed. The table has 4 rows.
  - "Proof tests (0)" shows no test, but the task has claims.
  - "Test writer ended: success" shows 4 times, and the task failed. The line does not say if a test file was written.
  - The page does not say why a claim failed.
  - Fix: the banner, the table and the counts use the same IDs and the same total. A failed claim shows its reason and the output of its test. The writer line says if a test file exists. Claim for the proof: on a failed task, each failed claim in the banner shows as "Failed" in the table with a reason, and the header count equals the number of rows.
- [ ] **One end state for each task, in the web UI and in the CLI.** A task succeeds only when the gate passes and the PR merges. Show one of these states: `gate failed`, `gate passed, no PR`, `PR open (draft)`, `PR merged`, `PR closed, not merged`. Read the PR state with `gh`. Add a 7 day summary: tasks started, each state, cost. Add the state to `awb tasks`. Claim for the proof: for each task of the last 7 days, the web UI and `awb tasks --since 7d --json` show the same state, and the totals match.

- [ ] **The task page tells the user what to do.** The user opens Overview, then a task, and sees claims, "No PR yet" and "last gate Failed", with no next step. Change the task page:
  - Show the failing step first: the claim, the gate or another step. Show its exact log.
  - Show the action for the state: retry, drop, or open the PR.
  - Show the PR link at the top of the page, in a large size, when a PR exists.
  Claim for the proof: on a failed task, the page shows the name of the failing step, its log, and the actions. On a task with a PR, the PR link is the most prominent item. This item comes after "The task page contradicts itself".
- [ ] **Approve or retry a failed claim.** The user can approve a failed claim when the user knows that the failure is acceptable. Today the gate fails the task when a claim fails, and the task cannot ship. The task page shows an "Approve" action for each failed claim, with a required note. An approved claim counts as passed for the gate. The PR body lists it as "Approved by the user, not proven by the run", with the note, and does not list it as passed. The task page shows "Retry task" today. Add "Retry" for one claim. Claim for the proof: on a task with one failed claim, "Approve" lets the task ship, the body marks the claim as approved by the user, and "Retry" for the claim runs that claim only.
- [ ] **A "Merge" button for the PR on the task page.** The user clicks it to merge the PR of the task into the base branch (`main`, or `master` in the Klaviyo repos). Only a click by the user merges. No agent, skill or scheduled job calls the merge route. A click on a draft PR first moves it out of draft, because GitHub does not merge a draft. The button uses `gh pr merge --merge`, so that the merge makes a merge commit and no rebase. The button shows only when GitHub says the PR can merge. When the PR cannot merge, for example a check failed or a review is missing, the page shows the reason in place of the button. Claim for the proof: on a task with a mergeable PR, one click merges it into the base branch, and the task state becomes `PR merged`. A test fails if any code path other than the button route calls `gh pr merge`.
- [ ] **PR review of other people's PRs: 3 links in, 3 results out.** `awb review <url> <url> <url>` starts one task for each link. Each task runs the `code-review` skill, which is local and posts nothing. The web UI shows each run and its findings. Build the review as a module, so that other code can reuse it on the PR of the user. The adversarial review after `awb ship` reuses it. Claim for the proof: 3 links give 3 tasks, each task shows its findings in the web UI, and nothing is posted on GitHub.
- [ ] **An artifact for each PR stack.** When a stack ships, publish one artifact. The artifact has a summary, and a description of the work that was completed, with one collapsible block for each task. The user needs to know what `awb` implemented. The artifact also has a section on what teammates implemented, from the teammates skill (see "unclear"). Write the template first, and show it in the PR for the user to approve. The artifact is not in STE. Claim for the proof: a shipped stack gives an artifact URL, and the URL shows in `awb show`.

- [ ] **Teammate research: the standup sources, for a teammate.** Run the same sources that the `standup` skill reads for the user, for a teammate: commits, PRs, `awb` tasks if any, Linear tickets, and Slack threads. Add a person argument to the standup source step, so that both share one code path. A web UI page shows the result, and `awb schedule` can run it at the standup time. Each item links to its source and has no item from memory. The artifact for each PR stack shows a section from it. Claim for the proof: for one teammate, the result lists their commits and PRs of the day with links, and each matches `gh search` for that author.
- [ ] **Rewrite the web UI for usability.** This is required. The user runs it in a separate session. The goal is usability: the user opens a page and knows what happens and what to do next. The user names React Table and ShadCN with TailwindCSS as options. The library choice and any mock happen in that session. The clear UI items above (the task page, the end state, the Dreaming page, approve or retry a claim) give the content that the new pages must show.
  - Add a live view of a stack: one line for each task with its state (waiting, doing, proving, shipped, failed), and nothing else.

### Klaviyo repos

- [ ] **Fender cross-package changes.** `repos/fender.md` names `yarn constraints` and `turbo check-types` for the packages that depend on the changed one. No step runs them. Add them to the `## checks` section of the Fender run file.
- [ ] **App tests may use the main venv.** The app run file runs `make -s check-worktree-env` before pytest. That check printed "Environment OK" on the main checkout. Claim for the proof, not run: a failing test in the worktree fails the gate.
- [ ] **A real run for each repo.** Pick one small fix for each repo. Run it with `awb:fix` or `awb:feat` to a draft PR. Record the result here. K-repo has no proof yet. A run needs `awb stack set` with one test claim. For Fender, the test imports `../client/shared/filter-builder/src/...`. For app, run `direnv exec . make worktree-setup` in the worktree first.
  - Pick the fix: list 3 small open bugs for each repo from the Advanced Reporting "Bugs and Tech Debt" project in Linear. The user picks one for each repo. Each needs one test claim and no browser claim. The user runs it with their own login.
- [ ] **Multi-repo session proof.** `plan.md` adds `-C`. No run shows a Sentry issue that ends in a draft PR in `fender` from `~/Klaviyo/Repos`. Do this run by hand and record it.
  - Use the newest open Sentry issue in `#core-reporting-alerts` that points at fender code.

### Simplify

- [ ] **Fix the task time in the playbook.** `packages/cli/playbook.md` says "Each task can take 30 minutes or more". 25 finished tasks have a median attempt time of about 8 minutes (2 to 18 minutes for most, 40 to 68 minutes for 3 tasks). Change the line to the real range, so that agents do not over-plan the wait.
- [ ] **Use fewer browser claims.** A browser claim builds the app, starts it, and runs a browser writer session, so it is the slowest and most expensive claim. In `skills/feat/SKILL.md` and the playbook, tell the agent to use a `"proof":"test"` claim for any logic, an API result, or a helper. Use a browser claim only for what a user must see on the page. Aim for at most 3 browser claims for each task.
- [ ] **Prefer fewer, larger tasks.** Each task has a fixed cost: a worktree, the setup, a build for each proof, and a PR. In `skills/feat/SKILL.md`, raise the split limit from "about 6 claims" and tell the agent to merge small tasks that change the same files. Split only when two parts can ship alone. When the parts do not depend on each other, make separate one-task stacks that run in parallel, not one linear stack.

### Writer stall

- [ ] **Put a time limit on each writer browser call.** Start the Playwright MCP server with an action time limit, for example `--timeout-action 15000`, so that a blocked call fails in 15 seconds and the agent can try a different locator. Claim for the proof: a writer on a page with an `sr-only` radio inside a label writes a test in less than 5 minutes.
- [ ] **Tell the writer how to use a hidden input.** In the writer prompt: when a click on a radio or a checkbox fails, click its label text.
- [ ] **Log a long tool call.** When one writer tool call takes more than 2 minutes, write a warning to `awb logs` with the tool name and the target. The gate row now says only "timeout after 30 min".

### `awb prove` pilot

- [ ] **Add `## seed` to the `run.md` of the expense app.** The History claims need one History entry in the seed data.
- [ ] **Rerun the pilot from the worktree code.** Use `lm-expense-chatbot-pwa` with its own `AWB_HOME`. The run costs about 5 USD. Check that no claim ends with "no test file", and find why the earlier run ended without `awb ship`. The earlier pilot (attempt e39d1a3c) passed C1 to C4 on the old code.
  - The spend of about 5 USD is approved.
- [ ] **Run the generator in the foreground.** A prompt rule that says "call the generator in the foreground and wait for it". Test run A2 stalled in no way with background mode, so the rule may not help.
  - **Blocked by** "Rerun the pilot from the worktree code".
- [ ] **Retry a claim that has no test file.** `eachClaim` takes a check for the test file. It runs the writer once more and then ends with "no test file". A stalled run costs about 10 minutes and 2 USD, so each retry is expensive.
  - **Blocked by** "Rerun the pilot from the worktree code".
- [ ] **Read the generated tests.** Open `c1.spec.ts`, `c2.spec.ts` and `c3.spec.ts` of the pilot task and check that they test the claims.
  - **Blocked by** "Rerun the pilot from the worktree code".
- [ ] **Run the other 10 brainstormed tasks** for `lm-expense-chatbot-pwa`. Each task has its own worktree. Run at most 5 at one time (`AWB_MAX_STACKS`). Do this after the pilot passes.
  - **Blocked by** a passing pilot.


### Windows

- [ ] **One path module for every path task.** `packages/daemon/src/paths.ts` holds every platform check, the home folder, the path compare and the process kill. A test fails if another file reads `process.platform` or `os.homedir`. PR 77. Two claims need a Windows machine and are not proven:
  - The unit tests of `paths.ts` run on macOS, Linux and Windows in CI.
  - The e2e tests pass on Windows with no change to the test files.
  - CI counts. Add a `windows-latest` GitHub Actions job that runs the unit tests of `paths.ts` and the e2e tests. No Windows machine is needed.

## Unclear: needs an answer first

Each item has a **Question**, or waits for another item. Answer first. Then move the item up to the clear list. A **Suggested answer** is a proposal. To accept it, say so, and the item moves up.

### Windows

- [ ] **Hook processes can open a console window.** Claude Code starts `hook-send.ts` on each tool call (`PreToolUse` and `PostToolUse` with matcher `*`). Our code cannot set `windowsHide` for them. Find out on Windows whether a window opens. If it does, send the events from one long-lived process, or use an HTTP hook, in place of a new `node` process for each call. Keep the draft PR block in `blockReason`. `docs/windows-hook-notes.md` has what the code shows: the hook command uses POSIX quoting, which `cmd.exe` does not read, so a path with a space can break.
  - **Blocked by** a real Windows desktop. CI cannot show a console window. The item blocks no other work.

## Background and notes

Context for the items above. Not tasks.

### PR body and evidence

Goal: `awb ship` makes a PR like https://github.com/klaviyo/fender/pull/77123. The PR has a clear before and after screenshot, short bullet points, and 2 or 3 checks that prove the ticket requirements with real usage. The body tells what works and what does not work.

### Review, learning and evals

Goal: `awb` finds its own mistakes before a person does, and gets better each night. These items say what to build and why. They do not say how.

### Klaviyo repos (app, fender, k-repo)

The database shows no merged task for these repos. App has 2 done and 3 failed tasks. Fender has 5 closed tasks. K-repo has no task. The shared run files are in `repos/` in this repo.

### Proof cost

Video and trace stay on for browser claims, and stay on disk. The gate needs them as evidence. Do not reduce them.

### A background test-writer agent stalls for 10 minutes and writes no test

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
- The app fix is in spend-lens: the `Segmented` input covers its label with `opacity: 0`, not `sr-only`.

### Next steps

1. Rerun the pilot from the worktree code and check that no claim ends with "no test file".
2. If a stall occurs again, save the writer log and the subagent log of that run.
3. To test the guesses, run one claim 3 times with the global hooks and 3 times with `--setting-sources ""`. Allow 12 minutes for each run.
4. The writer has `Read`, `Glob` and `Grep` with no path limit. It read app source files in test run A2. Decide if this needs a limit.

### Open requests from the `awb prove` session

### Ideas that wait for a pilot rerun

These ideas have no proof yet. Do not merge them before a real run shows that they help.

### Not done


---

- Agent Workbench
  - my key to massively improve PR Throughput
  - [ ] local validation! I expect to run and get full Klaviyo demos
  - [ ] PR Description Templates -> I HATE adjusting these. Please have 5 good examples, 5 bad examples
  - [ ] observability -> I don't know if things are succeeding nowadays
  - [ ] generate Claude Artifacts for what PRs I have per week and what tasks I need to get done
  - [ ] create cron tasks (standup!)

AGENT WORKBENCH
- setup system using Agent Workbench to generate what are my upcoming tickets AND implement each of them AND tell me status of each of the PRs and Tickets
- standup automation
  - [ ] write standup skill where it prints everything and then I can pick and choose what I want
  - [ ] agent workbench - run on loop
  ```
  PR Review
  > good example from Noel Keener - https://github.com/klaviyo/app/pull/173620#pullrequestreview-6281128970
  ```
- Agent Workbench
  - standup
  - Klaviyo feature demo -> given feature, should be able to generate a video demo
  - dreaming
    ```
    Every night at 11, read today's sessions.
    List every correction I made, anything I had to ask for twice, and any job I did more than once.
    For each one, propose an exact change to a memory file or a skill.
    Put the proposals in brain/proposed/[date].md. Do not change the real files. I'll approve them in the morning.
    ```
  - evals
  - PR Descriptions (taste)
    ```
    Taste is the easier one to work on, because you can write it down.
    taste.md
      Work I love: five examples, with one line each on why
      Work I hate: five examples, with one line each on why
      Always: [things I want in everything]
      Never: [things I cut every time]
      The bar: I'd put my name on this and send it to someone I respect
    ```
Agent -> Harness -> Loop -> Graph -> system improves over night
> Agent Workbench - automatic adversarial code review with another agent
```
All optional / non-blocking:
- `DashboardWidgetGrid.tsx:136`: this Set is functioning as a tombstone for server-confirmed deletes while the invalidated vizzes query catches up, so the behavior is sound. A cleaner ownership boundary would be for `useDeleteFlexDashboardViz` to `setQueryData` after the DELETE succeeds (then still invalidate in the background), which would let this component render directly from React Query without mirroring server state locally. Since the cache update can remain pessimistic, it would not require rollback logic. If we keep the Set for scope, could we rename/comment it as a server-deletion tombstone so its purpose is explicit?
- `DashboardWidgetGrid.tsx:246`: mapping the deletion across every snapshot can leave enabled no-op history entries. For example, if past/present differ only in the deleted widget's position, filtering that ID makes both snapshots equivalent while `canUndo` remains true. The least-complex policy may be to treat a permanent delete as a history boundary and reset to the filtered present; if preserving unrelated history matters, we could instead rebase and compact equivalent snapshots.
- `DashboardPage.test.tsx:656`: this begins with no existing history, so it doesn't exercise the `mapAllSnapshots` behavior used by delete. It would be useful to first create a layout history entry, delete that widget, then traverse Undo/Redo and verify the widget never returns, the deleted ID is absent from a subsequent Save payload, and we do not expose an enabled history action that is now a no-op.
- Documentation follow-up: the implementation and modal now correctly treat a confirmed server delete as permanent/non-undoable, but the PR description and manual test plan still say delete creates a history entry and Undo brings the widget back. Could we update those sections so reviewers test the behavior this version actually implements? Otherwise, the new delete direction looks much safer and resolves the earlier resurrection issue.


```
1.) Terminal Agent

R

Autonomous shell execution with

self-debug loops.

Target: Top 10 on Terminal-Bench.

Shows: Agents that operate real systems safely.

2.) Computer-Use Agent

Browser agent that books, fills, extracts on live sites.

Target: 90% task success, human takeover under 10%.

Shows: You ship agents in the messy real world.

3.) MCP Server Suite

3 production MCP servers with auth, rate limits, docs.

Target: 500+ installs or adopted by one real team.

Shows: You build plumbing others build on.

4.) Agent Red-Team Scanner

Fuzzes your own agents for injection and tool abuse.

Target: Find and patch 10+ vulns, publish the report.

Shows: You think like an attacker, ship like a defender.

5.) Stateful Long-Running Agent

Temporal-checkpointed workflows that survive crashes.

Target: 24h task resumes cleanly after kill -9.

Shows: You build durable systems, not fragile demos.

6.) Cost-Aware Model Router
```
```

- Agent Workbench - improve usability
  - observability
  - PR Template should not require so many edits
  - PR Review handling


https://klaviyo.slack.com/archives/C02BGV4N5GT/p1797557854695059
- auto debug Sentry as they come into the #core-reporting-alerts channel (webhook?)


Remmove these things from PR Review, they are just noise and NOT useful
```

Full package tests:
```sh
turbo test --filter=@klaviyo/campaigns-core
```
```
@klaviyo/campaigns-core:test: Test Suites: 356 passed, 356 total
@klaviyo/campaigns-core:test: Tests:       4 skipped, 4342 passed, 4346 total
  Tasks:    1 successful, 1 total
```

Lint:
```sh
turbo lint --filter=@klaviyo/campaigns-core --filter=@klaviyo/api-types --filter=@klaviyo/i18n
```
```
  Tasks:    3 successful, 3 total
```

Format:
```sh
turbo format --filter=@klaviyo/campaigns-core
```
```
  Tasks:    1 successful, 1 total
```

Typecheck:
```sh
turbo check-types --filter=@klaviyo/campaigns-core
```
Did not run to completion locally. Upstream `@klaviyo/editor-library` fails with TS2322/TS4023 errors from a stray `~/node_modules/@types/react` on the author's machine, so `campaigns-core` was never checked. CI runs the full typecheck.

Manual browser test: not done yet.
```