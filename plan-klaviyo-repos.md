# Plan: the Klaviyo repos section of docs/TODO.md

## Brief

Six code items. Two items need a real run, so this plan reports what each run needs and does not do it.

The run files and the rules files live in `$AWB_HOME/repos/`. They hold paths of this machine, so a teammate cannot use them. This plan moves the shared copies into the repo, in `repos/`. The files use `${AWB_HOME:-$HOME/.awb}` in place of a home path.

## Changes

1. `repos/` folder, tracked, for a teammate to read:
   - `README.md`: how to copy the files to `$AWB_HOME/repos/`.
   - `app.md`, `app.run.md`, `fender.md`, `fender.run.md`, `fender-browser.run.md`, `k-repo.md`, `k-repo.run.md`.
   - `fender-jest-proof.sh`, `k-repo-pants-proof.sh`.
2. Fender proof covers one package. `repos/fender-jest-proof.sh` finds the package from `git diff --name-only <merge-base> HEAD` and runs that package's `jest.config.ts`. `AWB_FENDER_BASE` sets the base ref (default `origin/master`). A test file goes to the package named in its import prefix.
3. Fender browser proof. `repos/fender-browser.run.md` adds a `## start` block for Storybook and keeps the jest `## test` block. A jest-only proof stays in `fender.run.md`, so the browser command cannot break a test-claim run.
4. Fender cross-package changes. `repos/fender.md` names `yarn constraints` and `yarn exec turbo check-types --filter=@klaviyo/<pkg>...`.
5. Remove the local paths from the run files. Every tracked file uses `${AWB_HOME:-$HOME/.awb}/repos`. The live copies in `~/.awb/repos/` get the same content.
6. Move the worktree environment into the run file. `repos/fender.run.md` sets `CI=true` and `SKIP_DIRENV_NIX_ENFORCEMENT=true` in `## setup` and `## test`.
7. App tests may use the main venv. `repos/app.run.md` stops the `env -u VIRTUAL_ENV` that runs after `direnv exec`. That unset turns off the source-tree guard in `bin/pytest`. The test command runs `make -s check-worktree-env` first, so a `bin/pytest` of another checkout fails the gate.

## Tests

### Unit

- `packages/daemon/test/fender-proof.test.ts`: a temp git repo with two packages. The script runs the jest config of the changed package only, and removes its copy folder.
- `packages/daemon/test/repos.test.ts`: the tracked run files have no home path, parse, and carry the fender environment. The app test command keeps `VIRTUAL_ENV` and runs `check-worktree-env` before `bin/pytest`.
- `npm test`, `npm run typecheck`.

### Manual

Not done in this worktree. Each item needs one real run in its repo:
- Fender: a task with one test claim in `client/shared/filter-builder`.
- Fender: a task with one browser claim, with `fender-browser.run.md` as the run file.
- App: a task with one test claim. A red test must fail the gate.
- K-repo: one test claim.

## Not done

- "A real run for each repo" and "Multi-repo session proof" open draft PRs in the Klaviyo repos. The user picks the fix. This plan reports what each run needs.
