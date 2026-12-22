import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { approve, runGate, claimTable, claimSpecs, junitReport, type Approvals, type Carried, type GateRow, type Claim, type GateResult, type Report, type ReportSpec, type ReportSuite } from "./gate.ts";
import { parseRunMd, parseSeed, parseTest, fillTest, type RunMd, type Seed } from "./run-md.ts";
import type { Task } from "./stacks.ts";
import { PLAYWRIGHT, git, run, startApp } from "./process.ts";
import { seedCache, seedCopy } from "./seed.ts";
import { PROOF_DIR, claimHash, claimScript, removeTests, repoTests, testFileClaim, testHash } from "./proof-tests.ts";
import { runTestWriter, runWriter, writeMissing, eachClaim, type ProveDeps, type WriterEnd } from "./writer.ts";

export { run, killChildren } from "./process.ts";
export { seedCache, seedCopy } from "./seed.ts";
export { testHash, PROOF_DIR, testFileClaim, claimsWithoutTest, removeTests } from "./proof-tests.ts";
export { writerPrompt, writerEnd, writerLimit, testWriterPrompt, joinWriterEnds, type ProveDeps, type WriterEnd } from "./writer.ts";

const NODE_MODULES = join(fileURLToPath(new URL("..", import.meta.url)), "..", "..", "node_modules");

export function claimsMarkdown(task: Pick<Task, "title" | "claims">, url: string): string {
  const shots = task.claims.filter((c) => c.screenshot);
  return `# Claims: ${task.title}

Site: ${url}

${task.claims.map((c) => `- ${c.id}: ${c.text}`).join("\n")}

${shots.length ? `These claims need a dark-mode screenshot at 1440px, in proof/screens/<claim id>.png: ${shots.map((c) => c.id).join(", ")}.\n` : ""}`;
}

export function proofConfig(url: string, outputDir = "proof/results", outputFile = "proof/report.json"): string {
  return `import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "proof-tests",
  testMatch: "**/*.spec.@(ts|js)",
  outputDir: ${JSON.stringify(outputDir)},
  timeout: 60_000,
  reporter: [["list"], ["json", { outputFile: ${JSON.stringify(outputFile)} }]],
  use: { baseURL: ${JSON.stringify(url)}, actionTimeout: 15000, video: "on", trace: "on", screenshot: "on" },
});
`;
}

