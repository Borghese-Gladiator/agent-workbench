import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseChecks, parseSetup, parseTest } from "../src/run-md.ts";

const read = (name: string) => readFileSync(new URL(`../../../repos/${name}`, import.meta.url), "utf8");
const files = ["app.run.md", "fender.run.md", "fender.browser.run.md", "k-repo.run.md"];

for (const name of files) {
  test(`${name} has checks that use only {files}`, () => {
    const text = read(name);
    const checks = parseChecks(text);
    assert.ok(checks.length > 0);
    for (const c of checks) assert.deepEqual(c.match(/\{\w+\}/g)?.filter((p) => p !== "{files}") ?? [], [], c);
    assert.ok(parseSetup(text));
    parseTest(text);
  });
}

test("fender checks run each repo check and check-types for the dependents", () => {
  for (const name of ["fender.run.md", "fender.browser.run.md"]) {
    const checks = parseChecks(read(name));
    for (const word of ["check-types", "lint", "format", "check-cycles", "prune-package", "yarn constraints"]) {
      assert.ok(checks.some((c) => c.includes(word)), `${name}: ${word}`);
    }
    assert.ok(checks.some((c) => /check-types .*--filter=\S*\.\.\.(\s|$)/.test(c)));
    assert.ok(checks.every((c) => c.startsWith("CI=true SKIP_DIRENV_NIX_ENFORCEMENT=true ")));
  }
});
