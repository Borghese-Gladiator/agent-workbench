---
name: sprint
description: Use when the user asks for this week's sprint tickets, next week's sprint tickets, a sprint plan, weekly goals, or "what should I work on this week". Reads the user's Linear tickets in the current and the next cycle, groups them into outcome goals with the rules of the "Weekly Goals and Outcomes (Monday)" Linear Loop, proposes next week's tickets, lists the user's GitHub PRs of the week with their review state, and publishes one artifact with collapsible sections. Only reads Linear and GitHub. Never changes a ticket or a PR.
argument-hint: "[team key, default ADV2]"
---

# Sprint

The result is one artifact URL. The artifact shows what last week promised and where those tickets are now, this week's goals with their tickets, a proposal for next week, and a pool of every other open ticket.

Only read Linear. Do not change a ticket, a cycle or a document. The proposal for next week is a proposal: the user moves the tickets.

## The Loop rules

The "Weekly Goals and Outcomes (Monday)" Loop writes the "Reporting - Weekly Goals" Linear document (`8eec9c099ecc`) each Monday. This skill uses the same rules, so that its goals match the goals that the Loop writes.

1. **Scope.** A goal holds only the tickets that are assigned to the person and are in the current cycle. In Review is in scope. A ticket in no cycle is not in scope.
2. **Grouping.** Group the tickets by outcome, not by ticket. Usually one project is one goal. Put two projects in one goal when they make one outcome. Put the tickets in this order: In Progress or In Review, then Ready, then Backlog.
3. **Goal sentence.** Use this format: "By Friday, the `<team or system>` will have `<new state>`, measured by `<evidence>`, so that `<larger outcome>`." The evidence is a thing that a person can check: a published PR, a test result, a doc, a decision.
4. **Ticket line.** Each ticket shows its id, its status and its points. Write "Unestimated" when the ticket has no estimate.
5. **Blocked tickets.** Read the `blockedBy` relations. When a blocker is open, the commitment for the blocked ticket is preparation and handoff only. Say this in a note.
6. **Review.** A ticket In Review is a handoff. The goal does not promise reviewer acceptance.
7. **Done prerequisites.** A Done prerequisite from an earlier cycle is not in scope. Name it in a note only.
8. **Assessment.** A goal is "Completed" only when every ticket in it is Done or Canceled. In Review does not count. Write "Goal N: Completed (x/y)" or "Goal N: Not completed (x/y)".

## 1. Find the user, the team and the cycles

1. Call `ToolSearch` with `select:mcp__linear-server__list_cycles,mcp__linear-server__list_issues,mcp__linear-server__get_issue,mcp__linear-server__get_document`.
2. The team is the argument. Else use `ADV2` (Advanced Reporting).
3. Call `mcp__linear-server__list_cycles` with `type: "current"` and then `type: "next"`. Record the number, the start and the end of each cycle. The work week is Monday to Friday of the cycle.

## 2. Read the tickets

Call `mcp__linear-server__list_issues` with `assignee: "me"` and the team. Request the fields `title`, `url`, `status`, `statusType`, `estimate`, `project`, `parentId`, `cycleId`, `priority`, `completedAt`. Make these calls:

| Call | Filter | Use |
|---|---|---|
| A | `cycle: <current number>` | This week's scope |
| B | `cycle: <next number>` | Tickets already in next week |
| C | `state: "started"` | Find started tickets with no cycle |
| D | `state: "unstarted"` and `state: "backlog"` | Candidates for next week |

If `hasNextPage` is true, get the next page with the cursor. Do not assume that one page is all.

For each ticket in call A that is not Done, call `mcp__linear-server__get_issue` with `includeRelations: true`. Record the `blockedBy` ids. Also get the relations for each candidate that you propose for next week.

## 3. Read the Loop document

Call `mcp__linear-server__get_document` with id `8eec9c099ecc`. The result is large. Save it to a file and read only the newest `# Week of` section, and in it only the section of the user.

