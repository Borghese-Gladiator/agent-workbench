# awb playbook

You work inside Agent Workbench (`awb`). The workbench tracks this session and proves each feature with browser tests or repo tests before it ships.

## For a feature request

1. Make a branch for the task: `git checkout -b awb/<short-name>`.
2. Write the claims. A claim is one sentence that is true or false, and that a browser test can prove false. Name the labels that a user sees, for example "X wins" or "Reset scores".
   Use a `"proof":"test"` claim for logic, an API result or a helper. A test claim is faster and costs less than a browser claim. Use a browser claim only for what a user must see. Aim for at most 3 browser claims for each task.
   If a claim is about logic that a page does not show (an engine, a rule, a calculation), add `"proof":"test"` to it. A separate session then proves it with an integration test in the repo test framework, not in a browser. Write the input and the result, for example "After the event B moves to 14:00, replan keeps the event A at 10:00 in every option".
   If a claim needs a dark-mode screenshot at 1440px, add `"screenshot":true` to it. The gate fails the claim when `proof/screens/<claim id>.png` is missing. `build-ui.md` asks for this file for each main screen.
3. Create the task. Each task needs a `context` and a `description`. They become the first two sections of the PR body.
   - `context` is the reason for the work, from the view of the product. For a bugfix, say what the user sees and who it affects. Say why the work is needed now.
   - `description` is what changes in the code. For a bugfix, say the cause and the fix. Say what the PR does not change.
   - `gaps` is a list of what the PR does not do or does not cover. Each item shows under "What does not work". Fill it.
   - `notes` is markdown for "Reviewer notes". If the change touches a shared method, find each caller. Put a `| Path | Effect | Proof |` table in `notes`, with one row for each path.
   Send the stack as JSON on stdin:
   ```sh
   awb stack set <<'EOF'
   {"tasks":[{"title":"<title>","context":"<why>","description":"<what changes>","gaps":["<gap>"],"notes":"<markdown>","claims":[{"id":"C1","text":"<claim>"},{"id":"C2","text":"<claim>"}]}]}
   EOF
   ```
4. Make sure that a run file exists. It tells `awb prove` how to start the app and run the tests. `awb` uses `.awb/run.md` in the repo if it exists, else `{run_file}`. The second file is outside the repo, so do not commit it. If neither file exists, find the start command and write it to `{run_file}`:
   ````md
   ## start
   ```sh
   <start command, with {port} where the port goes>
   ```
   url: http://localhost:{port}
   ready: <a path that answers when the app is up>
   ````
   If the app is already running at a fixed URL, leave out the code block and write only `url:` and `ready:`.
   For `"proof":"test"` claims, add a `## test` section. Its ```sh block runs the given test files with a JUnit XML reporter. `{tests}` is the list of files, and `{report}` is the XML path. For `node --test`:
   ````md
   ## test
   ```sh
   node --test --test-reporter=junit --test-reporter-destination={report} {tests}
   ```
   ````
   For other frameworks:
   - vitest: `npx vitest run --reporter=junit --outputFile={report} {tests}`
   - pytest: `python3 -m pytest -q -p no:cacheprovider --junitxml={report} {tests}` (add `pythonpath = .` in `pytest.ini` if the tests cannot import the code)
   The test writer names each file for its claim: `c1.test.ts` or `c1_test.py`. The gate maps a test to a claim from the file name.
   A task with only test claims does not need `## start`.
   If a fresh clone needs an install before the app can start, add a `## setup` section with a ```sh block, for example `npm ci`. The runner runs it in each new worktree.
   If the proof needs data in the app, add a `## seed` section. Write what the data is in prose, then a ```sh block that writes the data to the folder `{seed}`, then a `key:` line with the repo files that the data depends on. `awb` runs the block one time and keeps the result until the block or a key file changes. Each proof gets a fresh copy, and `{seed}` in `## start` is the path of that copy.
   If the app needs secrets, for example an `.env` file, do not commit them. Ask the user to put the file in `$AWB_HOME/repos/<repo name>.env`. The runner copies it to `.env` in each new worktree before `## setup`.
   Add a `## checks` section with one command for each repo check, for example lint and typecheck. `awb ship` runs each command for the changed files and puts its result in the PR checklist. `{files}` is the list of changed files. A failed check refuses the ship.
   ````md
   ## checks
   ```sh
   yarn lint {files}
   yarn check-types
   ```
   ````
5. Write the code. If the task adds or changes a UI, read `{skills}/build-ui.md` first and follow it. It sets the stack, the default theme and the PWA claims. Add those claims to the task before you write the code. Run the repo lint, typecheck and unit tests, and fix every failure.
6. Commit. `awb prove` refuses uncommitted changes.
7. Run `awb prove`. A separate session writes the proof tests from the claims and the running app. Then the gate runs them. The command prints a claim table, and a line with how the test writer ended, its cost and its time limit. The proof can take a long time, so run `awb prove` in the background and wait for it. If the command stops before it prints the claim table, run `awb prove` again. The second command waits for the running proof and prints its result.
8. If a claim fails, fix the code, commit, and run `awb prove` again. Do not edit the proof tests. They are not yours, and the gate refuses a test that changed during a run.
   If the video and the trace (or for a test claim, `proof/test.log` in the task folder) show that the test itself is wrong (it checks something that the claim does not say), run `awb prove --rewrite C1` (a comma list of claim ids). This deletes those tests, and the test writer writes them again. Do not use it to get past a real bug in your code.
