import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prBody, findSecrets, syncStatus, ticketOf, screenshotsCommit, runChecks, stateShots } from "../src/ship.ts";
import { gateFromDisk, testHash, removeTests } from "../src/prove.ts";
import type { GateResult } from "../src/gate.ts";

const claims = [
  { id: "C1", text: "Shows | X wins" },
  { id: "C2", text: "Counts draws" },
];
const gate: GateResult = {
  pass: true,
  head: "3f9c2a1abcdef",
  reasons: [],
  rows: claims.map((c) => ({ id: c.id, tests: 1, status: "PASS", reasons: [], videos: [`/v/${c.id}.webm`], traces: [`/t/${c.id}.zip`] })),
};
const body = (over: Partial<Parameters<typeof prBody>[0]> = {}) =>
  prBody({
    title: "Add a scoreboard",
    context: "Players cannot see who leads over many games.",
    description: "Adds a session scoreboard to the page.",
    changes: "- `board.ts`: add the scoreboard",
    claims,
    gate,
    runs: [{ claim: "C1", cmd: "npx playwright test c1.spec.ts", out: "ok 1 c1.spec.ts" }],
    ...over,
  });
const section = (b: string, name: string) => b.slice(b.indexOf(`## ${name}`), b.indexOf("\n## ", b.indexOf(`## ${name}`) + 3));

test("PR body: What works lists each passed claim by its short line, with no claim ids", () => {
  const b = body({ claims: [{ id: "C1", text: "Shows | X wins", short: "Leader shows" }, claims[1]] });
  assert.match(section(b, "What works"), /- Leader shows\n- Counts draws/);
  assert.doesNotMatch(b, /\bC\d+\b/);
});

test("PR body: What does not work lists the gaps and the failed claims, else says no known gaps", () => {
  assert.match(section(body(), "What does not work"), /- No known gaps\./);
  const bad = { ...gate, rows: [{ ...gate.rows[0], status: "FAIL" as const, reasons: ["not passed"] }, gate.rows[1]] };
  const s = section(body({ gate: bad, gaps: ["No CSV export"] }), "What does not work");
  assert.match(s, /- Shows \| X wins \(not proven\)\n- No CSV export/);
});

test("PR body: the Test Plan shows each run as a command block and an output block, and counts the rest", () => {
  const b = body({ baseRan: true, checks: [{ cmd: "npm run lint", code: 0, out: "" }] });
  const plan = section(b, "Test Plan");
  assert.match(plan, /fails on the base branch/);
  assert.match(plan, /````\nnpx playwright test c1\.spec\.ts\n````\n\n````\nok 1 c1\.spec\.ts\n````/);
  assert.match(plan, /1 more check passes in the same run\./);
  assert.doesNotMatch(plan, /npm run lint/);
  assert.match(section(b, "Checklist"), /- \[x\] Lint passes \(`npm run lint` passed\)/);
});

test("PR body: the checklist is different for each kind of repo, and ticks only proven boxes", () => {
  const lists = ["app", "fender", "k-repo", "other"].map((repo) => section(body({ repo }), "Checklist"));
  assert.equal(new Set(lists).size, 4);
  const fender = (checks: { cmd: string; code: number; out: string }[]) => section(body({ repo: "fender", checks }), "Checklist");
  assert.match(fender([{ cmd: "yarn lint {files}", code: 0, out: "" }]), /- \[x\] Lint passes \(`yarn lint \{files\}` passed\)/);
  assert.match(fender([]), /- \[ \] Lint passes\n/);
  for (const l of fender([]).split("\n").filter((l) => l.startsWith("- [x]"))) assert.match(l, /\(.+(pass|passed)\)$/);
});

