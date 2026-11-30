import { test } from "node:test";
import assert from "node:assert/strict";
import { expand, parseRecipe } from "../src/stack-recipe.ts";

const OK = `# demo
## repos
- app: /tmp/app
- ui: /tmp/ui

## services
### backend
cwd: app
ready: http://127.0.0.1:8080/status
\`\`\`sh
make up
\`\`\`

### frontend
cwd: ui
ready: test -f /tmp/ui/ready
timeout: 30
\`\`\`sh
yarn dev
\`\`\`

## seed
cwd: app
\`\`\`sh
echo company={repo.app}
\`\`\`

## workarounds
### gate
cwd: ui
\`\`\`apply
seed on
\`\`\`
\`\`\`undo
seed off
\`\`\`

## checks
### Trial active
\`\`\`sh
echo plan=trial
\`\`\`
Open the page.

### No access
Open the page.
`;

test("parses every section", () => {
  const r = parseRecipe(OK);
  assert.deepEqual(r.repos, { app: "/tmp/app", ui: "/tmp/ui" });
  assert.deepEqual(r.services.map((s) => [s.name, s.cwd, s.timeoutSec]), [["backend", "app", 120], ["frontend", "ui", 30]]);
  assert.equal(r.seed?.cmd, "echo company={repo.app}");
  assert.deepEqual(r.workarounds, [{ name: "gate", cwd: "ui", when: "after", apply: "seed on", undo: "seed off" }]);
  assert.deepEqual(r.checks.map((c) => [c.name, c.setup]), [["Trial active", "echo plan=trial"], ["No access", null]]);
});

for (const [name, from, to, msg] of [
  ["service without ready", "ready: http://127.0.0.1:8080/status\n", "", /no 'ready:'/],
  ["unknown service cwd", "cwd: app\nready", "cwd: nope\nready", /not in '## repos'/],
  ["workaround without undo", "```undo\nseed off\n```\n", "", /apply block and an ```undo/],
  ["unknown repo variable", "echo company={repo.app}", "echo {repo.zzz}", /no zzz/],
  ["no checks", "## checks", "## nothing", /no '### <state>' check/],
] as const) {
  test(`rejects ${name}`, () => assert.throws(() => parseRecipe(OK.replace(from, to)), msg));
}

test("a workaround defaults to after, preflight and verify parse, and a bad when is refused", () => {
  const r = parseRecipe(OK.replace("## seed", "## preflight\n```sh\ndoctor\n```\n\n## verify\ncwd: ui\n```sh\ncheck\n```\n\n## seed"));
  assert.equal(r.workarounds[0].when, "after");
  assert.deepEqual(r.preflight, [{ cwd: "app", cmd: "doctor" }]);
  assert.deepEqual(r.verify, [{ cwd: "ui", cmd: "check" }]);
  assert.throws(() => parseRecipe(OK.replace("### gate\ncwd: ui", "### gate\ncwd: ui\nwhen: never")), /when must be/);
});

test("expand fills variables and rejects a missing one", () => {
  const vars = { repo: { app: "/a" }, state: { id: "7" }, home: "/h" };
  assert.equal(expand("{repo.app} {state.id} {home}", vars), "/a 7 /h");
  assert.throws(() => expand("{state.nope}", vars), /no value/);
});
