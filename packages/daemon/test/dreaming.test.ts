import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dream, withDreaming } from "../src/dreaming.ts";
import { createScheduler, migrateJobs, type Exec } from "../src/schedule.ts";

function week() {
  const claude = mkdtempSync(join(tmpdir(), "awb-claude-"));
  const home = mkdtempSync(join(tmpdir(), "awb-home-"));
  mkdirSync(join(claude, "projects", "p", "memory"), { recursive: true });
  const mem = join(claude, "projects", "p", "memory", "MEMORY.md");
  writeFileSync(mem, "# Memory\n");
  writeFileSync(join(claude, "projects", "p", "s1.jsonl"), JSON.stringify({ type: "user", message: { content: "do not rebase, use git merge" } }) + "\n");
  return { claude, home, mem };
}

test("dream applies a memory change, keeps before and after, and skips a path outside the memory folders", async () => {
  const { claude, home, mem } = week();
  let seen = "";
  const exec: Exec = async (_c, _a, _cwd, input) => {
    seen = input ?? "";
    return { code: 0, out: "", stdout: JSON.stringify({ changes: [{ path: mem, after: "# Memory\n- Merge, do not rebase.\n", why: "w" }, { path: "/etc/x.md", after: "x" }], proposals: [{ skill: "s", text: "t" }] }), timedOut: false };
  };
  const r = await dream({ home, cwd: home, exec, agent: "awb", now: new Date(), claude });
  assert.match(seen, /do not rebase, use git merge/);
  assert.equal(readFileSync(mem, "utf8"), "# Memory\n- Merge, do not rebase.\n");
  assert.deepEqual(r.changes, [{ path: mem, before: "# Memory\n", after: "# Memory\n- Merge, do not rebase.\n", why: "w" }]);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.proposals[0].skill, "s");
});

test("the dreaming job follows the standup time on one day, and a run shows in the dreaming list", async () => {
  assert.deepEqual(withDreaming([{ name: "standup", at: "09:30", prompt: "x", cwd: "/r" }])[1], { name: "dreaming", at: "09:30", days: [5], cwd: "/r", prompt: "built-in: read the sessions of the week and change the memory files", allowedTools: [], timeoutMin: 30 });
  const { claude, home } = week();
  writeFileSync(join(home, "schedule.json"), JSON.stringify([{ name: "standup", at: "09:30", prompt: "x", cwd: home }]));
  const db = new DatabaseSync(":memory:");
  migrateJobs(db);
  const exec: Exec = async () => ({ code: 0, out: "", stdout: '{"changes":[]}', timedOut: false });
  const s = createScheduler(home, db, () => {}, exec, claude);
  s.runNow("dreaming");
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(s.dreaming()[0].state, "done");
  assert.deepEqual((s.dreaming()[0].result as any).changes, []);
});
