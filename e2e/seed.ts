import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../packages/daemon/src/store.ts";
import { createStacks, migrateStacks } from "../packages/daemon/src/stacks.ts";
import { migrateJobs } from "../packages/daemon/src/schedule.ts";
import { migrateReviews } from "../packages/daemon/src/review.ts";

const home = process.argv[2];
if (!home) throw new Error("usage: node e2e/seed.ts <folder>");
mkdirSync(home, { recursive: true });
const store = openStore(join(home, "awb.db"));
migrateStacks(store.db);
const stacks = createStacks(store.db, (id) => join(home, "tasks", id));

const repo = join(tmpdir(), "seed-repo");
const session = store.register({ id: "seed-session", repo, worktree: repo, branch: "awb/seed-done", pid: null });
for (const [hook, tool, input] of [
  ["PreToolUse", "Bash", { command: "npm test" }],
  ["PostToolUse", "Bash", { command: "npm test" }],
  ["PreToolUse", "Edit", { file_path: "src/app.ts" }],
  ["PostToolUse", "Edit", { file_path: "src/app.ts" }],
] as const) {
  store.addEvent(session.id, { hook_event_name: hook, tool_name: tool, tool_input: input, cwd: repo });
}
store.addEvent(session.id, { hook_event_name: "Stop", cwd: repo });
store.setUsage(session.id, { input: 1200, output: 300, cache_read: 5000, cache_creation: 800, cost_usd: 0.42 });
store.end(session.id, 0);

const { stack } = stacks.set({
  repo,
  branch: "awb/seed-done",
  base: "main",
  tasks: [
    { title: "Seed done task", context: "c", description: "d", claims: [{ id: "C1", text: "The page shows Hello" }] },
    { title: "Seed failed task", context: "c", description: "d", claims: [{ id: "C1", text: "The page shows Bye" }, { id: "C2", text: "Reset clears the list" }] },
  ],
});
const [done, failed] = stack.tasks;

const ok = stacks.startAttempt(done.id, session.id);
const proof = join(home, "tasks", done.id, "proof");
mkdirSync(proof, { recursive: true });
writeFileSync(join(proof, "v1.webm"), "webm");
writeFileSync(join(proof, "t1.zip"), "zip");
const doneScript = `import { test, expect } from "@playwright/test";\ntest("C1: the page shows Hello", async ({ page }) => {\n  await page.goto("/");\n  await expect(page.getByText("Hello")).toBeVisible();\n});\n`;
const doneFolder = join(tmpdir(), "awb-seed-done-task");
rmSync(doneFolder, { recursive: true, force: true });
mkdirSync(join(doneFolder, "proof-tests"), { recursive: true });
mkdirSync(join(doneFolder, "proof", "claims"), { recursive: true });
store.db.prepare("UPDATE tasks SET folder = ? WHERE id = ?").run(doneFolder, done.id);
writeFileSync(join(doneFolder, "proof-tests", "c1.spec.ts"), doneScript);
writeFileSync(
  join(doneFolder, "proof", "claims", "C1.json"),
  JSON.stringify({ script: doneScript, cmd: "npx playwright test --config playwright.config.ts", out: "Running 1 test using 1 worker\n  ✓  1 c1.spec.ts:2:1 › C1: the page shows Hello (310ms)\n  1 passed (1.2s)\n" }),
);
stacks.saveGate(ok, {
  pass: true,
  head: "a".repeat(40),
  reasons: [],
  rows: [{ id: "C1", tests: 1, status: "PASS", reasons: [], videos: [join(proof, "v1.webm")], traces: [join(proof, "t1.zip")] }],
});
stacks.endAttempt(ok);
stacks.setStatus(done.id, "done");

const bad = stacks.startAttempt(failed.id, null);
stacks.saveGate(bad, {
  pass: false,
  head: "b".repeat(40),
  reasons: [],
  rows: [
    { id: "C1", tests: 1, status: "PASS", reasons: [], videos: [], traces: [] },
    { id: "C2", tests: 1, status: "FAIL", reasons: ["not passed"], videos: [], traces: [] },
  ],
});
stacks.endAttempt(bad);
stacks.fail(failed.id, "C2: not passed");

