# Decision: how a full local validation runs on this machine

**Superseded in part (2026-12-18):** D1 and D2 no longer apply. Do not use `klaviyo-local-seed` or `assetSource`. The proof script makes its own data through the local UI, the local app API, or a Django shell script that inserts rows. An error in the Docker logs fails the gate. See "Decided" in `docs/TODO.md`.

## Brief

`awb validate` runs a stack recipe (PR #76). The first real run on the Klaviyo stack failed. This note records what we learned and what we decide.

The goal is one thing: the run must work on the local machine of the owner. Other users of the recipe do not matter for now.

## What the real run showed

1. `make worktree-up` stopped at `check-aws-dev-login`. The AWS login was not visible to the process.
2. `s2a-login` is a shell function. It exports `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN` into the current terminal and writes nothing to disk. A login exists only in the terminal where it ran.
3. The daemon is a background process with no terminal. It cannot get a login from a terminal that it did not start in.
4. The owner starts the stack with `s2a-login`, then Docker, then `make up`, in the main `app` checkout. A start takes about 10 seconds. The run used `make worktree-up` in a worktree, which is a different path.
5. `waitService` kept polling a URL for the full timeout after the service process had already exited.
6. `awb validate` is one long HTTP call. The client gave up after about 5 minutes with `fetch failed`.

## Decisions

### D1. The recipe stays a caller of `klaviyo-local-seed`

The seed code is Python. It runs inside the Django environment of `app` and imports its settings, models and factories. The workbench is Node and generic, and it cannot create a company or a billing plan.

The workbench owns the order of the steps, the undo and the evidence. The seed tool owns the Klaviyo data. We do not copy the builders into the workbench, and we do not move the tool into `app` or `k-repo`.

The tool already takes `APP_REPO` and `FENDER_REPO`, so it works against any worktree. The recipe sets both.

### D2. Do not delete `klaviyo-local-seed`

The repo has no remote. A delete cannot be undone. Make a local backup first:

```sh
git -C ~/GitHub/klaviyo-local-seed bundle create ~/klaviyo-local-seed.bundle --all
```

A bundle holds only committed work. Copy `seed/.seeded-accounts.json` and `seed/.fender-gate-overrides.json` by hand if they matter. We did not check the working tree for untracked files.

### D3. A service can be "already running"

A service that has a `ready` URL and no start command is a running service. The daemon waits for the URL and does not start a process. The owner starts `make up` and `yarn dev` in their own terminals, with their own login.

The daemon then does the preflight, the gate, the seed, the verify and the evidence. The agent drives the browser and saves one screenshot for each check.

This removes three problems at once: the login that the daemon cannot see, the conflict with the rule in the `app` AGENTS.md that an agent must not start the stack, and the different start path.

A service that has a start command works as before. It stays for repos where the daemon can start the stack.

### D4. A service that exits fails the run at once

When the process of a service exits, `waitService` stops and reports the last lines of its log. It does not wait for the timeout.

### D5. `awb validate` does not use one long HTTP call

The start returns at once with an id. The CLI polls `GET /api/validate` and prints each step. A stack that takes longer than 5 minutes is then not an error.

### D6. The caller env reaches every step

The CLI sends its env to the daemon, and the daemon passes it to each step (commit 8022cf9 on PR #76). This helps when the owner runs `awb validate` in the terminal that has the login. It is not enough alone, because a daemon that started earlier still runs in its own env, and a login expires.

## Open choice for the fender gate

The gate edits fender source. `yarn dev` must then reload it. There are two ways:

- A throwaway fender worktree. The seed tool edits only that worktree. The owner runs `yarn dev` there. This is the safe default.
- The main fender checkout. The gate touches the real checkout, and the clean-git check of the seed tool is the only guard.

Default: a throwaway worktree, until the owner says otherwise.

## Changes

1. `packages/daemon/src/stack-recipe.ts`: a service with `ready` and no start block parses as running. The parser keeps the `ready:` rule.
2. `packages/daemon/src/stack-run.ts`: do not start a service that has no command. Wait for its URL.
3. `packages/daemon/src/process.ts`: `waitService` takes the process and stops when it exits.
4. `packages/daemon/src/validate-routes.ts`, `packages/cli/src/main.ts`: start returns an id. The CLI polls.
5. `docs/stacks/klaviyo.example.md`: services are URL-only. The preflight checks that both URLs answer, and says which command to run if they do not.
6. Tests: a running service is not started, an exited service fails at once, and a long start does not time out the CLI.

## Known limit

The daemon cannot start a stack that needs a terminal login. The owner starts it. The run fails at the preflight with a clear message when a URL does not answer.

## Not in this decision

- Copying the seed builders into the workbench.
- Moving the seed tool into `app` or `k-repo`.
- A shared remote for the seed tool.
- A real run on the Klaviyo stack. That comes after the changes above.
