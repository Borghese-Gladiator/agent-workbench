import { test } from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../src/store.ts";
import { createStacks, endState, migrateStacks, validateTasks, StackError } from "../src/stacks.ts";
import type { Claim } from "../src/gate.ts";

const setup = () => {
  const store = openStore(":memory:");
  migrateStacks(store.db);
  return createStacks(store.db, (id) => `/home/tasks/${id}`);
};
const task = (title = "Scoreboard", claims: Claim[] = [{ id: "C1", text: "shows 0" }]) => ({ title, context: "c", description: "d", claims });
const where = { repo: "/r", branch: "awb/x", base: "main" };

test("create a stack of one, bound to the branch", () => {
  const s = setup();
  const { stack, changes } = s.set({ ...where, tasks: [task()] });
  assert.equal(stack.version, 1);
  assert.equal(stack.tasks.length, 1);
  const [t] = stack.tasks;
  assert.equal(t.status, "waiting");
  assert.equal(t.branch, "awb/x");
  assert.equal(t.folder, `/home/tasks/${t.id}`);
  assert.deepEqual(changes.added, [t.id]);
  assert.equal(s.taskForBranch("/r", "awb/x")?.id, t.id);
  assert.equal(s.taskForBranch("/other", "awb/x"), undefined);
});

test("replace a waiting task: the change is listed and the version goes up", () => {
  const s = setup();
  const { stack } = s.set({ ...where, tasks: [task()] });
  const id = stack.tasks[0].id;
  const r = s.set({ ...where, stackId: stack.id, version: 1, tasks: [{ id, ...task("Scoreboard v2") }] });
  assert.deepEqual(r.changes.changed, [id]);
  assert.equal(r.stack.version, 2);
  assert.equal(r.stack.tasks[0].title, "Scoreboard v2");

  const same = s.set({ ...where, stackId: stack.id, version: 2, tasks: [{ id, ...task("Scoreboard v2") }] });
  assert.equal(same.stack.version, 2, "no change, no new version");
});

test("a done task can get short claim lines, but no other claim change", () => {
  const s = setup();
  const { stack } = s.set({ ...where, tasks: [task()] });
  const id = stack.tasks[0].id;
  s.setStatus(id, "done");
  const r = s.set({ ...where, stackId: stack.id, version: 1, tasks: [{ id, ...task("Scoreboard", [{ id: "C1", text: "shows 0", short: "Zero" }]) }] });
  assert.deepEqual(r.stack.tasks[0].claims, [{ id: "C1", text: "shows 0", short: "Zero" }]);
  assert.throws(
    () => s.set({ ...where, stackId: stack.id, version: 2, tasks: [{ id, ...task("Scoreboard", [{ id: "C1", text: "shows 1", short: "Zero" }]) }] }),
    /only waiting tasks can change/,
  );
});

for (const [name, run, msg] of [
  [
    "a change to a started task",
    (s: ReturnType<typeof setup>, stackId: string, id: string) => {
      s.setStatus(id, "doing");
      s.set({ ...where, stackId, version: 1, tasks: [{ id, ...task("new title") }] });
    },
    /only waiting tasks can change/,
  ],
  [
    "the removal of a started task",
    (s: ReturnType<typeof setup>, stackId: string, id: string) => {
      s.setStatus(id, "doing");
      s.set({ ...where, stackId, version: 1, tasks: [task("other")] });
    },
    /only waiting tasks can be removed/,
  ],
  ["a stale version", (s: ReturnType<typeof setup>, stackId: string, id: string) => s.set({ ...where, stackId, version: 7, tasks: [{ id, ...task() }] }), /stale stack version/],
  ["a second task on a branch that has one", (s: ReturnType<typeof setup>) => s.set({ ...where, tasks: [task()] }), /already has task/],
] as const) {
  test(`refuses ${name}, and changes nothing`, () => {
    const s = setup();
    const { stack } = s.set({ ...where, tasks: [task()] });
    const id = stack.tasks[0].id;
    assert.throws(() => run(s, stack.id, id), (e: unknown) => e instanceof StackError && msg.test(e.message));
    const after = s.get(stack.id)!;
    assert.equal(after.version, 1);
    assert.equal(after.tasks.length, 1);
    assert.equal(after.tasks[0].title, "Scoreboard");
  });
}

for (const [name, tasks] of [
  ["no tasks", []],
  ["no title", [{ title: " ", context: "c", description: "d", claims: [{ id: "C1", text: "x" }] }]],
  ["no claims", [{ title: "t", context: "c", description: "d", claims: [] }]],
  ["no context", [{ title: "t", description: "d", claims: [{ id: "C1", text: "x" }] }]],
  ["a blank context", [{ title: "t", context: "  ", description: "d", claims: [{ id: "C1", text: "x" }] }]],
  ["no description", [{ title: "t", context: "c", claims: [{ id: "C1", text: "x" }] }]],
  ["a bad claim id", [{ title: "t", context: "c", description: "d", claims: [{ id: "one", text: "x" }] }]],
  ["a duplicate claim id", [{ title: "t", context: "c", description: "d", claims: [{ id: "C1", text: "x" }, { id: "C1", text: "y" }] }]],
  ["an unknown proof", [{ title: "t", context: "c", description: "d", claims: [{ id: "C1", text: "x", proof: "unit" }] }]],
] as const) {
  test(`validation refuses ${name}`, () => {
    assert.throws(() => validateTasks(tasks), StackError);
  });
}