stacks.set({
  repo: "/tmp/seed-repo-2",
  branch: "awb/seed-waiting",
  base: "main",
  tasks: [{ title: "Seed waiting task", context: "c", description: "d", claims: [{ id: "C1", text: "The page shows Hi" }] }],
});

const { stack: shipped } = stacks.set({
  repo: "/tmp/seed-repo-3",
  branch: "awb/seed-shipped",
  base: "main",
  tasks: [
    { title: "Seed merged task", context: "c", description: "d", claims: [{ id: "C1", text: "The page shows Yes" }] },
    { title: "Seed closed task", context: "c", description: "d", claims: [{ id: "C1", text: "The page shows No" }] },
  ],
});
if (!shipped.tasks[0].pr_url) stacks.setPr(shipped.tasks[0].id, 42, "https://github.com/example/seed-repo-3/pull/42");
stacks.setStatus(shipped.tasks[0].id, "merged");
stacks.setStatus(shipped.tasks[1].id, "closed");

const { stack: carried } = stacks.set({
  repo: "/tmp/seed-repo-4",
  branch: "awb/seed-carried",
  base: "main",
  tasks: [
    { title: "Seed engine task", context: "c", description: "d", claims: [{ id: "C1", text: "The engine keeps event A at 10:00", proof: "test" }] },
    { title: "Seed carried failed task", context: "c", description: "d", claims: [{ id: "C1", text: "The page shows Plan" }, { id: "C2", text: "Replan keeps the order", proof: "test" }] },
  ],
});
const [engine, top] = carried.tasks;
const eg = stacks.startAttempt(engine.id, null);
stacks.saveGate(eg, { pass: true, head: "c".repeat(40), reasons: [], rows: [{ id: "C1", tests: 1, status: "PASS", reasons: [], videos: [], traces: [] }] });
stacks.endAttempt(eg);
stacks.setStatus(engine.id, "done");
const tg = stacks.startAttempt(top.id, null);
stacks.saveGate(tg, {
  pass: false,
  head: "d".repeat(40),
  reasons: [],
  rows: [
    { id: "C1", tests: 1, status: "PASS", reasons: [], videos: [], traces: [] },
    { id: "C2", tests: 1, status: "PASS", reasons: [], videos: [], traces: [] },
    { id: "T1/C1", tests: 1, status: "FAIL", reasons: ["not passed"], videos: [], traces: [], error: "expected 10:00, got 11:00" },
  ],
});
stacks.endAttempt(tg);
stacks.fail(top.id, "T1/C1: not passed");

migrateJobs(store.db);
writeFileSync(join(home, "schedule.json"), JSON.stringify([{ name: "standup", at: "09:00", days: [], prompt: "/awb:standup", cwd: repo }]));
const out = join(tmpdir(), "awb-seed-standup.md");
writeFileSync(out, "Seed standup output\n");
store.db
  .prepare("INSERT INTO job_runs (id, job, day, state, started_at, ended_at, end, output) VALUES (?, 'standup', '2026-01-05', 'done', ?, ?, 'done', ?)")
  .run("seed-standup-run", "2026-01-05T09:00:00.000Z", "2026-01-05T09:02:00.000Z", out);

migrateReviews(store.db);
store.db
  .prepare("INSERT INTO reviews (id, url, state, started_at, ended_at, findings) VALUES (?, ?, 'done', ?, ?, ?)")
  .run("seed-review", "https://github.com/acme/app/pull/1", "2026-01-01T10:00:00.000Z", "2026-01-01T10:05:00.000Z", JSON.stringify([{ file: "src/a.py", line: 10, summary: "Off-by-one in the page count" }]));

const donePr = "https://github.com/acme/seed/pull/7";
stacks.setPr(done.id, 7, donePr);
store.db
  .prepare("INSERT INTO reviews (id, url, task_id, state, started_at, ended_at, findings, fix_commit) VALUES (?, ?, ?, 'done', ?, ?, ?, ?)")
  .run(
    "seed-ship-review",
    donePr,
    done.id,
    "2026-01-01T11:00:00.000Z",
    "2026-01-01T11:10:00.000Z",
    JSON.stringify([{ file: "src/app.ts", line: 12, summary: "The empty list is not handled", alternative: "Return early when the list is empty", real: true }]),
    "abc1234",
  );
store.close();
