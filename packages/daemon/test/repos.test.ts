import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseRunMd, parseSetup, parseTest } from "../src/run-md.ts";

const dir = fileURLToPath(new URL("../../../repos/", import.meta.url));
const read = (f: string) => readFileSync(join(dir, f), "utf8");

for (const f of readdirSync(dir)) {
  test(`${f} has no path of one person, and uses the home folder variable instead`, () => {
    const text = read(f);
    assert.doesNotMatch(text, /\/(Users|home)\/[^/\s`]+/);
  });
}

test("the fender run file sets the worktree environment in the setup and the test blocks", () => {
  const text = read("fender.run.md");
  for (const cmd of [parseSetup(text), parseTest(text)]) {
    assert.match(cmd ?? "", /CI=true/);
    assert.match(cmd ?? "", /SKIP_DIRENV_NIX_ENFORCEMENT=true/);
  }
});

test("the fender proof script takes the package from the test folder, not from a fixed path", () => {
  const text = read("fender-jest-proof.sh");
  assert.doesNotMatch(text, /pkg=client\/app\/personalization-orchestration/);
  assert.match(text, /jest\.config\.ts/);
});

test("the app proof run keeps the venv and checks it before pytest, so a test cannot pass on the main checkout", () => {
  const cmd = parseTest(read("app.run.md"));
  assert.doesNotMatch(cmd, /env -u VIRTUAL_ENV/);
  assert.ok(cmd.indexOf("check-worktree-env") > -1);
  assert.ok(cmd.indexOf("check-worktree-env") < cmd.indexOf("bin/pytest"));
});

test("the fender browser run file uses the running local app, not Storybook, and keeps the jest test block", () => {
  const text = read("fender.browser.run.md");
  const runMd = parseRunMd(text);
  assert.equal(runMd.start, null);
  assert.equal(runMd.url, "http://localhost:8080");
  assert.doesNotMatch(text, /storybook/i);
  assert.match(text, /How to reach each screen/);
  assert.match(parseTest(text), /fender-jest-proof\.sh/);
});

test("a task with only test claims keeps the fender run file, so the browser start block cannot break it", () => {
  const text = read("fender.run.md");
  assert.throws(() => parseRunMd(text), /no '## start' section/);
  assert.match(parseTest(text), /fender-jest-proof\.sh/);
});

test("the fender rules name the two checks for a cross-package change", () => {
  const text = read("fender.md");
  assert.match(text, /yarn constraints/);
  assert.match(text, /turbo check-types --filter=@klaviyo\/<package>\.\.\./);
});

test("the run files of k-repo and app parse their setup and test blocks", () => {
  for (const [file, needle] of [
    ["k-repo.run.md", "k-repo-pants-proof.sh"],
    ["app.run.md", "bin/pytest"],
  ] as const) {
    assert.match(parseSetup(read(file)) ?? "", /direnv/);
    assert.match(parseTest(read(file)), new RegExp(needle.replace(/\./g, "\\.")));
  }
});
