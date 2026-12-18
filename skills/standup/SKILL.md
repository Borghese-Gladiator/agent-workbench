---
name: standup
description: Use when the user asks for a standup update, or when a scheduled job runs it. Reads GitHub commits and PRs, awb tasks and Linear tickets. Prints the standup text. Never posts.
argument-hint: "[date]"
---

# Standup

The result is the standup text and nothing else. Only read. Do not post or change anything.

## Sources

Yesterday is the last working day before today (on Monday, Friday). Get today with `date +%F`.

1. Run the gather script `skills/standup/scripts/gather.sh` first, from the current repo: `sh <base directory of this skill>/scripts/gather.sh`. It prints every commit of the day (in the current repo and in the repos of the awb tasks), every PR of the user that changed today, and every awb task of the last day.
2. Tickets: call `ToolSearch` with `select:mcp__linear-server__list_issues`. Then call `mcp__linear-server__list_issues` with `assignee: "me"`, `updatedAt: "-P30D"`, `limit: 50`, `fields: ["title","url","status","statusType","updatedAt","startedAt"]`. Each ticket with `updatedAt` today or yesterday is a ticket of the day.
3. For the yesterday section, also run `gh search prs --author @me --updated ">=<yesterday>" --json title,url,state,isDraft,repository`.

List every item that the script prints, and every ticket of the day. Do not drop an item. Do not ask the user to pick items. Put commits of the same PR or task on one line with that PR or task.

## Wording

- PR `state` merged: "Merged ...". Open and not a draft: "in review". Open draft: "in progress (draft PR)". Check `state` first.
- Write a ticket as done only when its `statusType` is `completed`. Otherwise use the Linear status name.
- Blockers: a PR with changes requested or a failed check, a failed task, or a ticket with status Blocked. Each needs a link or an id.

## Stale tickets

Linear has no date for the last status change. Use `updatedAt` as the date. Count the days from `updatedAt` to today.

A ticket is stale when its `statusType` is `started` or `unstarted`, and `updatedAt` is 7 or more days ago. Skip `backlog`, `completed` and `canceled` tickets. Sort the oldest first.

## Output

Fill in this template. Keep the blank line before each emoji line.

```
:yesterday:
- <done item with PR link or ticket id>
- <done item with PR link or ticket id>

:today:
- <next item with PR link or ticket id>
- <next item with PR link or ticket id>

:construction:
- <blocker with link or id>

:hourglass:
- <ticket id> <title>: <status name> for <N> days
```

One line for each item. If there is no blocker, write `- nothing blocking`. If there is no stale ticket, write `- nothing stale`. Add no other text.

## Schedule

To run the standup each working day at 09:00, add this job to `$AWB_HOME/schedule.json`. Set `cwd` to a git repo. The output of each run shows on the Schedule page of the web UI.

```json
[
  {
    "name": "standup",
    "at": "09:00",
    "days": [1, 2, 3, 4, 5],
    "prompt": "Use the awb:standup skill. Print only the standup text.",
    "cwd": "/Users/me/GitHub/agent-workbench",
    "allowedTools": ["Read", "Glob", "Grep", "Bash", "ToolSearch", "mcp__linear-server__list_issues"]
  }
]
```
