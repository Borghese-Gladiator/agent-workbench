---
name: feat
description: Use when the user asks to implement a feature, from a request, a Linear ticket URL or id, or a GitHub issue. Writes a plan, makes a worktree, writes claims, writes the code, proves each claim with `awb prove`, and ships a draft PR with `awb ship`. Splits a big feature into a stack of tasks.
argument-hint: "<feature request | linear-url | github-issue-url>"
---

# Feat

The result is one of these:
- **Shipped:** a draft PR, and a claim table in which every claim passes.
- **Blocked:** a reason and evidence. No PR.

Your own message is never proof. Only the claim table from `awb prove` is proof.

## 1. Get the request

- A Linear URL or id: call `mcp__linear-server__get_issue`, then `mcp__linear-server__list_comments`. Never use `curl` or `fetch` for a Linear URL.
- A GitHub issue URL: run `gh issue view <url> --comments`.
- Free text: use it as it is.

Write the request in 2 sentences: who needs the feature, and what they can do after the change. If you cannot write the 2 sentences, ask the user one question. Do not ask more than one.

## 2. Find the repo and make a worktree

Run `git rev-parse --show-toplevel`. If the folder is not a git repo, pick the repo from the request, and ask the user only if it is not clear.

Use the `worktrees` skill. Branch: `awb/<short-name>`, from `origin/HEAD`. If the session is in the repo already and the user wants no worktree, run `git checkout -b awb/<short-name>`.

Read `$AWB_HOME/repos/<repo name>.md` if it exists. Its rules win over this skill.

## 3. Read before you plan

Find the code that the feature touches. Trace the flow from the entry point to the data. Use these steps in order and stop at the first that works:
1. Reuse a helper, type or pattern that exists in the repo.
2. Use the standard library or a feature of the platform.
3. Use a dependency that the repo has already.
4. Write new code.

Do not add a new dependency for something that a few lines can do.

## 4. Write plan.md

Write `plan.md` in the worktree root. Do not commit it.

```md
# <feature title>

## Brief
<the 2 sentences from step 1>

## Changes
<each file, and what changes in it>

## Tests
### Unit
<each test, with its input and its result>
### Manual
<backend: a Python test script. frontend: a list of browser actions.>
```

Do not stop to ask the user to review the plan. Go to step 5.

## 5. Write the claims

A claim is one sentence that is true or false. A browser test can prove it false. Use the labels that the user sees, for example "Reset scores".

If a claim is about logic that a page does not show, add `"proof":"test"` to it. Write the input and the result.

If the feature adds or changes a UI, read `build-ui.md` in the folder of this skill first, and follow it. It sets the stack, the default theme and the PWA claims. Add those claims to the task.

Use a `"proof":"test"` claim for logic, an API result or a helper. A test claim is faster and costs less than a browser claim. Use a browser claim only for what a user must see. Aim for at most 3 browser claims for each task.

Each task pays a fixed cost (worktree, setup, build, PR). Merge small tasks that change the same files into one task. Split only when two parts can ship alone. If the parts do not depend on each other, make the parts separate one-task stacks, so that they run in parallel.

If the feature needs more than about 10 claims, or more than one session of work, split it into a stack of tasks. Each task must stand alone. Write the tasks from the bottom up. Follow "For a big feature" in the playbook.

## 6. Create the task

Each task needs a `context` and a `description`. They become the first two sections of the PR body.

- `context`: why the work is needed, from the view of the user.
- `description`: what changes in the code, and what the PR does not change.

- `gaps`: a list of what the PR does not do or does not cover. Each item becomes a bullet under "What does not work". Fill it. An empty list says "No known gaps".
- `notes`: markdown for "Reviewer notes". If the change touches a shared method, find each caller with `grep`. Put a `| Path | Effect | Proof |` table in `notes`, with one row for each path.

```sh
awb stack set <<'EOF'
{"tasks":[{"title":"feat: <what the user can do>","context":"<why>","description":"<what changes>","gaps":["<what it does not cover>"],"notes":"| Path | Effect | Proof |\n| --- | --- | --- |\n| <caller> | <effect> | <test or claim> |","claims":[{"id":"C1","text":"<claim>"}]}]}
EOF
```

Make sure that a run file exists. If it does not exist, follow step 4 of "For a feature request" in the playbook.

### Linear tickets

To link the PRs, each task needs a Linear ticket. Create the tickets before `awb stack set`, with `mcp__linear-server__save_issue`. First search with `mcp__linear-server__list_issues`, so you do not make a duplicate.

- Set `assignee: "me"` on each ticket that you create.
- One task: use the request ticket. If there is no request ticket, create one ticket.
- A stack: use one parent ticket for the feature. The parent is the request ticket, or a new ticket. Create one sub-ticket for each task with `parentId: "<parent id>"`. Do not create a separate ticket that has no parent.
- Use the team and project of the request ticket. Else use team `Advanced Reporting`, project `Advanced Reporting Bugs and Tech Debt`, and state `Backlog`.
- Put the ticket id at the start of each task title, for example `ADV2-869 feat: ...`. `awb ship` reads the id from the title and links the ticket in the PR body.

## 7. Write the code

1. Make the smallest change that makes each claim true.
2. Do not write comments, unless the user asks.
3. Write the unit tests of the plan. Use the test style of the repo. Keep them small. Use `parametrize` in `pytest`.
4. Run the lint, the typecheck and the unit tests of the paths that the diff touches. Fix each failure.
5. Commit. Use `feat: <what changed>`. Do not push. Do not put `Fixes` or `Resolves` in a message.

## 8. Prove

1. Run `awb prove` in the background, and wait for it. It prints the claim table.
2. If a claim fails, fix the code, commit, and run `awb prove` again. Do not edit the proof tests.
3. If a proof test checks something that the claim does not say, run `awb prove --rewrite <ids>`. Do not use it to get past a real bug.
4. After 3 failed runs of the same claim, stop. Report the claim, the output, and what you tried. The result is **Blocked**.

## 9. Ship

1. Write a changes file outside the repo. Write one bullet for each behavior change, not one for each file.
2. Run `awb ship --changes <file>`. It opens the draft PR.
3. Do the steps in "After `awb ship`" in the playbook.

Never run `gh pr create` or `gh pr ready`. Never request reviewers. Never edit the PR body after `awb ship`.

## 10. Report

Give the user the PR URL, the branch, and the claim table. Say that the PR is a draft. Say what the proof does not cover.

## Rules

- Do not weaken a claim so that it passes.
- Do not write to Slack or Linear, other than the status change in step 9.
- If a step needs a credential, use the identity that the repo already uses. Do not use a personal token.
