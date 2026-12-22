# TODO

`awb` is a tool for one person. Keep every skill. Keep `archive/`. Do not delete an item unless the work is done.

## How to read this file

- `[ ]` is open work. Delete an item when its claims pass, and add its PR to "Done" below.
- Each item names its claims for the proof. A task is done when each claim passes.
- Decisions that are already made are in **Decided**. Do not ask about them again.
- Each open item is in one of 4 sections:
  - **Ready**: an agent can start it now. It has claims and no open question.
  - **Needs the user**: it needs a working session with the user, or the user's own login.
  - **Blocked**: it waits for another item. Do the other item first.
  - **Unclear**: it has a **Question**. Answer it, then move the item to "Ready".

## Done

- PR 77 to PR 83 merged on 2026-11-30. PR 87 to PR 96 merged on 2026-12-18.
- PR 77: one path module (`packages/daemon/src/paths.ts`) for each platform check, the home folder, the path compare and the process kill. A test fails if another file reads `process.platform` or `os.homedir`. The Windows claims are open in "Windows CI job".
- PR 87: one end state for each task, in the web UI and in `awb tasks`.
- PR 88: a time limit on each writer browser call, and the writer stall fixes.
- PR 90: the standup skill on a schedule (`awb schedule`).
- PR 91: the PR body. PR 93: before and after screenshots.
- PR 92: evals (`awb eval run`).
- PR 94: the task page tells the user what to do next.
- PR 95: `awb review` starts one task for each PR link. PR 96: an adversarial review after `awb ship`.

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
- Manage everything locally. Each proof runs on the local stack with local logins. Never use `assetSource` (a deployed build on a real account) or `klaviyo-local-seed`. A local copy of a remote service, such as AWS dev, is not in scope. This replaces D1 and D2 in `docs/decision-local-validation.md`.
- The proof makes its own data, with no seed tool. It uses the local UI, the local app API, or a Django shell script (`manage.py shell`) that inserts rows in the local database. A claim inserts only the rows that it needs. It does not build a full account. Raw SQL is not used.
- The user starts the local stack (`s2a-login`, Docker, `make up` in `app`, `yarn dev` in fender) in their own terminal. The daemon does not start it. It uses the running URLs (D3 in `docs/decision-local-validation.md`).
- An error in the Docker logs fails the gate. When the logs of a container that a claim touches show a `Traceback` or an `ERROR` line during the run of the claim, the claim fails.
- Two tasks in the same file share one database. The unique-title rule in the prompt is enough. Inserted rows stay after the run. Add state isolation or cleanup only when a real run shows a collision.
- A scheduled job (`awb schedule`) is for the user's information only: the standup, the sprint, the teammate research, and Dreaming. A scheduled job does not handle PR reviews, fix code, start a task, or post a reply. The user starts that work in the app.
- PR review handling is inside the app, not in a scheduled job. The user sees the findings and the review comments on a page, and the user starts each rerun and each fix.
- Dreaming applies changes to memory files itself, and saves the text before and after each change, so the user can undo it. It runs weekly. A change to a skill is a proposal only. This replaces the earlier note: "nightly, proposals only, in `brain/proposed/[date].md`".

## Order of work

1. Do "Local Klaviyo validation" first, because each Klaviyo proof uses it. It is a stack of 2 tasks: `awb doctor` with the container status, then the proof with the logs and the row insert.
2. Do the small "No API key" item at any time.
3. Rerun the expense-app pilot. It unblocks 4 items in "Blocked".
4. Do the other "Ready" items in any order.
5. Do the "Needs the user" items in a session with the user.
6. Answer the questions in "Unclear".

## Ready

### Local Klaviyo validation

Goal: an agent builds a feature in `app` or fender and proves it on the full local Klaviyo stack. The user starts the stack. The proof checks the status of the stack, inserts the rows that it needs, uses the feature, and reads the Docker logs. Today no run file or doc mentions Docker, logs or a database.