test("a change in the context or the description is an edit and is kept", () => {
  const s = setup();
  const { stack } = s.set({ ...where, tasks: [task()] });
  const id = stack.tasks[0].id;
  const r = s.set({ ...where, stackId: stack.id, version: 1, tasks: [{ id, ...task(), context: "new why", description: "new what" }] });
  assert.deepEqual(r.changes.changed, [id]);
  assert.equal(r.stack.tasks[0].context, "new why");
  assert.equal(r.stack.tasks[0].description, "new what");
});

test("validation trims the context and the description", () => {
  const [t] = validateTasks([{ title: "t", context: " why ", description: " what ", claims: [{ id: "C1", text: "x" }] }]);
  assert.equal(t.context, "why");
  assert.equal(t.description, "what");
});

test("gaps and notes are validated, stored, and default to empty", () => {
  const base = { title: "t", context: "c", description: "d", claims: [{ id: "C1", text: "x" }] };
  assert.throws(() => validateTasks([{ ...base, gaps: ["ok", " "] }]), StackError);
  assert.throws(() => validateTasks([{ ...base, notes: 3 }]), StackError);
  const s = setup();
  const { stack } = s.set({ ...where, tasks: validateTasks([{ ...base, gaps: [" no CSV "], notes: "| Path |" }, base]) });
  assert.deepEqual([stack.tasks[0].gaps, stack.tasks[0].notes], [["no CSV"], "| Path |"]);
  assert.deepEqual([stack.tasks[1].gaps, stack.tasks[1].notes], [[], ""]);
});

test("attempts and gate results are kept for each try", () => {
  const s = setup();
  const { stack } = s.set({ ...where, tasks: [task()] });
  const id = stack.tasks[0].id;
  const a = s.startAttempt(id, null);
  s.saveGate(a, { pass: false, rows: [], head: "abc", reasons: ["x"] });
  s.endAttempt(a);
  const [h] = s.history(id);
  assert.equal(h.gates[0].pass, false);
  assert.equal(h.gates[0].commit_sha, "abc");
  assert.ok(h.ended_at);
});

test("ship saves the PR and sets done; a closed task still shows, and the branch can take a new task", () => {
  const s = setup();
  const { stack } = s.set({ ...where, tasks: [task()] });
  const id = stack.tasks[0].id;
  s.setPr(id, 51, "https://gh/pr/51");
  assert.deepEqual(s.shipped().map((t) => [t.id, t.pr_number, t.repo]), [[id, 51, "/r"]]);
  assert.equal(s.task(id)?.status, "done");
  s.setStatus(id, "closed");
  assert.equal(s.shipped().length, 0);
  assert.equal(s.taskForBranch("/r", "awb/x")?.status, "closed");
  const next = s.set({ ...where, tasks: [task("Again")] });
  assert.equal(s.taskForBranch("/r", "awb/x")?.id, next.stack.tasks[0].id);
});

test("validation keeps proof test and drops proof browser, the default", () => {
  const [t] = validateTasks([{ title: "t", context: "c", description: "d", claims: [{ id: "C1", text: "x", proof: "test" }, { id: "C2", text: "y", proof: "browser" }] }]);
  assert.deepEqual(t.claims, [{ id: "C1", text: "x", proof: "test" }, { id: "C2", text: "y" }]);
});

test("endState gives one end state from the status, the PR and the last gate", () => {
  const cases: [Parameters<typeof endState>[0], boolean | null, string][] = [
    [{ status: "merged", pr_url: "u" }, true, "PR merged"],
    [{ status: "closed", pr_url: "u" }, true, "PR closed, not merged"],
    [{ status: "done", pr_url: "u" }, true, "PR open (draft)"],
    [{ status: "waiting", pr_url: null }, true, "gate passed, no PR"],
    [{ status: "failed", pr_url: null }, false, "gate failed"],
    [{ status: "failed", pr_url: null }, null, "failed, no gate"],
    [{ status: "waiting", pr_url: null }, null, "no gate yet"],
  ];
  for (const [t, pass, want] of cases) assert.equal(endState(t, pass), want);
});

test("list gives the end state of each task", () => {
  const stacks = setup();
  const { stack } = stacks.set({ repo: "/r", branch: "b", base: "main", tasks: [task()] });
  const a = stacks.startAttempt(stack.tasks[0].id, null);
  stacks.saveGate(a, { pass: false, head: "h", reasons: [], rows: [] });
  assert.equal(stacks.list()[0].end_state, "gate failed");
});
