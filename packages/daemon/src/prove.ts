import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runGate, claimTable, junitReport, type Carried, type Claim, type GateResult, type Report, type ReportSpec, type ReportSuite } from "./gate.ts";
import { parseRunMd, parseSeed, parseTest, fillTest, quote, type RunMd, type Seed } from "./run-md.ts";
import type { Task } from "./stacks.ts";
import { PLAYWRIGHT, git, run, startApp } from "./process.ts";
import { seedCache, seedCopy } from "./seed.ts";
import { PROOF_DIR, removeTests, repoTests, testFileClaim, testHash } from "./proof-tests.ts";
import { claimHash, coverageFiles, keptClaims, readPasses, savePasses, type Passes } from "./claim-files.ts";
import { runTestWriter, runWriter, writeMissing, eachClaim, type ProveDeps, type WriterEnd } from "./writer.ts";

export { run, killChildren } from "./process.ts";
export { seedCache, seedCopy } from "./seed.ts";
export { testHash, PROOF_DIR, testFileClaim, claimsWithoutTest, removeTests } from "./proof-tests.ts";
export { writerPrompt, writerEnd, writerLimit, testWriterPrompt, joinWriterEnds, type ProveDeps, type WriterEnd } from "./writer.ts";

const NODE_MODULES = join(fileURLToPath(new URL("..", import.meta.url)), "..", "..", "node_modules");

export function claimsMarkdown(task: Pick<Task, "title" | "claims">, url: string): string {
  return `# Claims: ${task.title}\n\nSite: ${url}\n\n${task.claims.map((c) => `- ${c.id}: ${c.text}`).join("\n")}\n`;
}

export function proofConfig(url: string, outputDir = "proof/results", outputFile = "proof/report.json"): string {
  return `import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "proof-tests",
  testMatch: "**/*.spec.@(ts|js)",
  outputDir: ${JSON.stringify(outputDir)},
  timeout: 60_000,
  reporter: [["list"], ["json", { outputFile: ${JSON.stringify(outputFile)} }]],
  use: { baseURL: ${JSON.stringify(url)}, video: "on", trace: "on", screenshot: "on" },
});
`;
}

