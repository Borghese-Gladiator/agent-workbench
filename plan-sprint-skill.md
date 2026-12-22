# Skills audit and the sprint skill

## Brief
The user needs one page for the week. The page shows what last week promised and where it is now, this week's goals, a proposal for next week, and every other open ticket. The new `sprint` skill reads Linear and the "Reporting - Weekly Goals" document that the "Weekly Goals and Outcomes (Monday)" Linear Loop writes. It then publishes an artifact with collapsible sections. The audit removes duplicate steps from the existing skills.

## Audit of the existing skills
| # | Finding | Result |
|---|---|---|
| 1 | `worktrees` and `~/.claude/skills/klaviyo-worktrees` give the same steps for Klaviyo repos, and they disagree on the setup commands | `klaviyo-worktrees` points to `worktrees` (outside the repo). `worktrees` gets the `<repo>/<branch>` name form. |
| 2 | The Linear ticket defaults and template are in `fix` step 10 and in the playbook stack step | One "Linear tickets" section in the playbook. |
| 3 | "Set the ticket to In Progress after the PR" is in `feat` 9.3 and `fix` 11 | One "After `awb ship`" section in the playbook. |
| 4 | The draft-only rules are in the skills and in the global CLAUDE.md | No change. The plugin needs its own copy. `hook-send.ts` enforces it. |
| 5 | `fix` step 11 told the agent to run `gh pr create --draft` before step 12 ran `awb ship` | Removed. `fix` points to the playbook. |
| 6 | The Sentry field list is in `fix` step 1 and `triage/sources/sentry.md` | Skipped. Little value. |
| 7 | `standup` and `sprint` read the same tickets | Intended. `standup` is the day, `sprint` is the week. |

## Changes
- `skills/sprint/SKILL.md`: the Loop rules, the Linear calls, last week from the Loop document, the next-week proposal, the candidate pool, the data shape, render and publish.
- `skills/sprint/template.html`: the page. It reads one JSON block.
- `.claude-plugin/plugin.json`: add `sprint` to the description.
- `packages/cli/playbook.md`: the "Linear tickets" and "After `awb ship`" sections.
- `skills/feat/SKILL.md`, `skills/fix/SKILL.md`: point to the playbook sections.
- `skills/worktrees/SKILL.md`: the `<repo>/<branch>` name form.

## Tests
### Unit
- `node --test packages/cli/test/launch.test.ts`: the playbook rules test.
### Manual
1. Run the skill. Publish the artifact.
2. Check that the figures show the closed count of last week's promises and this week's counts.
3. Open each last-week goal. Check the Promised, At cutoff, Now and Change columns.
4. Open each goal of this week and next week. Check the status and the points of each row.
5. Check that the candidate pool lists every Ready and Backlog ticket that the proposal does not hold.
6. Check the page in light and dark, and at 1280, 720 and 400px. No row scrolls sideways.
