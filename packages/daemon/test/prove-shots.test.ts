import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prove } from "../src/prove.ts";
import type { Task } from "../src/stacks.ts";

delete process.env.NODE_TEST_CONTEXT;

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

const SERVER = (label: string) => `import { createServer } from "node:http";
const pages = { "/": "<button>${label}</button>", "/other": "<h1>Other page</h1>" };
createServer((req, res) => {
  res.setHeader("content-type", "text/html");
  res.end(pages[req.url] ?? "<p>ready</p>");
}).listen(Number(process.argv[2]), "127.0.0.1");
`;

const RUN_MD = "## start\n```sh\nexec node server.mjs {port}\n```\nurl: http://127.0.0.1:{port}\nready: /health\n";

const SPEC = (id: string, path: string, name: string) => `import { test, expect } from "@playwright/test";
test("${id}: page", async ({ page }) => {
  await page.goto("${path}");
  await expect(page.getByText("${name}", { exact: true })).toBeVisible();
});
`;

const commit = (repo: string, label: string) => {
  writeFileSync(join(repo, "server.mjs"), SERVER(label));
  git(repo, "add", ".");
  git(repo, "-c", "user.email=t@t", "-c", "user.name=t", "-c", "core.hooksPath=/dev/null", "commit", "-qm", label);
};

test("prove: shots.json has a base and a head image that differ for a changed page, and no entry for an unchanged page", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "awb-shots-")));
  const repo = join(root, "repo");
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  commit(repo, "Save");
  git(repo, "switch", "-q", "-c", "feat");
  commit(repo, "Save draft");

  const folder = join(root, "task");
  mkdirSync(join(folder, "proof-tests"), { recursive: true });
  writeFileSync(join(folder, "proof-tests", "c1.spec.ts"), SPEC("C1", "/", "Save draft"));
  writeFileSync(join(folder, "proof-tests", "c2.spec.ts"), SPEC("C2", "/other", "Other page"));
  writeFileSync(join(folder, "proof-tests", "seed.spec.ts"), `import { test } from "@playwright/test";\ntest("seed", async () => {});\n`);
  const task = {
    id: "t1",
    title: "Save draft",
    claims: [
      { id: "C1", text: "The page shows Save draft", screenshot: true },
      { id: "C2", text: "The other page shows Other page", screenshot: true },
    ],
    folder,
    branch: "feat",
    base: "main",
  } as Task;

  await prove(task, repo, RUN_MD, { claude: "false", log: () => {} });

  const shots = JSON.parse(readFileSync(join(folder, "proof", "shots.json"), "utf8"));
  assert.deepEqual(Object.keys(shots), ["C1"]);
  assert.ok(existsSync(shots.C1.base) && existsSync(shots.C1.head));
  assert.notDeepEqual(readFileSync(shots.C1.base), readFileSync(shots.C1.head));
  assert.equal(git(repo, "branch", "--show-current").trim(), "feat");
});