An `awb` run needs no API key and no token in a config file. It uses the logins that the user already has on this machine: `gh auth login`, `s2a-login`, and the OAuth login of each MCP server.

- [ ] **`awb doctor` checks the local stack.** For each repo, it checks that the app URL and the fender URL answer, that each Docker container of the `app` stack is up and healthy (`docker compose ps`), and that `gh` is logged in. For each failed check, it names the part and prints the exact command to fix it, for example `s2a-login`, then `make up` in `app`, or `yarn dev` in fender. The proof uses the same check as its first step. Claim for the proof: with fender stopped, `awb doctor` names fender and prints `yarn dev`. With one `app` container stopped, it names that container. With all parts running, it prints no failure.
- [ ] **A proof on the local stack, with the Docker logs and a row insert.** **Blocked by** `awb doctor`. The proof of a claim on `app` or fender does 4 steps:
  1. It runs the `awb doctor` check. A failed check fails the claim and names the part.
  2. It inserts the rows that the claim needs, with a Django shell script that runs in the `app` container. The script uses unique names. The run file names the container and the command.
  3. It runs the claim through the UI or the API.
  4. It saves the Docker logs of each container that the claim touches, for the time of the claim (`docker compose logs --since <start>`). The task page shows them. A `Traceback` or an `ERROR` line fails the claim (see "Decided").

  Claim for the proof: one `app` task inserts a row with a Django shell script, the UI or the API shows the row, and the task page shows the `app` container logs of the run. A claim whose request writes a `Traceback` to the logs fails the gate. With the `app` container stopped, the proof fails at step 1 and names the container.
  - Gap to watch: if the local stack writes `ERROR` lines on each run that do not come from the change, add a list of patterns to ignore to the run file. Do not add the list before a real run shows the need.
- [ ] **A video of each feature, end to end, on the local app.** **Blocked by** "A proof on the local stack". The user wants proof that they can watch: the full local app (app and fender), not Storybook. The run builds the feature, then records one video that uses it end to end through the UI. The proof makes its own data (see "Decided"). It shows each state that the change touches, for example empty, with data, and error. The video plays on the task page in the web UI, and stays on disk. The PR gets one screenshot for each state, with the state name. `repos/fender.browser.run.md` starts Storybook today. Change it to use the running local URLs. Each run file needs a short note on how to reach each screen, because the test writer cannot read the source. Claim for the proof: one fender task gives a video of the local app that plays on the task page, and a screenshot of at least 3 states in the PR body.
- [ ] **No API key in a skill or a run file.** Find each place that asks for a key or a token, and change it to a local login. Known: `skills/triage/sources/sentry.md` falls back to `SENTRY_AUTH_TOKEN` when the Sentry MCP is not available. Change the fallback to tell the user to log in to the Sentry MCP. Claim for the proof: `grep -rE "_TOKEN|API_KEY" skills repos` finds no instruction to set a key.

### PR body and evidence

- [ ] **Full proof scripts with results, and a "Copy" button.** Each claim saves its full script (the test, or the backend script) and the full output of its run. The task page shows both, and has a "Copy" button. The button copies one Markdown text: for each claim, the script in a code block, then the command and its output in a code block. The user pastes the text into GitHub. Claim for the proof: on a done task, the button copies Markdown that has each claim's script and output, and the text renders on GitHub with no edit.

### Review, learning and evals

