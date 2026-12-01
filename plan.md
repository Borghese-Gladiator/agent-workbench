# Plan: the UI section of docs/TODO.md

## Brief

Do the five UI items in `docs/TODO.md`. Start with "Simplify the UI code". All changes stay in `packages/daemon/ui` and `e2e/ui.spec.ts`.

## Changes

### 1. Simplify the UI code

One line for each part:

- **Command palette: cut.** The sidebar lists every page. The Tasks page has a search field. Remove `palette.ts`, `paletteRows`, `PaletteRow`, the CSS block and the test.
- **Stacks status filter: keep.** Item 2 needs it for the proof of the Closed filter.
- **Tasks filters: keep.** The search and the status segments are the only way to find a task.
- **PRs: keep the groups as they are.** The page has no filter control. The groups are the page.
- **Schedule page: cut.** `awb schedule status|runs|run|output` does the same work. Remove the page, the NAV entry, the route branch and its e2e test.
- **`select.ts`: cut `stepStates` and `paletteRows`.** Item 2 shows the real task status, so `stepStates` has no caller. Keep the other selectors.
- **`components.ts`: cut the unused `State` alias.**

### 2. The Stacks State column shows the real status

`StackPanel` uses `t.status` in the State cell, not `stepStates`. Remove `STEP`.

### 3. One column layout for every stack table

Add a `colgroup` with fixed widths and `table-layout: fixed`. Each stack table then has the same columns.

### 4. Failed-claim actions on the task page

- A failed claim row has a "Rewrite this test" button. The button posts `/api/prove` with `rewrite: [id]`.
- The row shows the last reason and a video link.
- Move the retry button from the page header to the callout. The label is "Retry task".
- The callout links to the first failed claim row.
- One function, `streamRewrite`, serves the claim row and the Verification form.

### 5. Failed claims across tasks

Skip. The task page change is enough.

## Tests

### Unit

- `packages/daemon/test/ui-select.test.ts`: remove the `stepStates` and `paletteRows` tests.
- Run: `node --test packages/daemon/test/ui-select.test.ts`

### Manual (browser actions)

The e2e test `e2e/ui.e2e.ts` does these steps in Playwright. Run it with `AWB_E2E_WORK=<dir> node --test e2e/ui.e2e.ts`.

New checks:
1. Open `/#/task/<failed>`: the failed claim row has "Rewrite this test". A passed claim row has none.
2. Click the button with `/api/prove` mocked: the request body has `rewrite: ["C2"]` only.
3. The callout link has `href="#claim-C2"`.
4. Open `/#/stacks` with mocked stacks: the Closed filter shows a row with the state "Closed".
5. Open `/#/stacks` with two mocked stacks: the Task and USD headers have the same x position in both tables.
6. The Schedule page is gone from the sidebar.

Changed checks: the retry button is named "Retry task". A waiting task in Stacks reads "waiting", not "blocked".