- If the Loop already wrote goals for this week, use its goals, its grouping and its order. Do not write new goal sentences. Update only the status of each ticket.
- If the section has no goals, write the goals with the rules above.
- Read the section of the week before too. It is the second `# Week of` heading with an older date. The document can repeat a week heading, so use the first section of the user under the older date.

### Last week

The page starts with last week, as the Loop does on Monday. For each goal of last week, record:
- the goal sentence, shortened to its outcome
- each ticket and the status that the goal line gave (`promised`)
- the status that the `**Delivered:**` line gave (`atCutoff`), and the verdict, for example "Not completed (0/3)"

Then get the status now of each promised ticket. Most of them are in calls A to D. Call `mcp__linear-server__get_issue` for each one that is not.

A promised ticket that is not closed and is not in the current cycle fell out of the plan. Add it to the hygiene list. A goal that last week marked "Not completed" carries over. Say this in its note.

## 4. Propose next week

Next week has no Loop output yet. Make a proposal with these rules, in this order:

1. **Carry over.** Each ticket of this week that is not Done or Canceled goes to next week, in the same goal.
2. **Already in the next cycle.** Add the tickets from call B.
3. **Started outside a cycle.** Add the started tickets that are in no cycle (step 5). They are work in progress, so they come before new work.
4. **Unblocked.** Add a ticket that a ticket of this week blocks, when its blocker is In Review or Done.
5. **Same project.** Add Ready tickets, then Backlog tickets, from the projects of this week's goals. First take a ticket that has a relation to a ticket of this week, then the higher priority, then the lower ticket number.
6. **Capacity.** The capacity is the points of this week's scope. Count an unestimated ticket as 1 point. Rules 1 to 3 always apply. Stop rules 4 and 5 at the capacity. When rules 1 to 3 go over the capacity, say so in a note, and list the best rule 4 and 5 tickets in the note as "If there is room". Do not add a new project unless the user asks.

For each proposed ticket, write one short reason, for example "Carry over: In Review" or "Unblocked when ADV2-878 merges".

### The candidate pool

The proposal can be small or empty. The pool is never empty while the user has open tickets. Put each ticket from call D that the proposal does not hold into `pool`, also the tickets that capacity cut. Do not drop a ticket because it has no estimate, no priority or no cycle. Order the pool in each project: a relation to a ticket of this week first, then the higher priority, then the lower ticket number. Give each ticket one short reason. If you did not read the relations of a pool ticket, do not say that it is unblocked.

## 5. Find hygiene problems

List each of these as one line, with the ticket id:
- A started ticket in no cycle (call C minus call A). The Loop does not see it.
- A ticket in the cycle with no estimate.
- A sub-ticket in the cycle when its parent is also in the cycle. The work counts twice.
- A Ready ticket in the cycle that is blocked by an open ticket.

## 6. Read my PRs of the week

Run `node <base directory of this skill>/scripts/prs.mjs`. It uses the same `gh search prs --author @me` as the standup PR source, from Monday of this week. It prints the PRs under Open, Merged and Closed. Each line has the title, the URL, `review=<state>` and `draft` for a draft PR. Put each line in `myPrs` (step 7). Do not change a PR.

## 7. Build the data

Write `sprint-data.json` in the session scratchpad. Use this shape:

