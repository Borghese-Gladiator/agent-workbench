# Agent Workbench

`awb` starts `claude` in your repo with a short playbook. The agent writes claims for a feature, writes the code, and runs `awb prove`. An independent session then writes Playwright tests from the claims, and a gate in code runs them. `awb ship` opens a draft PR with a video for each claim. If a claim does not pass, no PR opens.

- `packages/cli`: the `awb` command and the playbook. Start with [its README](packages/cli/README.md).
- `packages/daemon`: one local process with SQLite, the gate, the stack runner and the web UI.
- `skills/` and `.claude-plugin/`: one plugin, and one folder for each skill.
- `docs/architecture.md`: the diagrams.
- `e2e/acceptance.sh`: the end-to-end test with the real `claude` and GitHub.
- `e2e/*.e2e.ts`: the end-to-end tests, in TypeScript so they run on macOS, Linux and Windows. Run them with `npm run e2e`.
- `archive/`: v1 to v5, and the v6 build notes.

## Skills

| Skill | What it does |
|---|---|
| `awb:feat` | Implements a feature from a request, a Linear ticket or a GitHub issue. Writes the claims and the code, proves each claim, and opens a draft PR. |
| `awb:fix` | Reproduces one Sentry issue with a failing test, fixes the cause, and records the before and after output. |
| `awb:respond` | Drafts one reply for a Slack thread, a GitHub comment or a Linear ticket, and posts it after the user approves. |
| `awb:review` | Reviews a GitHub PR and posts one short comment, after the user approves the draft. |
| `awb:standup` | Prints the standup text from commits, PRs, awb tasks and Linear tickets. It only reads. |
| `awb:teammate` | Prints what a teammate works on today and what touches your work, from the same sources and Slack. It only reads. |
| `awb:sprint` | Publishes one page for the week: last week's promised tickets and their status now, this week's Loop goals, a proposal for next week, and every other open ticket. It only reads Linear. |
| `awb:triage` | Gives each item one verdict (`fix`, `answer`, `request`, `route`, `skip`) with evidence. It does not change code. |
| `awb:worktrees` | Makes and removes worktrees in `~/LOCAL_worktrees/<repo>/<branch>`. |

## Prerequisites

- Node 24 or later.
- `git` and `claude` on the PATH.
- Playwright Chromium. Run `npx playwright install chromium`.
- On Windows: Git for Windows, which provides `sh` for the hooks and the run files. Turn on Developer Mode, so that tests can make symlinks.

Run `awb doctor` to check these.