- [ ] **PR review inside the app, with a rerun on the latest changes.** The "Code reviews" page (`packages/daemon/ui/code-reviews.ts`) shows one list of findings for one run. Change it so that the user handles a PR review in the app:
  - The page for a PR shows the findings of each review run: location, severity, summary, failure case and the simple alternative, in the form of the `code-review` skill. It also shows the GitHub review comments of the PR, with the state of each thread.
  - A "Rerun review" button reviews the latest commit of the PR and gives a new list. Each finding shows `new`, `still open` or `fixed`, compared with the run before it. The page names the commit of each run.
  - The page updates while a review runs and when it ends, with no reload.
  - The user selects findings and clicks "Fix". This starts one task that fixes them on the same branch. The app does not post a reply on GitHub, because the user writes the replies.
  - Reuse `reviewOne` and `fixFindings` in `packages/daemon/src/review.ts`.

  Claim for the proof: on a PR with one review run, a new commit fixes finding F1. A click on "Rerun review" starts a run on the new commit, F1 shows `fixed`, and the other findings show `still open`. The page shows the new state with no reload. The page also lists the GitHub review comments of the PR.
- [ ] **Dreaming: learn from each week.** A weekly job runs in the workbench with the cron feature (`awb schedule`). It uses the same time of day as the standup job, so that `schedule.json` has one more job, on one day of the week. An agent reads the sessions of the week. It finds each correction from the user, each request that the user made two times, and each job that the user did more than one time. For each one, it changes the memory files that `awb` uses, such as project memory, by itself (see "Decided"). It saves the text before and after each change. The cron feature already saves each run (`job_runs`: state, end, output), and `awb schedule runs` and `awb schedule output` show them. The web UI has no page for this. Add a web UI page that lists each Dreaming run with its changes, each shown as before and after. Claim for the proof: a week with a known correction gives a change in a memory file that would prevent it. The job shows in `awb schedule status`, and the run shows in the web UI page with its before and after text.

### Usability

- [ ] **Approve or retry a failed claim.** The user can approve a failed claim when the user knows that the failure is acceptable. Today the gate fails the task when a claim fails, and the task cannot ship. The task page shows an "Approve" action for each failed claim, with a required note. An approved claim counts as passed for the gate. The PR body lists it as "Approved by the user, not proven by the run", with the note, and does not list it as passed. The task page shows "Retry task" today. Add "Retry" for one claim. Claim for the proof: on a task with one failed claim, "Approve" lets the task ship, the body marks the claim as approved by the user, and "Retry" for the claim runs that claim only.
- [ ] **A "Merge" button for the PR on the task page.** The user clicks it to merge the PR of the task into the base branch (`main`, or `master` in the Klaviyo repos). Only a click by the user merges. No agent, skill or scheduled job calls the merge route. A click on a draft PR first moves it out of draft, because GitHub does not merge a draft. The button uses `gh pr merge --merge`, so that the merge makes a merge commit and no rebase. The button shows only when GitHub says the PR can merge. When the PR cannot merge, for example a check failed or a review is missing, the page shows the reason in place of the button. Claim for the proof: on a task with a mergeable PR, one click merges it into the base branch, and the task state becomes `PR merged`. A test fails if any code path other than the button route calls `gh pr merge`.
- [ ] **Teammate research: the standup sources, for a teammate.** Run the same sources that the `standup` skill reads for the user, for a teammate: commits, PRs, `awb` tasks if any, Linear tickets, and Slack threads. Add a person argument to the standup source step, so that both share one code path. A web UI page shows the result, and `awb schedule` can run it at the standup time. Each item links to its source and has no item from memory. The result starts with a short summary, "What you need to know": what the teammate works on, and what touches the user's own work. Each point of the summary links to an item in the list. Claims for the proof: for one teammate, the result lists their commits and PRs of the day with links, and each matches `gh search` for that author. Each point of the summary links to an item in the list.
- [ ] **The sprint artifact lists my PRs of the week.** `awb:sprint` reads only Linear today. Add a section with the user's PRs of the week: open, merged and closed, with the review state of each. Reuse the PR source of the `standup` skill. Claim for the proof: the section matches `gh search prs --author @me` for the week.

### Klaviyo repos

- [ ] **App tests may use the main venv.** The app run file runs `make -s check-worktree-env` before pytest. That check printed "Environment OK" on the main checkout. Claim for the proof, not run: a failing test in the worktree fails the gate.

### `awb prove` pilot