test("PR body: the ticket goes in the first line, and the body has no Test Code block", () => {
  const b = body({ ticket: "PERS-3274" });
  assert.match(b, /^Linear: \[PERS-3274\]\(https:\/\/linear\.app\/klaviyo\/issue\/PERS-3274\)\n\n## Context/);
  assert.doesNotMatch(b, /Test Code<|\| Claim \|/);
});

test("PR body: reviewer notes name the trade-offs, the owners and the task notes", () => {
  const b = body({ tradeoffs: ["New dependency `left-pad` in `package.json`."], owners: ["@klaviyo/pls"], notes: "| Path | Effect | Proof |\n| --- | --- | --- |" });
  assert.match(b, /## Reviewer notes\n\n- New dependency `left-pad` in `package\.json`\.\n- Needs approval from @klaviyo\/pls\.\n\n\| Path \| Effect \| Proof \|/);
  assert.doesNotMatch(body(), /Reviewer notes/);
});

test("PR body: the screenshots table has a before and an after column", () => {
  const b = body({ shots: { C1: { base: "https://x/C1-base.png", head: "https://x/C1-head.png" }, C2: { head: "https://x/C2-head.png" } } });
  assert.match(b, /## Screenshots\n\n\| Before \| After \|\n\| --- \| --- \|\n\| !\[C1 before\]\(https:\/\/x\/C1-base\.png\) \| !\[C1 after\]\(https:\/\/x\/C1-head\.png\) \|\n\| none \| !\[C2 after\]\(https:\/\/x\/C2-head\.png\) \|/);
});

test("PR body: each state screenshot of a claim gets one image with the state name as its caption", () => {
  const dir = mkdtempSync(join(tmpdir(), "awb-states-"));
  for (const s of ["empty", "with-data", "error", "other"]) writeFileSync(join(dir, `C1-${s}.png`), "");
  writeFileSync(join(dir, "C1.png"), "");
  const states = stateShots(dir, claims);
  assert.deepEqual(states.C1.map((s) => s.state), ["empty", "error", "other", "with data"]);
  assert.equal(states.C2, undefined);
  const b = section(body({ states }), "States");
  assert.match(b, /\*\*C1: Shows \\\| X wins\*\*\n\n\| empty \| error \| other \| with data \|/);
  assert.equal(b.match(/!\[[^\]]+\]\(/g)?.length, 4);
  assert.doesNotMatch(body({ states: {} }), /## States/);
});

test("PR body: a browser claim with no screenshot gets an open checklist line", () => {
  assert.match(section(body(), "Checklist"), /- \[ \] "Shows \| X wins" has no screenshot\./);
  assert.doesNotMatch(body({ shots: { C1: { head: "h" }, C2: { head: "h" } } }), /has no screenshot/);
});

test("PR body: Context, PR Description and Changes come first, in that order", () => {
  assert.match(body(), /^## Context\n\nPlayers cannot see who leads over many games\.\n\n## PR Description\n\nAdds a session scoreboard to the page\.\n\n#### Changes\n\n- `board\.ts`: add the scoreboard\n\n## What works/);
});

test("PR body: Test Code Output shows only when the author gives output", () => {
  assert.doesNotMatch(body(), /Test Code Output/);
  const b = body({ output: "ok 12 rows on prod\n" });
  assert.match(b, /<summary><h4>Test Code Output<\/h4><\/summary>\n\n````\nok 12 rows on prod\n````/);
});

const withStack = (stack: { title: string; pr: number | null; current: boolean }[]) => body({ stack });

test("PR body: a stack of more than one task shows the merge order, open", () => {
  const b = withStack([
    { title: "Base | layout", pr: 11, current: false },
    { title: "Carousel", pr: 12, current: true },
    { title: "Completed state", pr: null, current: false },
  ]);
  assert.match(b, /<details open><summary><b>PR Merge Order<\/b><\/summary>/);
  assert.match(b, /\| 1 \| #11 \| Base \\\| layout \|\n\| 2 \| #12 \(this PR\) \| Carousel \|\n\| 3 \| not shipped \| Completed state \|/);
  assert.ok(b.indexOf("PR Merge Order") < b.indexOf("Test Plan"));
  assert.doesNotMatch(withStack([{ title: "Only", pr: 5, current: true }]), /PR Merge Order/);
});

test("PR body: the pr-169548 fixture gives a short body", () => {
  const b = prBody(JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "pr-169548.json"), "utf8")));
  assert.doesNotMatch(b, /\bC\d+\b|Test Code/);
  assert.ok(b.split("\n").length < 90, `${b.split("\n").length} lines`);
});

test("ticketOf takes the first Linear id from the title, the context and the description", () => {
  assert.equal(ticketOf(["PERS-3274 add a filter", "c", "d"]), "PERS-3274");
  assert.equal(ticketOf(["add a filter", "for PERS-1 the user sees x", "d"]), "PERS-1");
  assert.equal(ticketOf(["no ticket here", "nothing", "still nothing"]), null);
});

for (const [kind, text] of [
  ["GitHub token", `const t = "ghp_${"a".repeat(36)}";`],
  ["AWS access key", "key = AKIAABCDEFGHIJKLMNOP"],
  ["private key", "-----BEGIN RSA PRIVATE KEY-----"],
  ["Anthropic key", `sk-ant-api03-${"x".repeat(30)}`],
]) {
  test(`secret scan finds a ${kind}`, () => {
    assert.deepEqual(findSecrets([{ name: "c1.spec.ts", text }]), [`${kind} in c1.spec.ts`]);
  });
}

test("secret scan passes normal test code", () => {
  const text = `await page.getByLabel("Password").fill("Test1234!");\nawait expect(page.getByText("X wins")).toHaveText("1");`;
  assert.deepEqual(findSecrets([{ name: "c1.spec.ts", text }]), []);
});

for (const [state, want] of [["MERGED", "merged"], ["CLOSED", "closed"], ["OPEN", null]] as const) {
  test(`PR sync: ${state} gives ${want}`, () => assert.equal(syncStatus(state), want));
}

function repo() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "awb-ship-")));
  const dir = join(root, "repo");
  mkdirSync(dir);
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=t", "-c", "core.hooksPath=/dev/null", ...a], { cwd: dir, encoding: "utf8" }).trim();
  g("init", "-q");
  writeFileSync(join(dir, "a.txt"), "a");
  g("add", ".");
  g("commit", "-qm", "a");
  return { root, repo: dir, g };
}

