import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SKILLS = join(ROOT, "skills");
const README = readFileSync(join(ROOT, "README.md"), "utf8");

test("every skill folder has a row in the README table", () => {
  const folders = readdirSync(SKILLS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.ok(folders.length > 0);
  const listed = [...README.matchAll(/^\| `awb:([\w-]+)` \|/gm)].map((m) => m[1]).sort();
  assert.deepEqual(listed, folders);
});

test("the plugin manifest and the skills folder are at the repo root", () => {
  assert.ok(existsSync(join(ROOT, ".claude-plugin", "plugin.json")));
  assert.ok(!existsSync(join(ROOT, "packages", "cli", "plugin")), "the old plugin folder is gone");
});