- [ ] **Add `## seed` to the `run.md` of the expense app.** The History claims need one History entry in the seed data. This is not a Klaviyo repo, so the seed rule in "Decided" does not apply.
- [ ] **Rerun the pilot from the worktree code.** Use `lm-expense-chatbot-pwa` with its own `AWB_HOME`. The run costs about 5 USD, and the spend is approved. Check that no claim ends with "no test file", and find why the earlier run ended without `awb ship`. The earlier pilot (attempt e39d1a3c) passed C1 to C4 on the old code.

### Windows

- [ ] **Windows CI job.** Add a `windows-latest` GitHub Actions job that runs the unit tests of `paths.ts` and the e2e tests. No Windows machine is needed. Claims for the proof: the unit tests of `paths.ts` pass on macOS, Linux and Windows in CI, and the e2e tests pass on Windows with no change to the test files.

## Needs the user

- [ ] **PR taste file (`taste.md`).** Run this as a working session with the user, not as a background task. List about 20 recent PRs in app, fender and k-repo with `gh`. Use PRs of all authors, not only the user. The user marks each PR good or bad, with a reason. Write `taste.md`: 5 good examples, 5 bad examples, an "Always" list, a "Never" list, and the bar: "I would put my name on this and send it to someone I respect". `prBody` reads it. Claim for the proof: a body for the PR 169548 inputs has no item from the "Never" list.
  - Input from the notes: a good PR review, from Noel Keener: https://github.com/klaviyo/app/pull/173620#pullrequestreview-6281128970. A good review comment is in "Examples" below.
  - Input from the notes: the user calls the lint, format and typecheck output blocks in a Test Plan "noise, not useful". See "Examples" below. This is a candidate for the "Never" list.
- [ ] **A real run for each repo.** Pick one small fix for each repo. Run it with `awb:fix` or `awb:feat` to a draft PR. Record the result here. K-repo has no proof yet. A run needs `awb stack set` with one test claim. For fender, the test imports `../client/shared/filter-builder/src/...`. For app, run `direnv exec . make worktree-setup` in the worktree first.
  - Pick the fix: list 3 small open bugs for each repo from the Advanced Reporting "Bugs and Tech Debt" project in Linear. The user picks one for each repo. Each needs one test claim and no browser claim. The user runs it with their own login.
- [ ] **Multi-repo session proof.** `plan.md` adds `-C`. No run shows a Sentry issue that ends in a draft PR in `fender` from `~/Klaviyo/Repos`. Do this run by hand and record it.
  - Use the newest open Sentry issue in `#core-reporting-alerts` that points at fender code.
- [ ] **Rewrite the web UI for usability.** This is required. The user runs it in a separate session. The goal is usability: the user opens a page and knows what happens and what to do next. The user names React Table and ShadCN with TailwindCSS as options. The library choice and any mock happen in that session. The new pages must show the content of these items: the task page and its end state (PR 87, PR 94), the Docker logs of a proof, the PR review page, the Dreaming page, "Approve" and "Retry" for a claim, the "Merge" button, and the teammate page.
  - Add a live view of a stack: one line for each task with its state (waiting, doing, proving, shipped, failed), and nothing else.

## Blocked