function proofOnDisk() {
  const { root, repo: dir, g } = repo();
  const folder = join(root, "task");
  mkdirSync(join(folder, "proof-tests"), { recursive: true });
  mkdirSync(join(folder, "proof"));
  writeFileSync(join(folder, "proof-tests", "c1.spec.ts"), "test('C1: a', () => {});");
  const video = join(folder, "proof", "v.webm");
  const trace = join(folder, "proof", "t.zip");
  writeFileSync(video, "");
  writeFileSync(trace, "");
  const report = {
    suites: [{ specs: [{ title: "C1: a", tests: [{ status: "expected", results: [{ status: "passed", attachments: [{ name: "video", path: video }, { name: "trace", path: trace }] }] }] }] }],
  };
  writeFileSync(join(folder, "proof", "report.json"), JSON.stringify(report));
  writeFileSync(join(folder, "proof", "sha.txt"), g("rev-parse", "HEAD") + "\n");
  writeFileSync(join(folder, "proof", "test-hash.txt"), testHash(join(folder, "proof-tests")) + "\n");
  return { repo: dir, folder };
}

test("gate from disk passes on the saved proof", () => {
  const { repo: dir, folder } = proofOnDisk();
  const g = gateFromDisk([{ id: "C1", text: "a" }], folder, dir);
  assert.equal(g.pass, true, JSON.stringify(g.rows));
});

test("gate from disk fails when a spec changed after the run", () => {
  const { repo: dir, folder } = proofOnDisk();
  writeFileSync(join(folder, "proof-tests", "c1.spec.ts"), "test('C1: a', () => { /* edited */ });");
  const g = gateFromDisk([{ id: "C1", text: "a" }], folder, dir);
  assert.equal(g.pass, false);
  assert.deepEqual(g.reasons, ["a test file changed after the run started"]);
});

test("gate from disk fails when the source is dirty", () => {
  const { repo: dir, folder } = proofOnDisk();
  writeFileSync(join(dir, "a.txt"), "changed");
  assert.deepEqual(gateFromDisk([{ id: "C1", text: "a" }], folder, dir).reasons, ["source has uncommitted changes"]);
});

