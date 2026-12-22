# Run file for awb itself

## setup
```sh
npm ci
```

## seed
The daemon has two stacks. The first is in repo /tmp/seed-repo with two tasks. "Seed done task" is done, and its gate passed. "Seed failed task" is failed: its gate has C1 PASS and C2 FAIL. The second is in repo /tmp/seed-repo-2 with one task, "Seed waiting task", that has status waiting. That stack has no failed task. The third is in repo /tmp/seed-repo-3 with two tasks: "Seed merged task" has status merged and "Seed closed task" has status closed. The fourth is in repo /tmp/seed-repo-4 with two tasks: "Seed engine task" is done with a passed gate, and "Seed carried failed task" is failed: its gate has C1 PASS, C2 PASS, and the carried claim T1/C1 FAIL with the reason "not passed" and the error "expected 10:00, got 11:00". One ended session on branch awb/seed-done has Bash and Edit tool events and a cost of 0.42 USD. The file schedule.json has one job, "standup", with no days, so it never starts by itself. The job has one run in state done, and the output of that run is "Seed standup output". The second job, "teammate-octocat", has the person octocat and the time of the standup job. It has one done run. Its output starts with "## What you need to know" and two points, "octocat works on the cache layer of the API [#1]" and "octocat changes the retry rules that your PR 7 uses [#2]", then "## Items" with three numbered items, each with a URL. One code review of https://github.com/acme/app/pull/1 is done, with one finding: `src/a.py:10` "Off-by-one in the page count". "Seed done task" has the draft PR https://github.com/acme/seed/pull/7 and one done code review of that PR, with one review note `src/app.ts:12` "The empty list is not handled" (a real problem) and the fix commit `abc1234`.
```sh
node --disable-warning=ExperimentalWarning e2e/seed.ts {seed}
```
key: e2e/seed.ts packages/daemon/src/store.ts packages/daemon/src/stacks.ts packages/daemon/src/schedule.ts

## start
```sh
AWB_HOME={seed} AWB_PORT={port} AWB_NOTIFY=0 AWB_SYNC_MS=3600000 exec node --disable-warning=ExperimentalWarning packages/daemon/src/main.ts
```
url: http://127.0.0.1:{port}
ready: /health

## test
```sh
node --test --disable-warning=ExperimentalWarning --test-reporter=junit --test-reporter-destination={report} {tests}
```

## checks
```sh
npx tsc --noEmit
```