- [ ] **An artifact for each PR stack.** **Blocked by** "Teammate research". When a stack ships, publish one artifact. The artifact has a summary, and a description of the work that was completed, with one collapsible block for each task. The user needs to know what `awb` implemented. The artifact also has a section on what teammates implemented, from "Teammate research". Write the template first, and show it in the PR for the user to approve. The artifact is not in STE. Claim for the proof: a shipped stack gives an artifact URL, and the URL shows in `awb show`.
- [ ] **Run the generator in the foreground.** **Blocked by** "Rerun the pilot from the worktree code". A prompt rule that says "call the generator in the foreground and wait for it". Test run A2 did not stall in background mode, so the rule may not help.
- [ ] **Retry a claim that has no test file.** **Blocked by** "Rerun the pilot from the worktree code". `eachClaim` takes a check for the test file. It runs the writer once more and then ends with "no test file". A stalled run costs about 10 minutes and 2 USD, so each retry is expensive.
- [ ] **Read the generated tests.** **Blocked by** "Rerun the pilot from the worktree code". Open `c1.spec.ts`, `c2.spec.ts` and `c3.spec.ts` of the pilot task and check that they test the claims.
- [ ] **Run the other 10 brainstormed tasks** for `lm-expense-chatbot-pwa`. **Blocked by** a passing pilot. Each task has its own worktree. Run at most 5 at one time (`AWB_MAX_STACKS`).
- [ ] **Hook processes can open a console window.** **Blocked by** a real Windows desktop. CI cannot show a console window. The item blocks no other work. Claude Code starts `hook-send.ts` on each tool call (`PreToolUse` and `PostToolUse` with matcher `*`). Our code cannot set `windowsHide` for them. Find out on Windows whether a window opens. If it does, send the events from one long-lived process, or use an HTTP hook, in place of a new `node` process for each call. Keep the draft PR block in `blockReason`. `docs/windows-hook-notes.md` has what the code shows: the hook command uses POSIX quoting, which `cmd.exe` does not read, so a path with a space can break.

## Unclear

- [ ] **Observability: does the work succeed?** The note says "I don't know if things are succeeding nowadays". PR 87 added an end state for each task and a 7 day summary. The live view of a stack is in the UI rewrite.
  - **Question:** Which question has no answer today? For example: a failed scheduled job, a failed PR check, or the rate of shipped tasks per week.
  - **Suggested answer:** a daily line in the standup output: tasks started, shipped, failed, and each failed scheduled job, with links.
- [ ] **Ticket autopilot.** The note says: "generate my upcoming tickets AND implement each of them AND tell me the status of each of the PRs and tickets". `awb:sprint` reads the tickets of the current and the next cycle. `awb:feat` implements one ticket. Nothing connects them.
  - **Question:** Does `awb` start a task for each ticket without the user, or does the user pick the tickets from the sprint artifact first?
  - **Suggested answer:** the user picks. The sprint artifact lists the tickets, and each picked ticket becomes one task. The status of each ticket and PR shows in the weekly artifact.
- [ ] **Debug each new Sentry issue from `#core-reporting-alerts`.** The note says "auto debug Sentry as they come into the #core-reporting-alerts channel (webhook?)". Slack thread: https://klaviyo.slack.com/archives/C02BGV4N5GT/p1797557854695059. `awb:triage` and `awb:fix` exist.
  - **Question:** Where does the user see the new issues, and where does the user start the fix?
  - **Suggested answer:** a scheduled job reads the channel each hour (no webhook) and runs `awb:triage` on each new issue. This is information only (see "Decided"). An app page lists each issue with its verdict. The user clicks "Fix" to start `awb:fix`, which stops at a draft PR.
- [ ] **Compare `awb` with lamina.** Johannes Traa presented a dev harness alternative: https://github.com/klaviyo/lamina.
  - **Question:** Do you want a comparison (what lamina does that `awb` does not, and the reverse), or is this only a reference?
  - **Suggested answer:** a one-page comparison. Take each idea that `awb` lacks and add it to this file as an item.

## Background and notes

Context for the items above. Not tasks.

### PR body and evidence

Goal: `awb ship` makes a PR like https://github.com/klaviyo/fender/pull/77123. The PR has a clear before and after screenshot, short bullet points, and 2 or 3 checks that prove the ticket requirements with real usage. The body tells what works and what does not work.

### Review, learning and evals

Goal: `awb` finds its own mistakes before a person does, and gets better each week. These items say what to build and why. They do not say how.

### Klaviyo repos (app, fender, k-repo)

