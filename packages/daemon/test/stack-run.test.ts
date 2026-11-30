import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRecipe } from "../src/stack-recipe.ts";
import { screenshotPath, startValidation, validateGate, type Evidence } from "../src/stack-run.ts";

const dir = () => mkdtempSync(join(tmpdir(), "awb-validate-"));

const recipe = (root: string, seed: string, workaround = "echo on >> {repo.app}/trace", undo = "echo off >> {repo.app}/trace") =>
  parseRecipe(`## repos
- app: ${root}

## services
### one
ready: test -f ${root}/one.ready
\`\`\`sh
touch ${root}/one.ready; echo one >> ${root}/order; sleep 30
\`\`\`

### two
ready: test -f ${root}/two.ready
\`\`\`sh
touch ${root}/two.ready; echo two >> ${root}/order; sleep 30
\`\`\`

## seed
\`\`\`sh
${seed}
\`\`\`

## workarounds
### flag
\`\`\`apply
${workaround}
\`\`\`
\`\`\`undo
${undo}
\`\`\`

## checks
### Trial active
\`\`\`sh
echo plan=trial
\`\`\`
Look.
`);

const opts = (folder: string) => ({ home: folder, folder, log: () => {} });

test("starts in order, keeps seed state, undoes the workaround on stop", async () => {
  const root = dir();
  const folder = join(dir(), "out");
  const v = await startValidation("demo", recipe(root, "echo company=AB12"), opts(folder));
  assert.equal(readFileSync(join(root, "order"), "utf8"), "one\ntwo\n");
  assert.equal(v.evidence().state.company, "AB12");
  await v.setup("trial-active");
  assert.equal(v.evidence().state.plan, "trial");
  writeFileSync(screenshotPath(folder, "Trial active"), "png");
  const r = await v.stop();
  assert.equal(readFileSync(join(root, "trace"), "utf8"), "on\noff\n");
  assert.equal(r.gate.pass, true);
  assert.equal(JSON.parse(readFileSync(join(folder, "stack.json"), "utf8")).state.company, "AB12");
});

test("a failed seed undoes nothing it did not apply and stops the services", async () => {
  const root = dir();
  const folder = join(dir(), "out");
  await assert.rejects(startValidation("demo", recipe(root, "exit 3"), opts(folder)), /seed failed/);
  assert.equal(existsSync(join(root, "trace")), false);
  assert.equal(existsSync(join(folder, "stack.json")), true);
});

test("a failed workaround is still undone", async () => {
  const root = dir();
  const folder = join(dir(), "out");
  await assert.rejects(startValidation("demo", recipe(root, "true", "echo on >> {repo.app}/trace; exit 1"), opts(folder)), /workaround flag failed/);
  assert.equal(readFileSync(join(root, "trace"), "utf8"), "on\noff\n");
});

const phased = (root: string, extra: string) =>
  parseRecipe(`## repos
- app: ${root}

${extra}

## services
### one
ready: test -f ${root}/one.ready
\`\`\`sh
echo started >> ${root}/trace; touch ${root}/one.ready; sleep 30
\`\`\`

## checks
### Trial active
Look.
`);

test("a before workaround runs before the services, and undo runs after they stop", async () => {
  const root = dir();
  const r = phased(root, "## workarounds\n### gate\nwhen: before\n```apply\necho apply >> {repo.app}/trace\n```\n```undo\necho undo >> {repo.app}/trace\n```");
  const v = await startValidation("demo", r, opts(join(dir(), "out")));
  await v.stop();
  assert.equal(readFileSync(join(root, "trace"), "utf8"), "apply\nstarted\nundo\n");
});

for (const [name, section, msg] of [
  ["a failed preflight", "## preflight\n```sh\necho broken; exit 2\n```", /environment problem, not a feature failure/],
  ["a failed verify", "## verify\n```sh\nexit 4\n```", /verify failed, the data did not land/],
] as const) {
  test(`${name} stops the run and starts no later step`, async () => {
    const root = dir();
    await assert.rejects(startValidation("demo", phased(root, section), opts(join(dir(), "out"))), msg);
    assert.equal(existsSync(join(root, "trace")), name === "a failed verify");
  });
}

const base: Evidence = { recipe: "r", folder: "/f", services: [{ name: "a", ready: true }], state: {}, workarounds: [{ name: "w", applied: true, undone: true }], checks: [{ name: "c", screenshot: "/f/screenshots/c.png" }] };

const cases: [string, Partial<Evidence>, string | null][] = [
  ["passes with a screenshot for every check", {}, null],
  ["fails without a screenshot", { checks: [{ name: "c", screenshot: null }] }, "no screenshot for check c"],
  ["fails when a service is not ready", { services: [{ name: "a", ready: false }] }, "service a is not ready"],
  ["fails when a workaround is not undone", { workarounds: [{ name: "w", applied: true, undone: false }] }, "workaround w is not undone"],
];
for (const [name, change, reason] of cases) {
  test(`gate ${name}`, () => {
    const g = validateGate({ ...base, ...change });
    assert.equal(g.pass, reason === null);
    if (reason) assert.deepEqual(g.reasons, [reason]);
  });
}
