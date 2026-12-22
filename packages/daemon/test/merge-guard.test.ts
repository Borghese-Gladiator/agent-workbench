import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const PATTERN = /\bgh\s+pr\s+merge\b|["']pr["'],\s*["']merge["']/;
const ALLOWED = /^packages\/daemon\/(src\/merge-route\.ts|test\/merge-route[\w.-]*)$/;
const SKIP = new Set(["node_modules", "dist", ".git"]);

export function mergeCallers(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const rel = relative(root, p).split(sep).join("/");
        if (!ALLOWED.test(rel) && PATTERN.test(readFileSync(p, "latin1"))) out.push(rel);
      }
    }
  };
  for (const d of ["packages", "skills"]) walk(join(root, d));
  return out;
}

test("only the merge route calls the PR merge of gh", () => {
  assert.deepEqual(mergeCallers(ROOT), []);
});