The database shows no merged task for these repos. App has 2 done and 3 failed tasks. Fender has 5 closed tasks. K-repo has no task. The shared run files are in `repos/` in this repo. The local stack decisions are in `docs/decision-local-validation.md`. D1 and D2 in that file no longer apply.

### Proof cost

Video and trace stay on for browser claims, and stay on disk. The gate needs them as evidence. Do not reduce them.

### A background test-writer agent stalls for 10 minutes and writes no test

PR 88 added a time limit on each writer browser call. The notes below are from before that PR.

#### What we know

- The browser writer is a parent `claude -p` session. It starts the `playwright-test-generator` agent with the `Agent` tool.
- In 5 of 8 observed runs, the parent set no `run_in_background` value. `claude` ran the agent in the background, and the parent ended its turn at once.
- In those runs, the agent waited on one `mcp__playwright-test__browser_*` call for 8 to 9 minutes. The stall started 1 to 2 minutes into the agent. The tool was `browser_type` once and `browser_click` three times.
- At about 10:00 the call returned "The user doesn't want to proceed with this tool use". The agent wrote no file. `awb` read the last text of the parent and logged "success".
- In the 3 runs with `run_in_background: False`, the agent ended in 1.5 to 4.7 minutes and wrote files.
- `run()` in `packages/daemon/src/process.ts` kills a child only at `timeoutMs` (30 minutes). It has no 10 minute limit.
- The browser writer does not use `--setting-sources ""`, so the global hooks and permissions of the user load in it. A hook for compound `Bash` commands fired inside the writer in a test run.

#### Scratch tests

- A1 and A2 ran the writer for one claim, with no foreground rule, the global hooks loaded, and a 240 second limit.
- A1 was not valid. The scratch folder had no `node_modules` link, so the agent searched for `@playwright/test`.
- A2 was valid. The `Agent` call had no `run_in_background` value. The agent made a browser call every 1 to 2 seconds, wrote `c3.spec.ts`, and did not stall.
- So background mode alone does not cause the stall. The 240 second limit is too short to see a stall of 8 to 9 minutes. Each run cost about 2 USD.

#### What we do not know

- The cause of the stall. The guesses: a permission wait that nobody answers, the global hooks of the user, or a 10 minute limit on background agents in `-p` mode.

#### Mitigation in `prove-writer-fixes`

- The prompt asks for the agent in the foreground and tells the parent to wait for the file of each claim.
- `eachClaim` runs the writer once for each claim. It retries once when a claim has no test file.

#### Found cause: a browser call with no time limit (spend-lens, 2026-12-03)

- Task `e16fd4e5` (spend-lens, `awb/analysis-explore`), claim C6. The writer timed out after 30 minutes in 3 runs and wrote no test. The other 7 claims passed.
- In each run, the agent called `browser_click` on the "Pivot" radio of a segmented control. In run 3 the call started at 02:38:55 and returned "Connection closed" at 03:08:00. It made no other call in that time.
- The radio is an `<input type="radio" class="sr-only">` inside a `<label>`. Playwright finds the 1px input, but the label takes the pointer. A `click` or `check` by role retries the actionability check forever. A scratch page shows the same: `getByRole('radio').click({ timeout: 5000 })` times out, and a click on the label text works.
- The MCP `browser_*` call had no time limit, so one call could use the whole writer limit. PR 88 added the limit. This explains at least some of the stalls above. The 8 to 9 minute stalls may be the same cause.
- The app fix is in spend-lens: the `Segmented` input covers its label with `opacity: 0`, not `sr-only`.

#### Next steps

1. Rerun the pilot from the worktree code and check that no claim ends with "no test file".
2. If a stall occurs again, save the writer log and the subagent log of that run.
3. To test the guesses, run one claim 3 times with the global hooks and 3 times with `--setting-sources ""`. Allow 12 minutes for each run.
4. The writer has `Read`, `Glob` and `Grep` with no path limit. It read app source files in test run A2. Decide if this needs a limit.

### Where the raw notes went

