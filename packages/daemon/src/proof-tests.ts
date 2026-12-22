import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Claim } from "./gate.ts";

export function testHash(dir: string): string {
  const h = createHash("sha256");
  if (!existsSync(dir)) return h.digest("hex");
  for (const f of readdirSync(dir).sort()) {
    if (!/\.(ts|js|mjs|cjs|py)$/.test(f)) continue;
    h.update(f).update("\0").update(readFileSync(join(dir, f))).update("\0");
  }
  return h.digest("hex");
}

const SPEC = /\.spec\.(ts|js)$/;
export const PROOF_DIR = ".awb-proof";

export function testFileClaim(f: string): string | null {
  if (SPEC.test(f) || !/^c\d+[._][\w.-]*\.(ts|js|mjs|cjs|py)$/i.test(f)) return null;
  return f.match(/^c\d+/i)![0].toUpperCase();
}

export function claimHash(dir: string, id: string): string {
  const h = createHash("sha256");
  if (!existsSync(dir)) return h.digest("hex");
  for (const f of readdirSync(dir).sort()) {
    if (testFileClaim(f) !== id) continue;
    h.update(f).update("\0").update(readFileSync(join(dir, f))).update("\0");
  }
  return h.digest("hex");
}

export const repoTests =(dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => testFileClaim(f)).sort() : []);

const specsText = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => SPEC.test(f)).map((f) => readFileSync(join(dir, f), "utf8")).join("\n") : "";

const specHasClaim = (text: string, id: string) => new RegExp(`['"\`]${id}\\b`).test(text);

export type ClaimProof = { id: string; text: string; script: string; cmd: string; out: string };

export function claimScript(dir: string, c: Claim): string {
  if (!existsSync(dir)) return "";
  return readdirSync(dir)
    .sort()
    .filter((f) => (c.proof === "test" ? testFileClaim(f) === c.id : SPEC.test(f) && f !== "seed.spec.ts" && specHasClaim(readFileSync(join(dir, f), "utf8"), c.id)))
    .map((f) => readFileSync(join(dir, f), "utf8").trimEnd())
    .join("\n\n");
}

export function readClaimProofs(folder: string, claims: Claim[]): ClaimProof[] {
  return claims.flatMap((c) => {
    const f = join(folder, "proof", "claims", `${c.id}.json`);
    return existsSync(f) ? [{ id: c.id, text: c.text, ...(JSON.parse(readFileSync(f, "utf8")) as Omit<ClaimProof, "id" | "text">) }] : [];
  });
}

export function fence(body: string, lang = ""): string {
  const n = Math.max(3, ...[...body.matchAll(/`+/g)].map((m) => m[0].length + 1));
  const f = "`".repeat(n);
  return `${f}${lang}\n${body.trimEnd()}\n${f}`;
}

export const proofMarkdown = (proofs: ClaimProof[]): string =>
  proofs.map((p) => `### ${p.id}: ${p.text}\n\n${fence(p.script || "(no script)")}\n\n${fence(`$ ${p.cmd}\n${p.out || "(no output)"}`, "sh")}`).join("\n\n") + "\n";

export function claimsWithoutTest(claims: Claim[], dir: string): Claim[] {
  const specs = specsText(dir);
  const tested = new Set(repoTests(dir).map(testFileClaim));
  return claims.filter((c) => (c.proof === "test" ? !tested.has(c.id) : !specHasClaim(specs, c.id)));
}

export function removeTests(ids: string[], dir: string): string[] {
  if (!ids.length || !existsSync(dir)) return [];
  const removed = readdirSync(dir).filter((f) => {
    const claim = testFileClaim(f);
    if (claim) return ids.includes(claim);
    if (f === "seed.spec.ts" || !SPEC.test(f)) return false;
    const text = readFileSync(join(dir, f), "utf8");
    return ids.some((id) => specHasClaim(text, id));
  });
  for (const f of removed) rmSync(join(dir, f));
  return removed;
}