```json
{
  "meta": {
    "team": "Advanced Reporting", "person": "<display name>",
    "headline": "<the finding, one sentence, for example: 2 of 13 tickets are closed; 3 goals wait on review>",
    "lede": "<two sentences: what is at risk this week, and what next week holds>",
    "current": {"name": "Cycle 21", "dates": "Mon Nov 30 – Fri Dec 4"},
    "next": {"name": "Cycle 22", "dates": "Mon Dec 7 – Fri Dec 11"},
    "thisIntro": "<one sentence: where the goals come from>",
    "nextIntro": "<one sentence: these are proposals, the user moves the tickets>",
    "lastIntro": "<one sentence: what last week promised and how much of it closed>",
    "poolIntro": "<one sentence: the pool is every other open ticket, pull from it when there is room>",
    "generated": "<date and time ET>",
    "source": "Reporting - Weekly Goals (Linear document 8eec9c099ecc)"
  },
  "tickets": {"ADV2-878": {"t": "<title>", "u": "<url>", "s": "In Review", "st": "started", "e": 2, "p": "<project>", "parent": null, "blockedBy": []}},
  "thisWeek": [{"name": "<short goal name>", "project": "<project>", "goal": "By Friday, ...", "evidence": "...", "so": "...", "ids": ["ADV2-878"], "notes": [{"kind": "risk", "text": "..."}]}],
  "nextWeek": [{"name": "...", "project": "...", "goal": "...", "evidence": "...", "so": "...", "ids": ["..."], "why": {"ADV2-879": "Unblocked when ADV2-878 merges"}, "notes": []}],
  "lastWeek": {"name": "Cycle 20", "dates": "Mon Nov 23 – Fri Nov 27", "cutoff": "Nov 30 at 12pm ET", "goals": [{"name": "...", "goal": "...", "promised": {"ADV2-944": "In Review"}, "atCutoff": {"ADV2-944": "Backlog"}, "verdict": "Not completed (0/3)"}]},
  "cycleIds": ["<every ticket id from call A>"],
  "pool": [{"id": "ADV2-822", "why": "Related to ADV2-820, which is In Progress"}],
  "offCycle": ["ADV2-1003"],
  "offCycleWhy": {"ADV2-1003": "<one reason>"},
  "hygiene": ["ADV2-866 has no estimate"],
  "myPrs": {"open": [{"t": "<title>", "u": "<url>", "r": "Review required", "draft": false}], "merged": [], "closed": []},
  "method": ["<one line for each Loop rule that you applied, and each call that you made>"]
}
```

- `st` is the Linear `statusType`: `completed`, `started`, `unstarted`, `backlog`, `canceled`. The page shows In Review from the status name.
- `e` is the estimate value, or `null`.
- Put every ticket that a goal, `lastWeek`, `pool`, `offCycle` or `blockedBy` names in `tickets`.
- If the document has no section for last week, leave out `lastWeek`. The page then hides that section.
- `notes[].kind` is `risk` (red) or `info` (blue).
- `myPrs[].r` is the `review=` value of the `prs.mjs` line. `draft` is true when the line ends with `draft`.
- Every number in `headline` and `lede` comes from the data. The page counts the figures itself.

## 8. Render and publish

1. Fill the template. It replaces `__SPRINT_DATA__` with the JSON, and escapes `</` so that a title cannot close the script tag:
   ```sh
   python3 -I -c 'import json,sys;t=open(sys.argv[1]).read();d=json.dumps(json.load(open(sys.argv[2]))).replace("</","<\\/");open(sys.argv[3],"w").write(t.replace("__SPRINT_DATA__",d))' <skill dir>/template.html <scratchpad>/sprint-data.json <scratchpad>/index.html
   ```
2. If this is the first publish of the session, call `mcp__claude-artifacts__guide` with topic `pages`.
3. Publish `index.html` with `mcp__claude-artifacts__publish_files`. Title: `Sprint plan <cycle name>`. Icon: `calendar`.
4. To update the page later in the same week, publish again with the `slug` and the `base_version` of the last publish.

## 9. Report

Give the user the artifact URL and four lines: the closed count of last week's promises, the goal count and the closed count this week, the ticket count proposed for next week, and the hygiene count. Do not repeat the tables in the chat.

## Rules

- Do not change a ticket, a cycle, an estimate, a Linear document or a PR. Do not post to Slack.
- Every PR in the artifact comes from the `prs.mjs` output of this run.
- Every ticket in the artifact comes from a Linear call in this run. Do not use a ticket from memory.
- For a `linear.app/klaviyo/...` link, use the Linear MCP. Do not use curl or fetch.