async function runRepoTests(folder: string, worktree: string, testCmd: string, log: (l: string) => void, from = folder, name = "junit", signal?: AbortSignal, filesOverride?: string[]): Promise<{ cmd: string; out: string }> {
  const files = filesOverride ?? repoTests(join(from, "proof-tests"));
  const work = join(worktree, PROOF_DIR);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work);
  try {
    for (const f of files) copyFileSync(join(from, "proof-tests", f), join(work, f));
    const cmd = fillTest(testCmd, files.map((f) => `${PROOF_DIR}/${f}`), join(folder, "proof", `${name}.xml`));
    log(`proof run${name === "base-junit" ? " on the base commit" : ""}: ${cmd}`);
    const r = await run("sh", ["-c", `export PYTHONDONTWRITEBYTECODE=1\n${cmd}`], worktree, "", 0, signal);
    writeFileSync(join(folder, "proof", `${name.replace(/junit$/, "test")}.log`), r.out);
    return { cmd, out: r.out };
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

type BaseEntry = { hash: string; sha: string; specs: ReportSpec[] };
type BaseCache = Record<string, BaseEntry>;

const baseFile = (folder: string) => join(folder, "proof", "base.json");

function readBaseCache(folder: string): BaseCache {
  try {
    return JSON.parse(readFileSync(baseFile(folder), "utf8")) as BaseCache;
  } catch {
    return {};
  }
}

const saveBaseCache = (folder: string, cache: BaseCache) => writeFileSync(baseFile(folder), JSON.stringify(cache));

async function runBaseTests(task: Task, folder: string, worktree: string, testCmd: string, log: (l: string) => void, claims: Claim[], signal?: AbortSignal) {
  const sha = mergeBase(worktree, task.base);
  if (!sha) return log(`base run skipped: no merge base with ${task.base ?? "(no base)"}`);
  if (git(worktree, "status", "--porcelain") !== "") return log("base run skipped: the worktree has uncommitted changes");
  const tests = join(folder, "proof-tests");
  const cache = readBaseCache(folder);
  const missing = claims.filter((c) => {
    const e = cache[c.id];
    return !e || e.sha !== sha || e.hash !== claimHash(tests, c.id);
  });
  if (!missing.length) return log("base run skipped: the result of each claim is kept from an earlier run");
  const files = repoTests(tests).filter((f) => missing.some((c) => testFileClaim(f) === c.id));
  if (!files.length) return;
  const head = git(worktree, "rev-parse", "HEAD");
  const branch = git(worktree, "rev-parse", "--abbrev-ref", "HEAD");
  git(worktree, "switch", "-q", "--detach", sha);
  try {
    await runRepoTests(folder, worktree, testCmd, log, folder, "base-junit", signal, files);
    const xml = join(folder, "proof", "base-junit.xml");
    if (!existsSync(xml)) return log("base run skipped: the test command wrote no report");
    const report = junitReport(readFileSync(xml, "utf8"));
    for (const c of missing) cache[c.id] = { hash: claimHash(tests, c.id), sha, specs: claimSpecs(report, c.id) };
    saveBaseCache(folder, cache);
  } finally {
    git(worktree, "switch", "-q", ...(branch === "HEAD" ? ["--detach", head] : [branch]));
  }
}

async function runBaseBrowser(task: Task, folder: string, worktree: string, runMd: RunMd, deps: ProveDeps, seed?: Seed): Promise<void> {
  const sha = mergeBase(worktree, task.base);
  if (!sha) return deps.log(`base screenshots skipped: no merge base with ${task.base ?? "(no base)"}`);
  if (!runMd.start || !runMd.url.includes("{port}")) return deps.log("base screenshots skipped: the app url is fixed, so the base run would show the head app");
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

const baseReportsOf = (folder: string, claims: Claim[]): Record<string, Report> => {
  const cache = readBaseCache(folder);
  const tests = join(folder, "proof-tests");
  return Object.fromEntries(
    claims.filter((c) => cache[c.id] && cache[c.id].hash === claimHash(tests, c.id)).map((c) => [c.id, { suites: [{ specs: cache[c.id].specs }] }]),
  );
};

export function gateFromDisk(claims: Claim[], folder: string, worktree: string, approvals: Approvals = {}): GateResult {
  const proof = join(folder, "proof");
  const read = (f: string) => (existsSync(join(proof, f)) ? readFileSync(join(proof, f), "utf8").trim() : "");
  const kept: GateRow[] = read("kept.json") ? JSON.parse(read("kept.json")) : [];
  const g = gateOfRun(claims.filter((c) => !kept.some((k) => k.id === c.id)), folder, worktree, read);
  const keptRows = kept.map((k) => ({ ...k, reasons: [...new Set([...k.reasons, ...g.reasons])] }));
  const rows = [...claims.flatMap((c) => g.rows.find((r) => r.id === c.id) ?? keptRows.find((k) => k.id === c.id) ?? []), ...keptRows.filter((k) => k.id.includes("/")), ...g.rows.filter((r) => r.id.includes("/"))];
  return approve({ ...g, rows: rows.map((r) => (r.reasons.length ? { ...r, status: "FAIL" as const } : r)) }, approvals);
}

function gateOfRun(claims: Claim[], folder: string, worktree: string, read: (f: string) => string): GateResult {
  const proof = join(folder, "proof");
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
    fileExists: existsSync,
    writerEnd: read("writer-end.txt") || undefined,
    baseReport: read("base-junit.xml") ? junitReport(read("base-junit.xml")) : undefined,
    baseReports: baseReportsOf(folder, claims),
    screenshotOf: (id) => (existsSync(join(proof, "screens", `${id}.png`)) ? join(proof, "screens", `${id}.png`) : null),
    carried: (read("carried.json") ? (JSON.parse(read("carried.json")) as CarriedTask[]) : []).map(
      (k): Carried => ({ label: k.label, claims: k.claims, report: read(`carried-${k.label}.xml`) ? junitReport(read(`carried-${k.label}.xml`)) : { suites: [] } }),
    ),
  });
}

export type CarriedTask = { label: string; claims: Claim[]; folder: string };

export type ProveResult = { gate: GateResult; table: string; folder: string; writer: WriterEnd | null };

