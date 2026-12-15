---
name: worktrees
description: Use when you create, enter, resume or remove a git worktree for any repo. Puts each worktree in ~/LOCAL_worktrees/<repo>/<branch> (~/Klaviyo/Repos/LOCAL_worktrees for a Klaviyo repo), runs the setup, and checks that tools use the worktree source and its own dependencies, not the main checkout.
---

# Worktrees

Say at the start: "Using the worktrees skill to make an isolated workspace."

## Where a worktree goes

`~/LOCAL_worktrees/<repo name>/<branch, with / changed to ->`

For a repo in `~/Klaviyo/Repos`, use `~/Klaviyo/Repos/LOCAL_worktrees/<repo name>/<branch>`. The `WorktreeCreate` hook uses that folder, so all Klaviyo worktrees stay in one place.

Examples:
- `~/Klaviyo/Repos/app`, branch `awb/sentry-prod-1a2b` → `~/Klaviyo/Repos/LOCAL_worktrees/app/awb-sentry-prod-1a2b`
- `~/GitHub/agent-workbench`, branch `fix/x` → `~/LOCAL_worktrees/agent-workbench/fix-x`

The folder is outside every repo, so no repo needs a `.gitignore` entry. Never put a worktree inside the repo: it adds files to `git status` and to the IDE file watchers.

The daemon keeps its own task worktrees in `$AWB_HOME/worktrees/`. Do not touch them. This skill is for the worktrees that you make in the chat.

## Make or resume a worktree

1. Find the repo root. It is the parent of the `.git` folder that this command prints:
   ```sh
   git rev-parse --path-format=absolute --git-common-dir
   ```
   The repo name is the last part of the repo root path.
2. Run `git fetch origin`. Then look for a `WorktreeCreate` hook in `~/.claude/settings.json`:
   ```sh
   grep -n WorktreeCreate ~/.claude/settings.json
   ```
   If the hook exists, run `EnterWorktree({name: "<branch>"})` and go to step 5. If the session started in `~/Klaviyo/Repos`, which is not a git repo, use `EnterWorktree({name: "<repo>/<branch>"})`, for example `app/timothyshee/core-793-foo`. The hook makes or resumes the worktree and chooses its folder. Do not use `path` in this case: since Claude Code 2.1.308, `EnterWorktree({path})` asks the user for approval every time, also when an allow rule matches.
   If there is no hook, do steps 3 and 4. Do not use `name` without the hook: the worktree then goes in `.claude/worktrees/` inside the repo.
3. If the target path exists, go to step 4. Else, make the worktree. Use the first case that applies:
   - The branch exists locally: `git worktree add <path> <branch>`
   - The branch exists only on origin: `git worktree add --track -b <branch> <path> origin/<branch>`
   - The branch is new: `git worktree add --no-track -b <branch> <path> origin/HEAD`. The first push needs `git push -u origin <branch>`.
4. Enter it with `EnterWorktree({path: "<path>"})`. The user must approve this call. Do not use `cd`: the shell goes back to the launch folder after a `cd` outside it, and later commands then run in the wrong repo. If you are in a worktree already, run `ExitWorktree({action: "keep"})` first.
   `EnterWorktree` refuses a worktree of a repo that is not the launch repo or inside it. In that case, do not enter it. Use absolute paths: `git -C <path> ...` for git, and the full path for each file and command.
5. Run the setup:
   - If the run file has a `## setup` block, run it. The run file is `.awb/run.md` in the worktree, else `$AWB_HOME/repos/<repo name>.run.md`.
   - Else, if the repo has a worktree target (for example `make worktree-setup` in `app`), run it.
   - Else, find it from the repo: `package-lock.json` → `npm ci`; `yarn.lock` → `yarn install`; `pnpm-lock.yaml` → `pnpm install`; a Python repo → make a venv in the worktree and run its documented install.
   A worktree needs its own dependencies. Do not use the `node_modules` or the venv of the main checkout: the main checkout can be on an older commit, and its packages then do not match the branch.
6. Check and report:
   ```sh
   pwd
   git branch --show-current
   git log --oneline -3
   ```
   Report the path and the branch name. They are different when the branch has a `/`.

## Check that tools use the worktree source

Some repos have entry points with absolute paths to the main checkout. Then a test in the worktree runs the code of the main checkout. Before you trust a test result in a worktree, print the file of the module under test with the Python that the tests use:

```sh
<worktree>/.venv/bin/python -c "import <module>; print(<module>.__file__)"
```

The path must be in the worktree. If it is in the main checkout, the worktree has no setup of its own. Go back to step 5 and run the setup. Do not fix it with `PYTHONPATH` and the main venv: the import path is then correct, but the packages are still those of the main checkout. Do not continue with a wrong path.

## Remove a worktree

Run these from the main repo, not from the worktree:

```sh
git worktree remove <path>
git worktree prune
git worktree list
```

`git worktree remove` refuses when the worktree has changes. Do not add `--force` unless the user asks.

## Gotchas

- **`app` (`~/Klaviyo/Repos/app`).** A new worktree has an empty `.venv` and no `bin/pytest`. Run `make worktree-setup` once, with the direnv env (see below), and set `KL_NO_AUTO_WORKTREE_SETUP=1` for the `direnv export` call so that the export does not start the setup too. The setup takes a few minutes. At the end it prints "Environment OK: bin/pytest runs <worktree>/.venv and imports <worktree>/src". After that, use `bin/pytest` in the worktree. The package is in `src/learning/app`, not `src/app`. Commit and push with `--no-verify`.
- **direnv.** A new Bash call does not keep the env of the call before it. Run `direnv allow <worktree>` once. Then run `direnv export json` in the worktree, save the output to a file, and start each command with that env. A small script that loads the JSON and runs one command is the simplest way.
- **fender.** Load direnv first, as above. Then run `yarn install`.
- **Wrong folder.** Before each git command that changes state, run `pwd` and `git branch --show-current`.
- **Approval prompt.** `EnterWorktree({path})` gives a `safetyCheck` prompt that settings cannot allow. `EnterWorktree({name})` with a `WorktreeCreate` hook uses the allow rule and gives no prompt. To see which one a call got, read `permissionDecision` on its result in the session transcript.