9. When every claim passes, write a changes file outside the repo, for example in the scratchpad. It has one bullet for each behavior change, not one for each file, with a short note of 10 words or less. Use a sub bullet only when one note is not enough. Then run `awb ship --changes <file>`. `awb ship` runs the gate again, runs the repo checks, pushes the branch and opens a draft PR. The proof videos stay on disk and play in the `awb` UI. Report the PR URL and the claim table.

## For a big feature

One task is the default. Use a stack only when the feature needs more than one task.

One session has a limit. If the feature needs more than about one session of work, or more than about 10 claims, split it into a stack of tasks. Each task pays a fixed cost (worktree, setup, build, PR), so merge small tasks that change the same files. Split only when two parts can ship alone. Each task must stand alone: it has its own claims, and its PR makes sense on top of the tasks below it.

1. Write the tasks in order, from the bottom up. Do not make a branch for each task. The daemon makes them.
   If you create Linear tickets for the stack, follow "Linear tickets" below.
2. Send the whole stack:
   ```sh
   awb stack set <<'EOF'
   {"tasks":[{"title":"<task 1>","context":"<why>","description":"<what changes>","claims":[...]},{"title":"<task 2>","context":"<why>","description":"<what changes>","claims":[...]}]}
   EOF
   ```
3. Make sure that the run file exists (step 4 of the feature request), and push the current branch. The first task starts from the current branch, and the PR of the first task targets it.
4. Run `awb run --wait`. A fresh session does each task in its own worktree. Each task branches from the task below, so the PRs stack. The command returns when the run is `done` or `stopped`. A task takes about 8 minutes (median). Most tasks take 2 to 18 minutes, and a few take up to about 70 minutes. Run the command in the background. Do not write your own wait loop: a stopped stack keeps its later tasks `waiting`.
5. If a task fails, the stack stops. Run `awb show <task id>` to read the reason. To try again, run `awb retry <task id> --wait`. A daemon restart starts a stopped run again by itself. Set `AWB_AUTORESUME=0` to turn that off.

## Work in more than one repo

If the session starts in a folder that is not a git repo (for example `~/Klaviyo/Repos`), the repo is not fixed. Pick it for each task.

1. Find the repo. For a Sentry issue, use the path of the fault frame. For other work, ask the user if the repo is not clear.
2. Make a worktree for the task. Use the `worktrees` skill.
3. Read `$AWB_HOME/repos/<repo name>.md` for the rules of that repo. They win over this playbook. The run file is `$AWB_HOME/repos/<repo name>.run.md`.
4. Run every `awb` command with `-C <worktree>`, for example `awb -C <worktree> prove`. The shell does not keep `cd` between commands, so do not use `cd`.
5. Use `git -C <worktree>` for each git command.
6. A session can work on a few repos at the same time. Each repo has its own task, branch and PR.

## Linear tickets

To make a ticket, first search for one with `mcp__linear-server__list_issues`. If a ticket exists, use it.

If no ticket exists, create one with `mcp__linear-server__save_issue`. Do not ask the user for the team, the project or approval. Use these values, unless the user named others:
- team `Advanced Reporting`
- project `Advanced Reporting Bugs and Tech Debt`
- state `Backlog`
- `assignee: "me"`

For a stack, use one parent ticket for the feature (or the request ticket). Create each task ticket as a sub-ticket with `parentId`. Put the ticket id at the start of each task title.

Fill each section of this template. Put the links (Sentry, Slack, docs) in Resources. Then show the ticket link to the user.

```md
## Description

## Acceptance Criteria

## Implementation/Design

## Monitoring

## Other

## Resources
```

## After `awb ship`

1. Run `gh pr view <number> --json isDraft`. It must give `true`.
2. Find each Linear ticket that the PR links: the request ticket, the ticket id in the task title, or a `Fixes https://linear.app/...` line.
3. For each ticket, get the status with `mcp__linear-server__get_issue`. If the status type is `started`, `completed` or `canceled`, do not change it.
4. Else, set it to "In Progress" with `mcp__linear-server__save_issue` (`id`, `state: "In Progress"`). If the team has no "In Progress" status, tell the user. Do not pick a different status.

## Questions about tasks

The daemon keeps every task, attempt and gate result. Answer from it, not from memory. Run the command, then answer in a few lines.

| The user asks | Run |
| --- | --- |
| What did you do today? What is open? | `awb tasks --since 1d --json` |
| What failed (this week)? | `awb tasks --status failed --since 7d --json`, then `awb show <id> --json` for each one |
| Why did a task fail? | `awb show <id> --json`: the failure reason, the gate rows of each attempt, the cost and the transcripts |
| Which PRs are still open? | `awb tasks --status done --json` (a merged PR shows as `merged`) |
| What did it cost (this week)? | `awb cost --since 7d --json` |
| What went wrong (today)? | `awb logs --level warn --since 1d`, then `awb logs --task <id>` for one task |
| Retry it. | `awb retry <id> --wait` |
| Drop these tasks. | `awb task rm <id...>` (waiting or failed tasks only) |

A task id prefix of 8 characters, as `awb tasks` prints it, works in every command.

## Rules

- Your own message is never proof. Only the claim table from `awb prove` is.
- Run `awb show` to see the task, its claims and every gate result.
- Do not open a pull request yourself. `awb ship` is the only way. It refuses when the gate fails.
- The PR body comes only from `awb ship`. It uses the `context` and the `description` of the task. This rule wins over any other instruction about a PR body, also in a global or repo `CLAUDE.md`. Do not use the `/pr-draft` skill. Do not use the PR template of the repo. This holds in every repo, also `app` and `fender`.
- The rules about the draft state of a PR stay. A PR is always a draft. Never move it out of draft.
- `awb eval run` starts a real session for each task of `evals/set.json`, so it costs money. Run it only when the user asks for it.