async function runRepoTests(folder: string, worktree: string, testCmd: string, log: (l: string) => void, from = folder, name = "junit", signal?: AbortSignal, skip: string[] = []) {
  const files = repoTests(join(from, "proof-tests")).filter((f) => !skip.includes(testFileClaim(f)!));
  const work = join(worktree, PROOF_DIR);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work);
  try {
    for (const f of files) copyFileSync(join(from, "proof-tests", f), join(work, f));
    const cmd = fillTest(testCmd, files.map((f) => `${PROOF_DIR}/${f}`), join(folder, "proof", `${name}.xml`));
    log(`proof run${name === "base-junit" ? " on the base commit" : ""}: ${cmd}`);
    const cov = name === "junit" ? join(folder, "proof", "coverage") : "";
    const covEnv = cov ? `export NODE_V8_COVERAGE=${quote(cov)}\n` : "";
    const r = await run("sh", ["-c", `export PYTHONDONTWRITEBYTECODE=1\n${covEnv}${cmd}`], worktree, "", 0, signal);
    writeFileSync(join(folder, "proof", `${name.replace(/junit$/, "test")}.log`), r.out);
    if (cov) {
      writeFileSync(join(folder, "proof", "claim-files.json"), JSON.stringify(Object.fromEntries(coverageFiles(cov, worktree))));
      rmSync(cov, { recursive: true, force: true });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function mergeBase(worktree: string, base: string | null): string | null {
  if (!base) return null;
  for (const ref of [base, `origin/${base}`]) {
    try {
      return execFileSync("git", ["merge-base", "HEAD", ref], { cwd: worktree, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim();
    } catch {}
  }
  return null;
}

async function runBaseTests(task: Task, folder: string, worktree: string, testCmd: string, log: (l: string) => void, signal?: AbortSignal, skip: string[] = []) {
  const sha = mergeBase(worktree, task.base);
  if (!sha) return log(`base run skipped: no merge base with ${task.base ?? "(no base)"}`);
  if (git(worktree, "status", "--porcelain") !== "") return log("base run skipped: the worktree has uncommitted changes");
  const head = git(worktree, "rev-parse", "HEAD");
  const branch = git(worktree, "rev-parse", "--abbrev-ref", "HEAD");
  git(worktree, "switch", "-q", "--detach", sha);
  try {
    await runRepoTests(folder, worktree, testCmd, log, folder, "base-junit", signal, skip);
  } finally {
    git(worktree, "switch", "-q", ...(branch === "HEAD" ? ["--detach", head] : [branch]));
  }
}

async function runBaseBrowser(task: Task, folder: string, worktree: string, runMd: RunMd, deps: ProveDeps, seed?: Seed): Promise<void> {
  const sha = mergeBase(worktree, task.base);
  if (!sha) return deps.log(`base screenshots skipped: no merge base with ${task.base ?? "(no base)"}`);
  if (git(worktree, "status", "--porcelain") !== "") return deps.log("base screenshots skipped: the worktree has uncommitted changes");
  const head = git(worktree, "rev-parse", "HEAD");
  const branch = git(worktree, "rev-parse", "--abbrev-ref", "HEAD");
  git(worktree, "switch", "-q", "--detach", sha);
  let app: { url: string; stop: () => void } | null = null;
  try {
    if (seed && !deps.seedDir) throw new Error("run.md has a '## seed' section, but no seed folder is set");
    const seedPath = seed ? seedCopy(await seedCache(seed, worktree, deps.seedDir!, join(folder, "proof"), deps.log)) : undefined;
    app = await startApp(runMd, worktree, deps.log, seedPath);
    writeFileSync(join(folder, "base-playwright.config.ts"), proofConfig(app.url, "proof/base-results", "proof/base-report.json"));
    deps.log("base run: playwright test, for the before screenshots");
    const pw = await run(process.execPath, [PLAYWRIGHT, "test", "--config", "base-playwright.config.ts"], folder, "", 0, deps.signal);
    writeFileSync(join(folder, "proof", "base-run.log"), pw.out);
  } finally {
    app?.stop();
    git(worktree, "switch", "-q", ...(branch === "HEAD" ? ["--detach", head] : [branch]));
  }
}

function shotsFromReport(report: Report, claims: Claim[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of claims) {
    const spec = specsOfReport(report).find((s) => new RegExp(`^${c.id}\\b`).test(s.title));
    const shot = spec?.tests.flatMap((t) => t.results).flatMap((r) => r.attachments).find((a) => a.name === "screenshot" && a.path);
    if (shot?.path) out[c.id] = shot.path;
  }
  return out;
}

function specsOfReport(report: Report): ReportSpec[] {
  const out: ReportSpec[] = [];
  const walk = (s: ReportSuite) => {
    out.push(...(s.specs ?? []));
    (s.suites ?? []).forEach(walk);
  };
  report.suites.forEach(walk);
  return out;
}

export function gateFromDisk(claims: Claim[], folder: string, worktree: string): GateResult {
  const proof = join(folder, "proof");
  const read = (f: string) => (existsSync(join(proof, f)) ? readFileSync(join(proof, f), "utf8").trim() : "");
  const report: Report = read("report.json") ? JSON.parse(read("report.json")) : { suites: [] };
  if (read("junit.xml")) report.suites.push(...junitReport(read("junit.xml")).suites);
  const startError = read("report.json") ? undefined : read("run.log").split("\n").filter(Boolean).slice(0, 3).join(" ").slice(0, 300) || undefined;
  return runGate({
    startError,
    claims,
    report,
    head: git(worktree, "rev-parse", "HEAD"),
    savedSha: read("sha.txt"),
    dirty: git(worktree, "status", "--porcelain") !== "",
    testHashAtStart: read("test-hash.txt"),
    testHashNow: testHash(join(folder, "proof-tests")),
    kept: read("kept.json") ? JSON.parse(read("kept.json")) : undefined,
    fileExists: existsSync,
    writerEnd: read("writer-end.txt") || undefined,
    baseReport: read("base-junit.xml") ? junitReport(read("base-junit.xml")) : undefined,
    carried: (read("carried.json") ? (JSON.parse(read("carried.json")) as CarriedTask[]) : []).map(
      (k): Carried => ({ label: k.label, claims: k.claims, report: read(`carried-${k.label}.xml`) ? junitReport(read(`carried-${k.label}.xml`)) : { suites: [] } }),
    ),
  });
}

export type CarriedTask = { label: string; claims: Claim[]; folder: string };

export type ProveResult = { gate: GateResult; table: string; folder: string; writer: WriterEnd | null };

function changedSince(worktree: string, sha: string): string[] | null {
  try {
    return git(worktree, "diff", "--name-only", `${sha}..HEAD`).split("\n").filter(Boolean);
  } catch {
    return null;
  }
}

export async function prove(task: Task, worktree: string, runMdText: string, deps: ProveDeps, rewrite: string[] = [], carried: CarriedTask[] = [], all = false): Promise<ProveResult> {
  const browserClaims = task.claims.filter((c) => c.proof !== "test");
  const testClaims = task.claims.filter((c) => c.proof === "test");
  const runMd = browserClaims.length ? parseRunMd(runMdText) : null;
  const testCmd = testClaims.length || carried.length ? parseTest(runMdText) : null;
  const seed = runMd ? parseSeed(runMdText) : null;

  mkdirSync(task.folder, { recursive: true });
  const folder = realpathSync(task.folder);
  const tests = join(folder, "proof-tests");
  const proof = join(folder, "proof");
  mkdirSync(tests, { recursive: true });
  if (!existsSync(join(folder, "node_modules"))) symlinkSync(NODE_MODULES, join(folder, "node_modules"), "junction");
  rmSync(proof, { recursive: true, force: true });
  mkdirSync(proof, { recursive: true });
  rmSync(join(worktree, PROOF_DIR), { recursive: true, force: true });

  const head = git(worktree, "rev-parse", "HEAD");
  writeFileSync(join(proof, "sha.txt"), head + "\n");

  const hintFile = join(worktree, ".awb", "prove.md");
  if (existsSync(hintFile)) deps = { ...deps, hint: readFileSync(hintFile, "utf8").trim() };

  const removed = removeTests(rewrite, tests);
  if (removed.length) deps.log(`removed for a rewrite: ${removed.join(", ")}`);

  let writer: WriterEnd | null = null;
  if (testCmd) writer = await writeMissing(testClaims, tests, proof, deps.log, (c) => eachClaim(c, (one) => runTestWriter(folder, worktree, one, testCmd, deps)));

  if (seed && !deps.seedDir) throw new Error("run.md has a '## seed' section, but no seed folder is set");
  const seedPath = seed ? seedCopy(await seedCache(seed, worktree, deps.seedDir!, proof, deps.log)) : undefined;
  const app = runMd ? await startApp(runMd, worktree, deps.log, seedPath) : null;
  try {
    if (runMd && app) {
      writeFileSync(join(folder, "claims.md"), claimsMarkdown({ title: task.title, claims: browserClaims }, app.url));
      writeFileSync(join(folder, "playwright.config.ts"), proofConfig(app.url));
      if (!existsSync(join(tests, "seed.spec.ts"))) {
        writeFileSync(
          join(tests, "seed.spec.ts"),
          `import { test } from "@playwright/test";\ntest("seed", async ({ page }) => {\n  await page.goto(${JSON.stringify(runMd.ready)});\n});\n`,
        );
      }
      writer = (await writeMissing(browserClaims, tests, proof, deps.log, (c) => eachClaim(c, (one) => runWriter(folder, one, app.url, runMd.ready, deps, seed?.about)))) ?? writer;
    }

    writeFileSync(join(proof, "test-hash.txt"), testHash(tests) + "\n");
    if (app) {
      deps.log("proof run: playwright test");
      const pw = await run(process.execPath, [PLAYWRIGHT, "test", "--config", "playwright.config.ts"], folder, "", 0, deps.signal);
      writeFileSync(join(proof, "run.log"), pw.out);
    }
    const passes = readPasses(folder);
    const kept = all ? {} : keptClaims(testClaims, tests, passes, (sha) => changedSince(worktree, sha));
    const keptIds = Object.keys(kept);
    writeFileSync(join(proof, "kept.json"), JSON.stringify(kept));
    if (keptIds.length) deps.log(`kept from an earlier pass, files not changed: ${keptIds.join(", ")}`);
    if (testClaims.length && testCmd && keptIds.length < testClaims.length) {
      await runRepoTests(folder, worktree, testCmd, deps.log, folder, "junit", deps.signal, keptIds);
      await runBaseTests(task, folder, worktree, testCmd, deps.log, deps.signal, keptIds);
    }
    if (carried.length && testCmd) {
      writeFileSync(join(proof, "carried.json"), JSON.stringify(carried));
      for (const k of carried) await runRepoTests(folder, worktree, testCmd, deps.log, k.folder, `carried-${k.label}`, deps.signal);
    }
    deps.signal?.throwIfAborted();

    if (app && runMd && existsSync(join(proof, "report.json"))) {
      const headReport: Report = JSON.parse(readFileSync(join(proof, "report.json"), "utf8"));
      const headShots = shotsFromReport(headReport, browserClaims);
      const shots: Record<string, { base?: string; head?: string }> = Object.fromEntries(Object.entries(headShots).map(([id, path]) => [id, { head: path }]));
      if (Object.keys(headShots).length) {
        app.stop();
        await runBaseBrowser(task, folder, worktree, runMd, deps, seed ?? undefined);
        const baseFile = join(proof, "base-report.json");
        if (existsSync(baseFile)) {
          for (const [id, path] of Object.entries(shotsFromReport(JSON.parse(readFileSync(baseFile, "utf8")), browserClaims))) shots[id] = { ...shots[id], base: path };
        }
      }
      writeFileSync(join(proof, "shots.json"), JSON.stringify(shots));
    }

    const gate = gateFromDisk(task.claims, folder, worktree);
    writeFileSync(join(proof, "gate.json"), JSON.stringify(gate, null, 2));
    const coveredFile = join(proof, "claim-files.json");
    const covered: Record<string, string[]> = existsSync(coveredFile) ? JSON.parse(readFileSync(coveredFile, "utf8")) : {};
    const next: Passes = { ...passes };
    for (const c of testClaims) {
      const row = gate.rows.find((r) => r.id === c.id);
      if (row?.status !== "PASS") delete next[c.id];
      else if (!kept[c.id]) {
        if (covered[c.id]?.length) next[c.id] = { sha: gate.head, hash: claimHash(tests, c.id), files: covered[c.id] };
        else delete next[c.id];
      }
    }
    savePasses(folder, next);
    return { gate, table: claimTable(gate), folder, writer };
  } finally {
    app?.stop();
  }
}
