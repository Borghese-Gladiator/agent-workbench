import { test } from "node:test";
import assert from "node:assert/strict";
import { runLine, stackSetLines } from "../src/lines.ts";

const task = (id: string, title = "Do it") => ({ id, status: "waiting", branch: "awb/do-it", title, claims: [{ id: "C1", text: "x" }] });
const none = { added: [], removed: [], changed: [], moved: [] };

test("stack set prints no stack header for one task, and the header for more than one", () => {
  const one = stackSetLines({ stack: { id: "s1", version: 1, tasks: [task("t1")] }, changes: none });
  assert.equal(one.length, 1);
  assert.match(one[0], /^task t1 {2}waiting {2}awb\/do-it {2}Do it \(1 claims\)$/);
  assert.ok(!one.join("\n").includes("stack"));

  const two = stackSetLines({ stack: { id: "s1", version: 2, tasks: [task("t1"), task("t2")] }, changes: none });
  assert.match(two[0], /^stack s1 version 2$/);
  assert.match(two[1], /^ {2}task t1/);
});

test("a run line names the task, never the stack", () => {
  const line = runLine({ id: "run-1", state: "running", current: "task-1", reason: null });
  assert.equal(line, "run run-1 task task-1: running");
  assert.ok(!line.includes("stack"));

  const done = runLine({ id: "run-1", state: "done", current: null, reason: null });
  assert.equal(done, "run run-1: done");
});

test("a stopped run gives one command to retry it", () => {
  const line = runLine({ id: "run-1", state: "stopped", current: "task-1", reason: "the gate failed" });
  assert.equal(line.split("\n").length, 2);
  assert.match(line, /^run run-1 task task-1: stopped \(the gate failed\)\n/);
  assert.match(line, /\nto retry it: awb retry task-1 --wait$/);
  assert.equal(runLine({ id: "run-1", state: "done", current: null, reason: null }).split("\n").length, 1);
});