The raw notes at the end of this file are sorted into items. Nothing is lost.

| Note | Where it is now |
| --- | --- |
| Local validation, full Klaviyo demos, a video demo for each feature | "Local Klaviyo validation" |
| PR description templates, 5 good and 5 bad examples | "PR taste file" |
| Observability | "Unclear: Observability" |
| Artifacts for my PRs each week and the tasks to do | "The sprint artifact lists my PRs of the week" |
| Produce artifacts as things are completed | "An artifact for each PR stack" |
| Research what teammates do, and explain what I need to know | "Teammate research" |
| Cron tasks, standup skill, run on a loop | Done: PR 90 |
| Upcoming tickets, implement each, status of each | "Unclear: Ticket autopilot" |
| Dreaming, every night at 11 | "Dreaming", with the newer spec in "Decided" |
| Evals | Done: PR 92 |
| Automatic adversarial code review | Done: PR 96 |
| PR review handling | "PR review inside the app" |
| Auto debug of Sentry from `#core-reporting-alerts` | "Unclear: Debug each new Sentry issue" |
| A good PR review example, and the noise in a Test Plan | "PR taste file" and "Examples" |
| Lamina, the dev harness alternative | "Unclear: Compare `awb` with lamina" |
| A list of agent project ideas | "Ideas outside `awb`" |

### Examples

<details>
<summary>A good review comment (all optional and not blocking)</summary>

- `DashboardWidgetGrid.tsx:136`: this Set is functioning as a tombstone for server-confirmed deletes while the invalidated vizzes query catches up, so the behavior is sound. A cleaner ownership boundary would be for `useDeleteFlexDashboardViz` to `setQueryData` after the DELETE succeeds (then still invalidate in the background), which would let this component render directly from React Query without mirroring server state locally. Since the cache update can remain pessimistic, it would not require rollback logic. If we keep the Set for scope, could we rename/comment it as a server-deletion tombstone so its purpose is explicit?
- `DashboardWidgetGrid.tsx:246`: mapping the deletion across every snapshot can leave enabled no-op history entries. For example, if past/present differ only in the deleted widget's position, filtering that ID makes both snapshots equivalent while `canUndo` remains true. The least-complex policy may be to treat a permanent delete as a history boundary and reset to the filtered present; if preserving unrelated history matters, we could instead rebase and compact equivalent snapshots.
- `DashboardPage.test.tsx:656`: this begins with no existing history, so it doesn't exercise the `mapAllSnapshots` behavior used by delete. It would be useful to first create a layout history entry, delete that widget, then traverse Undo/Redo and verify the widget never returns, the deleted ID is absent from a subsequent Save payload, and we do not expose an enabled history action that is now a no-op.
- Documentation follow-up: the implementation and modal now correctly treat a confirmed server delete as permanent/non-undoable, but the PR description and manual test plan still say delete creates a history entry and Undo brings the widget back. Could we update those sections so reviewers test the behavior this version actually implements? Otherwise, the new delete direction looks much safer and resolves the earlier resurrection issue.

</details>

<details>
<summary>Test Plan blocks that the user calls noise</summary>

````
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
````

</details>

### Ideas outside `awb`

Agent projects, not planned. Agent, then harness, then loop, then graph: the system improves while the user sleeps.

1. Terminal agent: autonomous shell execution with self-debug loops. Target: top 10 on Terminal-Bench.
2. Computer-use agent: a browser agent that books, fills and extracts on live sites. Target: 90% task success, human takeover under 10%.
3. MCP server suite: 3 production MCP servers with auth, rate limits and docs. Target: 500+ installs, or one real team adopts it.
4. Agent red-team scanner: it fuzzes your own agents for injection and tool abuse. Target: find and patch 10+ vulnerabilities, and publish the report.
5. Stateful long-running agent: Temporal-checkpointed workflows that survive crashes. Target: a 24 hour task resumes cleanly after `kill -9`.
6. Cost-aware model router.