test("removeTests deletes only the specs that name a listed claim, and never the seed", () => {
  const dir = mkdtempSync(join(tmpdir(), "awb-rewrite-"));
  writeFileSync(join(dir, "c1.spec.ts"), 'test("C1: x wins", () => {});');
  writeFileSync(join(dir, "c12.spec.ts"), 'test("C12: other", () => {});');
  writeFileSync(join(dir, "c3.spec.ts"), 'test("C3: locked", () => {});');
  writeFileSync(join(dir, "seed.spec.ts"), 'test("seed C1", () => {});');
  assert.deepEqual(removeTests(["C1"], dir), ["c1.spec.ts"]);
  assert.deepEqual(readdirSync(dir).sort(), ["c12.spec.ts", "c3.spec.ts", "seed.spec.ts"]);
  assert.deepEqual(removeTests([], dir), []);
});

test("test files: the claim comes from the file name, in each language", async () => {
  const { testFileClaim, claimsWithoutTest, testHash: hash } = await import("../src/prove.ts");
  assert.deepEqual(
    ["c1.test.ts", "c2_test.py", "C3.test.mjs", "c12_pick_slot_test.py", "c1.spec.ts", "seed.spec.ts", "conftest.py", "c1.json"].map(testFileClaim),
    ["C1", "C2", "C3", "C12", null, null, null, null],
  );
  const dir = mkdtempSync(join(tmpdir(), "awb-files-"));
  writeFileSync(join(dir, "c1_test.py"), "def test_x():\n    assert True\n");
  const testClaims = [{ id: "C1", text: "a", proof: "test" as const }, { id: "C2", text: "b", proof: "test" as const }];
  assert.deepEqual(claimsWithoutTest(testClaims, dir).map((c) => c.id), ["C2"]);
  const before = hash(dir);
  writeFileSync(join(dir, "c1_test.py"), "def test_x():\n    assert False\n");
  assert.notEqual(hash(dir), before);
});

test("screenshotsCommit makes a commit with the images, and the index and the worktree stay clean", () => {
  const { repo: dir, g } = repo();
  const png = join(dir, "..", "c1-head.png");
  writeFileSync(png, "png");
  const sha = screenshotsCommit(dir, [{ path: png, name: "c1-head.png" }], "shots");
  assert.match(g("cat-file", "-p", `${sha}:c1-head.png`), /png/);
  assert.equal(g("status", "--porcelain"), "", "the worktree is clean");
  assert.equal(g("ls-tree", "--name-only", "HEAD"), "a.txt", "HEAD did not move");
});

test("runChecks runs each command of the ## checks section, filling {files}", async () => {
  const { repo: dir } = repo();
  const md = "## checks\n```sh\ntrue\ntest -n \"{files}\"\n```\n";
  const out = await runChecks(dir, md, ["a.txt"], () => {});
  assert.deepEqual(out.map((c) => [c.cmd, c.code]), [["true", 0], ['test -n "a.txt"', 0]]);
  const bad = await runChecks(dir, "## checks\n```sh\nfalse\n```\n", [], () => {});
  assert.equal(bad[0].code, 1);
});

test("the source has no video upload and no gh release call", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "awb-src-")));
  for (const f of ["ship.ts", "task-routes.ts"]) {
    const src = readFileSync(join(import.meta.dirname, "..", "src", f), "utf8");
    assert.doesNotMatch(src, /gh", \["release|"release", "upload"|"release", "create"/, `${f} calls gh release`);
    assert.doesNotMatch(src, /\.mp4/, `${f} links an mp4`);
  }
  assert.ok(dir);
});

test("the source never moves a PR out of draft", () => {
  for (const f of ["ship.ts", "task-routes.ts"]) {
    const src = readFileSync(join(import.meta.dirname, "..", "src", f), "utf8");
    assert.doesNotMatch(src, /pr", "ready"|"--ready"|pr ready/, `${f} moves a PR out of draft`);
  }
});
