# Plan: PR body and evidence

## Brief

This work does the section "PR body and evidence" of `docs/TODO.md`, in its order.

1. Remove the video upload to GitHub.
2. Play a claim video in the UI.
3. Upload screenshots for the PR body.
4. Before and after screenshots.
5. A short Test Plan checklist.
6. Report the repo checks.
7. Add the ticket link and the reviewer notes.
8. (Skipped: "Choose which PR template wins" is a decision for the user.)
9. Test that a PR stays a draft.

## Changes

1. Remove the video upload (`packages/daemon/src/ship.ts`)
   - Delete `uploadVideos` and every `gh release` call.
   - Remove `videoUrls` from `BodyInput` and from `prBody`. The body has no `.mp4` link.
   - The video files stay in `$AWB_HOME/tasks/<id>/proof/`.
2. Video in the UI (`e2e/ui.e2e.ts`, `e2e/ui.spec.ts`)
   - The Task view already plays each claim video. Add a browser test that opens the Task view of the shipped task and plays one claim video.
   - The Reviews view links to the Task view, which has the player. No local URL goes in the PR body.
3. Upload screenshots (`packages/daemon/src/ship.ts`, `gate.ts`, `prove.ts`)
   - Add `screenshot: "on"` to the proof Playwright config.
   - `GateRow` gets `shots: string[]`.
   - New `screenshotsCommit(worktree, files)`: writes a tree-only commit with the images and returns its sha. No working tree change, no index change.
   - `ship` pushes that sha to `refs/heads/awb-shots-<pr>` and puts `![C1](https://github.com/<owner>/<repo>/blob/<sha>/<file>?raw=true)` in the body.
   - Owner and repo come from `gh repo view --json nameWithOwner`.
4. Before and after screenshots (`packages/daemon/src/prove.ts`, `ship.ts`)
   - For a task with browser claims, run the proof tests on the merge base first: switch the worktree, start the app, run Playwright, save `proof/base-report.json`, stop the app, switch back.
   - The base screenshots go in the same commit as the head screenshots.
   - The body shows one row for each UI claim: base image, head image.
5. Test Plan checklist (`ship.ts`)
   - Replace the claim/video table with a checklist. One line for each claim: its test file and its result.
   - One line for the base run.
   - One line for the repo checks.
   - One line with the suite counts.
   - A manual step keeps `[ ]`.
6. Repo checks (`run-md.ts`, `ship.ts`)
   - `parseChecks`: the `## checks` section has one command for each line of its sh block. `{files}` is the changed files.
   - `runChecks` runs each command in the worktree and returns its result.
   - A failed check refuses the ship. Each result goes in the checklist.
7. Ticket and reviewer notes (`ship.ts`)
   - `ticketOf`: the first `[A-Z]+-\d+` in the title, the context or the description. The PR title starts with it, and the body starts with the link.
   - `reviewNotes`: a new dependency, a new export, and the CODEOWNERS of the changed files.
9. Draft test (`packages/daemon/test/ship.test.ts`, `e2e/ui.e2e.ts`)
   - A source scan test fails if `ship.ts` or `task-routes.ts` names `gh pr ready` or `--ready`.
   - The e2e test checks that the `gh` stub saw no `pr ready`.

## Tests

### Unit

- `ship.test.ts`: `prBody` has no `.mp4` link, has the checklist, has the ticket line, and has the screenshots.
- `ship.test.ts`: `screenshotsCommit` makes a commit with the image, and the sha reads back with `git cat-file`.
- `ship.test.ts`: `runChecks` passes a `true` command and fails a `false` command.
- `run-md.test.ts`: `parseChecks` reads the section and rejects a section with no block.
- `ship.test.ts`: the source scan for draft state and for `gh release`.
- `gate.test.ts`: a passed result with a screenshot attachment fills `shots`.

### Manual

- `npm test` in the worktree.
- `npm run e2e` in the worktree.
