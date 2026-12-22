---
name: teammate
description: Use when the user asks what a teammate works on, or what the work of a teammate changes for the user's own work, or when a scheduled teammate job runs it. Reads the GitHub commits and PRs, the Linear tickets and the Slack threads of one person for today. Prints the result. Never posts.
argument-hint: "<GitHub login>"
---

# Teammate

The input is the GitHub login of one teammate. The result is the text in the output template and nothing else. Only read. Do not post or change anything. Do not use an item from memory. Each item comes from a source below.

## Sources

Get today with `date +%F`.

1. GitHub: run the standup gather script with the login, from the current repo: `sh <base directory of this skill>/../standup/scripts/gather.sh <login>`. It prints each commit and each PR of the person today, each with its URL.
2. Linear: call `ToolSearch` with `select:mcp__linear-server__list_issues`. Find the Linear user of the person: the display name or the email that the GitHub profile gives (`gh api users/<login> --jq '.name,.email'`). Then call `mcp__linear-server__list_issues` with that `assignee`, `updatedAt: "-P1D"`, `limit: 50`.
3. Slack: call `ToolSearch` with `select:mcp__slack__slack_search_public_and_private,mcp__slack__slack_read_thread`. Search the messages of the person from today (`from:<name> on:<today>`). Read each thread that has more than one reply.
4. The user's own work: run the gather script with no argument. It prints the commits, the PRs and the awb tasks of the user today. Call `mcp__linear-server__list_issues` with `assignee: "me"`, `updatedAt: "-P7D"`.

If a source is not available, write that in the items list as one line, for example `- Slack: not available`. Do not stop.

## What touches the user's work

An item of the teammate touches the user's work when it changes the same repo and the same files or folders as an open PR of the user, or it names a ticket, a PR or a Slack thread of the user, or it is in the same Linear project as a started ticket of the user.

## Output

Fill in this template. Number the items. Each point of "What you need to know" ends with the number of the item that it comes from, in the form `[#<n>]`. A point can name more than one item: `[#1] [#3]`.

```
## What you need to know
- <what the teammate works on> [#1]
- <what touches the user's work, and why> [#2]

## Items
1. <commit, PR, ticket or thread title> <URL>
2. <commit, PR, ticket or thread title> <URL>
```

Put all items in the list, also the items that no point names. If no item touches the user's work, write `- Nothing touches your work today.` as the last point.

## Schedule

To run the result each working day at the time of the standup job, add a job with `person` to `$AWB_HOME/schedule.json`. A job with `person` and no `at` takes the `at` of the `standup` job. It also gets a default `prompt` and `allowedTools` for this skill. The **Teammates** page of the web UI shows the newest result of each such job.

```json
[
  { "name": "standup", "at": "09:00", "prompt": "/awb:standup", "cwd": "/Users/me/GitHub/agent-workbench" },
  { "name": "teammate-octocat", "person": "octocat", "cwd": "/Users/me/GitHub/agent-workbench" }
]
```