export async function prove(task: Task, worktree: string, runMdText: string, deps: ProveDeps, rewrite: string[] = [], carried: CarriedTask[] = [], only: string[] = []): Promise<ProveResult> {
  const claims = only.length ? task.claims.filter((c) => only.includes(c.id)) : task.claims;
  if (only.length) carried = [];
  const browserClaims = claims.filter((c) => c.proof !== "test");
  const testClaims = claims.filter((c) => c.proof === "test");
  const runMd = browserClaims.length ? parseRunMd(runMdText) : null;
  const testCmd = testClaims.length || carried.length ? parseTest(runMdText) : null;
  const seed = runMd ? parseSeed(runMdText) : null;

  mkdirSync(task.folder, { recursive: true });
  const folder = realpathSync(task.folder);
  const tests = join(folder, "proof-tests");
  const proof = join(folder, "proof");
  mkdirSync(tests, { recursive: true });
  if (!existsSync(join(folder, "node_modules"))) symlinkSync(NODE_MODULES, join(folder, "node_modules"), "junction");
  const baseKept = readBaseCache(folder);
  const before: GateResult | null = only.length && existsSync(join(proof, "gate.json")) ? JSON.parse(readFileSync(join(proof, "gate.json"), "utf8")) : null;
  const keptDir = join(folder, `kept-${Date.now()}`);
  if (before) renameSync(proof, keptDir);
  rmSync(proof, { recursive: true, force: true });
  mkdirSync(proof, { recursive: true });
  if (before) {
    const kept = before.rows.filter((r) => !only.includes(r.id)).map(({ approved: _, ...r }) => r);
    writeFileSync(join(proof, "kept.json"), JSON.stringify(kept).replaceAll(JSON.stringify(proof + "/").slice(1, -1), JSON.stringify(keptDir + "/").slice(1, -1)));
  }
  if (only.length) deps.log(`proof claims: ${claims.map((c) => c.id).join(", ")}`);
  writeFileSync(baseFile(folder), JSON.stringify(baseKept));
  rmSync(join(worktree, PROOF_DIR), { recursive: true, force: true });

  const head = git(worktree, "rev-parse", "HEAD");
  writeFileSync(join(proof, "sha.txt"), head + "\n");

  const removed = removeTests(rewrite, tests);
  if (removed.length) deps.log(`removed for a rewrite: ${removed.join(", ")}`);

  let writer: WriterEnd | null = null;
  if (testCmd) writer = await writeMissing(testClaims, tests, proof, deps.log, (c) => eachClaim(c, (one) => runTestWriter(folder, worktree, one, testCmd, deps)));

  if (seed && !deps.seedDir) throw new Error("run.md has a '## seed' section, but no seed folder is set");
  const freshSeed = async () => (seed ? seedCopy(await seedCache(seed, worktree, deps.seedDir!, proof, deps.log)) : undefined);
  let app = runMd ? await startApp(runMd, worktree, deps.log, await freshSeed()) : null;
  try {
    if (runMd && app) {
      const url = app.url;
      writeFileSync(join(folder, "claims.md"), claimsMarkdown({ title: task.title, claims: browserClaims }, url));
      writeFileSync(join(folder, "playwright.config.ts"), proofConfig(url));
      if (!existsSync(join(tests, "seed.spec.ts"))) {
        writeFileSync(
          join(tests, "seed.spec.ts"),
          `import { test } from "@playwright/test";\ntest("seed", async ({ page }) => {\n  await page.goto(${JSON.stringify(runMd.ready)});\n});\n`,
        );
      }
      const browserWriter = await writeMissing(browserClaims, tests, proof, deps.log, (c) => eachClaim(c, (one) => runWriter(folder, one, url, runMd.ready, deps, seed?.about)));
      writer = browserWriter ?? writer;
      if (browserWriter) {
        deps.log("app: restart on a fresh seed, because the test writer used the app");
        app.stop();
        app = null;
        app = await startApp(runMd, worktree, deps.log, await freshSeed());
        writeFileSync(join(folder, "playwright.config.ts"), proofConfig(app.url));
      }
    }

    writeFileSync(join(proof, "test-hash.txt"), testHash(tests) + "\n");
    const runs: { browser?: { cmd: string; out: string }; test?: { cmd: string; out: string } } = {};
    if (app) {
      deps.log("proof run: playwright test");
      const specFiles = only.length ? readdirSync(tests).filter((f) => only.includes(f.match(/^(c\d+)\.spec\./i)?.[1]?.toUpperCase() ?? "")) : [];
      const pw = await run(process.execPath, [PLAYWRIGHT, "test", "--config", "playwright.config.ts", ...specFiles], folder, "", 0, deps.signal);
      writeFileSync(join(proof, "run.log"), pw.out);
      runs.browser = { cmd: ["npx playwright test --config playwright.config.ts", ...specFiles].join(" "), out: pw.out };
    }
    if (testClaims.length && testCmd) {
      const files = only.length ? repoTests(tests).filter((f) => only.includes(testFileClaim(f) ?? "")) : undefined;
      runs.test = await runRepoTests(folder, worktree, testCmd, deps.log, folder, "junit", deps.signal, files);
      const passed = testClaims.filter((c) => gateFromDisk([c], folder, worktree).rows[0]?.status === "PASS");
      if (passed.length) await runBaseTests(task, folder, worktree, testCmd, deps.log, passed, deps.signal);
    }
    mkdirSync(join(proof, "claims"), { recursive: true });
    for (const c of claims) {
      const r = c.proof === "test" ? runs.test : runs.browser;
      if (r) writeFileSync(join(proof, "claims", `${c.id}.json`), JSON.stringify({ script: claimScript(tests, c), ...r }));
    }
    for (const c of task.claims.filter((c) => !claims.includes(c))) {
      const f = join(keptDir, "claims", `${c.id}.json`);
      if (existsSync(f)) copyFileSync(f, join(proof, "claims", `${c.id}.json`));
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
        for (const [id, s] of Object.entries(shots)) if (s.base && s.head && readFileSync(s.base).equals(readFileSync(s.head))) delete shots[id];
      }
      writeFileSync(join(proof, "shots.json"), JSON.stringify(shots));
    }

    const gate = gateFromDisk(task.claims, folder, worktree, task.approvals);
    writeFileSync(join(proof, "gate.json"), JSON.stringify(gate, null, 2));
    return { gate, table: claimTable(gate), folder, writer };
  } finally {
    app?.stop();
  }
}
