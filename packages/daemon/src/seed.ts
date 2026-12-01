import { createHash } from "node:crypto";
import { closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { quote, type Seed } from "./run-md.ts";
import { run } from "./process.ts";

// ponytail: one lock file for each cache key, and a stale lock is removed after 10 min.
// A seed command that runs longer than 10 min lets a second run start. Raise STALE_MS if a seed needs that time.
const STALE_MS = 10 * 60_000;

async function withLock<T>(lock: string, fn: () => Promise<T>): Promise<T> {
  mkdirSync(dirname(lock), { recursive: true });
  for (;;) {
    try {
      const fd = openSync(lock, "wx");
      closeSync(fd);
      break;
    } catch {
      try {
        if (Date.now() - statSync(lock).mtimeMs > STALE_MS) rmSync(lock, { force: true });
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

export async function seedCache(seed: Seed, worktree: string, dir: string, proof: string, log: (l: string) => void): Promise<string> {
  const h = createHash("sha256").update(seed.cmd);
  for (const f of seed.key) h.update("\0").update(f).update("\0").update(readFileSync(join(worktree, f)));
  const cache = join(dir, h.digest("hex").slice(0, 16));
  if (existsSync(cache)) return cache;
  return withLock(`${cache}.lock`, async () => {
    if (existsSync(cache)) return cache;
    mkdirSync(dir, { recursive: true });
    const tmp = mkdtempSync(join(dir, ".tmp-"));
    log(`seed: ${seed.cmd}`);
    const r = await run("sh", ["-c", seed.cmd.replaceAll("{seed}", quote(tmp))], worktree);
    if (r.code !== 0) {
      rmSync(tmp, { recursive: true, force: true });
      writeFileSync(join(proof, "seed.log"), r.out);
      throw new Error(`the seed command failed with exit ${r.code}; see ${join(proof, "seed.log")}`);
    }
    try {
      renameSync(tmp, cache);
    } catch (err) {
      rmSync(tmp, { recursive: true, force: true });
      if (!existsSync(cache)) throw err;
    }
    return cache;
  });
}

export function seedCopy(cache: string): string {
  const copy = mkdtempSync(join(tmpdir(), "awb-seed-"));
  cpSync(cache, copy, { recursive: true });
  return copy;
}
