import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { claimTable, type Claim, type GateResult } from "./gate.ts";
import { gateFromDisk, run, testFileClaim } from "./prove.ts";
import { parseChecks, parseTest } from "./run-md.ts";
import { SECRETS } from "./log.ts";
import type { Task, TaskStatus } from "./stacks.ts";

export function findSecrets(files: { name: string; text: string }[]): string[] {
  return files.flatMap((f) => SECRETS.filter(([, re]) => re.test(f.text)).map(([kind]) => `${kind} in ${f.name}`));
}

export type Check = { cmd: string; code: number; out: string };
export type Shot = { base?: string; head?: string };

export type BodyInput = {
  title: string;
  ticket?: string | null;
  context: string;
  description: string;
  output?: string | null;
  changes: string;
  claims: Claim[];
  gate: GateResult;
  tests: string;
  specs: { name: string; text: string }[];
  shots?: Record<string, Shot>;
  checks?: Check[];
  counts?: { suites: number; tests: number };
  baseRan?: boolean;
  tradeoffs?: string[];
  owners?: string[];
  stack?: { title: string; pr: number | null; current: boolean }[];
};

const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");

const specOf = (specs: { name: string }[], id: string) =>
  specs.find((s) => new RegExp(`^${id}[._]`, "i").test(s.name))?.name ?? null;

function checklist(b: BodyInput): string[] {
  const lines: string[] = [];
  const counts = b.counts && b.counts.tests ? `: ${b.counts.suites} suites, ${b.counts.tests} tests` : "";
  lines.push(`- [x] The proof tests pass${counts} (${b.tests}).`);
  for (const c of b.claims) {
    const row = b.gate.rows.find((r) => r.id === c.id);
    const spec = specOf(b.specs, c.id);
    const what = spec ? `\`${spec}\`` : c.proof === "test" ? "the repo test" : "the browser test";
    if (row?.status === "PASS") lines.push(`- [x] ${c.id}: ${what} passed.`);
    else lines.push(`- [ ] ${c.id}: ${what} failed${row?.reasons.length ? ` (${row.reasons.join(", ")})` : ""}. Fix it, then run \`awb prove\` again.`);
  }
  if (b.baseRan) lines.push("- [x] The proof tests fail on the base commit, so the new code is what makes them pass.");
  for (const k of b.checks ?? []) lines.push(`- [${k.code === 0 ? "x" : " "}] \`${k.cmd}\` ${k.code === 0 ? "passed" : `failed: ${k.out.split("\n").find(Boolean) ?? `exit ${k.code}`}`}.`);
  for (const c of b.claims.filter((c) => c.proof !== "test" && !b.shots?.[c.id])) lines.push(`- [ ] Reviewer: ${c.id} has no screenshot. Open the task view in the awb UI and play its video.`);
  return lines;
}

function shotTable(shots: Record<string, Shot>): string {
  const rows = Object.entries(shots).filter(([, s]) => s.head || s.base);
  if (!rows.length) return "";
  const img = (u: string | undefined, alt: string) => (u ? `![${alt}](${u})` : "none");
  return `## Screenshots

| Before | After |
| --- | --- |
${rows.map(([id, s]) => `| ${img(s.base, `${id} before`)} | ${img(s.head, `${id} after`)} |`).join("\n")}

`;
}

export function prBody(b: BodyInput): string {
  const specs = b.specs
    .map((s) => `#### ${s.name}\n\n\`\`\`${s.name.endsWith(".py") ? "python" : "ts"}\n${s.text.trimEnd()}\n\`\`\``)
    .join("\n\n");
  const order = (b.stack ?? []).map((t, i) => `| ${i + 1} | ${t.pr ? `#${t.pr}` : "not shipped"}${t.current ? " (this PR)" : ""} | ${cell(t.title)} |`);
  const mergeOrder = order.length > 1
    ? `<details open><summary><b>PR Merge Order</b></summary>

| # | PR | What it does |
| --- | --- | --- |
${order.join("\n")}

</details>

`
    : "";
  const notes = [...(b.tradeoffs ?? []).map((t) => `- ${t}`), ...(b.owners ?? []).length ? [`- Needs approval from ${b.owners!.join(", ")}.`] : []];
  const output = b.output?.trim()
    ? `<details>
<summary><h4>Test Code Output</h4></summary>

\`\`\`\`
${b.output.trimEnd()}
\`\`\`\`

</details>

`
    : "";
  return `${b.ticket ? `Linear: [${b.ticket}](https://linear.app/klaviyo/issue/${b.ticket})\n\n` : ""}## Context

${b.context}

## PR Description

${b.description}

#### Changes

${b.changes}

${mergeOrder}## Test Plan

${checklist(b).join("\n")}

${shotTable(b.shots ?? {})}${notes.length ? `## Reviewer notes\n\n${notes.join("\n")}\n\n` : ""}<details>
<summary><h4>Test Code</h4></summary>

${b.specs.length} proof test files (not in the diff)

${specs}

</details>

${output}🤖 Generated with [Claude Code](https://claude.com/claude-code)
`;
}

export function syncStatus(prState: string): TaskStatus | null {
  if (prState === "MERGED") return "merged";
  if (prState === "CLOSED") return "closed";
  return null;
}

export class ShipRefused extends Error {
  table: string;
  constructor(message: string, table = "") {
    super(message);
    this.table = table;
  }
}

async function gh(cwd: string, ...args: string[]): Promise<string> {
  const r = await run("gh", args, cwd);
  if (r.code !== 0) throw new Error(`gh ${args.slice(0, 2).join(" ")} failed: ${r.out.trim()}`);
  return r.out.trim();
}

export function ticketOf(texts: string[]): string | null {
  for (const t of texts) {
    const m = t.match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
    if (m) return m[1];
  }
  return null;
}

const gitEnv = { GIT_AUTHOR_NAME: "awb", GIT_AUTHOR_EMAIL: "awb@localhost", GIT_COMMITTER_NAME: "awb", GIT_COMMITTER_EMAIL: "awb@localhost" };
const gitOut = (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true, env: { ...process.env, ...gitEnv, ...env } }).trim();

export function screenshotsCommit(worktree: string, files: { path: string; name: string }[], message: string): string {
  const gitDir = gitOut(worktree, ["rev-parse", "--absolute-git-dir"]);
  const env = { GIT_INDEX_FILE: join(gitDir, `awb-shots-index-${process.pid}`) };
  try {
    gitOut(worktree, ["read-tree", "HEAD"], env);
    for (const f of files) {
      const blob = gitOut(worktree, ["hash-object", "-w", f.path]);
      gitOut(worktree, ["update-index", "--add", "--cacheinfo", `100644,${blob},${f.name}`], env);
    }
    const tree = gitOut(worktree, ["write-tree"], env);
    return gitOut(worktree, ["commit-tree", tree, "-m", message]);
  } finally {
    rmSync(env.GIT_INDEX_FILE, { force: true });
  }
}

export async function runChecks(worktree: string, runMdText: string, files: string[], log: (l: string) => void): Promise<Check[]> {
  const cmds = parseChecks(runMdText);
  const out: Check[] = [];
  for (const cmd of cmds) {
    const filled = cmd.replaceAll("{files}", files.join(" "));
    log(`check: ${filled}`);
    const r = await run("sh", ["-c", filled], worktree);
    out.push({ cmd: filled, code: r.code, out: r.out });
  }
  return out;
}

const changesOf = (worktree: string, base: string) =>
  execFileSync("git", ["diff", "--name-status", `origin/${base}...HEAD`], { cwd: worktree, encoding: "utf8", windowsHide: true })
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [st, ...f] = l.split("\t");
      return { status: st[0], path: f.at(-1)!, label: `- \`${f.at(-1)}\` (${{ A: "added", D: "deleted", M: "changed" }[st[0]] ?? "changed"})` };
    });

export function tradeoffsOf(worktree: string, base: string, files: { status: string; path: string }[]): string[] {
  const diff = execFileSync("git", ["diff", `origin/${base}...HEAD`], { cwd: worktree, encoding: "utf8", maxBuffer: 20 * 1024 * 1024, windowsHide: true });
  const out: string[] = [];
  const deps = diff.match(/^\+(?:"[^"]+"|[^\s:]+):\s*"[^"]+"/gm) ?? [];
  for (const f of files.filter((f) => /(^|\/)package\.json$/.test(f.path) && f.status !== "D")) {
    const text = readFileSync(join(worktree, f.path), "utf8");
    const depsBlock = text.match(/"dependencies"\s*:\s*\{([^}]*)\}/);
    const old = f.status === "A" ? "" : execFileSync("git", ["show", `origin/${base}:${f.path}`], { cwd: worktree, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    const oldDeps = old.match(/"dependencies"\s*:\s*\{([^}]*)\}/)?.[1] ?? "";
    for (const m of (depsBlock?.[1] ?? "").matchAll(/"([^"]+)"\s*:/g)) {
      if (!oldDeps.includes(`"${m[1]}"`)) out.push(`New dependency \`${m[1]}\` in \`${f.path}\`.`);
    }
  }
  const exportsAdded = diff.split("\n").filter((l) => /^\+export\s/.test(l)).length;
  if (exportsAdded) out.push(`${exportsAdded} new export${exportsAdded === 1 ? "" : "s"} in the changed files.`);
  if (deps.length && !out.length) out.push("The diff adds lines that look like dependencies. Check them.");
  return out;
}

function ownersOf(worktree: string, files: string[]): string[] {
  const file = join(worktree, ".github", "CODEOWNERS");
  if (!existsSync(file)) return [];
  const rules = readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/))
    .filter((p) => p.length > 1);
  const owners = new Set<string>();
  for (const f of files) {
    const hit = rules.filter(([pattern]) => new RegExp("^" + pattern.replaceAll("*", "[^/]*").replace(/^\.\//, "")).test(f)).at(-1);
    for (const o of hit?.slice(1) ?? []) owners.add(o);
  }
  return [...owners];
}

export type ShipResult = { url: string; number: number; gate: GateResult; table: string };

export async function ship(task: Task, worktree: string, runMdText: string, log: (l: string) => void, stackTasks: Task[] = [], output: string | null = null, changesText: string | null = null): Promise<ShipResult> {
  if (!task.branch || !task.base) throw new ShipRefused(`task ${task.id} has no branch or base`);
  if (!task.context.trim() || !task.description.trim()) throw new ShipRefused("the task has no context or description: run awb stack set again with both fields");
  if (!existsSync(task.folder)) throw new ShipRefused("no proof yet: run awb prove first");
  const folder = realpathSync(task.folder);

  const gate = gateFromDisk(task.claims, folder, worktree);
  const table = claimTable(gate);
  if (!gate.pass) throw new ShipRefused("the gate fails; fix the code, commit, and run awb prove", table);
  log(`gate: PASS at ${gate.head.slice(0, 10)}`);

  const tests = join(folder, "proof-tests");
  const specs = readdirSync(tests)
    .filter((f) => (/\.spec\.(ts|js)$/.test(f) && f !== "seed.spec.ts") || testFileClaim(f))
    .sort()
    .map((name) => ({ name, text: readFileSync(join(tests, name), "utf8") }));
  const hasBrowser = task.claims.some((c) => c.proof !== "test");
  const hasTest = task.claims.some((c) => c.proof === "test");
  const testsLine = [hasBrowser && "`playwright test`", hasTest && `\`${parseTest(runMdText)}\``].filter(Boolean).join(" and ");
  await run("git", ["fetch", "-q", "origin", `+refs/heads/${task.base}:refs/remotes/origin/${task.base}`], worktree);
  const changed = changesOf(worktree, task.base);
  const changes = changesText?.trim() || changed.map((c) => c.label).join("\n") || "- no file changes";
  const reportFile = join(folder, "proof", "report.json");
  const report = existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, "utf8")) : { suites: [] };
  const specsCount = (s: any): number => (s.specs ?? []).length + (s.suites ?? []).reduce((n: number, x: any) => n + specsCount(x), 0);
  const counts = { suites: (report.suites ?? []).reduce((n: number, s: any) => n + specsCount(s), 0), tests: gate.rows.reduce((n, r) => n + r.tests, 0) };
  const shotsFile = join(folder, "proof", "shots.json");
  const shots: Record<string, Shot> = existsSync(shotsFile) ? JSON.parse(readFileSync(shotsFile, "utf8")) : {};
  const ticket = ticketOf([task.title, task.context, task.description]);
  const tradeoffs = tradeoffsOf(worktree, task.base, changed);
  const owners = ownersOf(worktree, changed.filter((c) => c.status !== "D").map((c) => c.path));
  const checks = await runChecks(worktree, runMdText, changed.map((c) => c.path), log);
  const badCheck = checks.find((c) => c.code !== 0);
  if (badCheck) throw new ShipRefused(`the repo check \`${badCheck.cmd}\` failed`, `${badCheck.out.trim()}\n\n${table}`);
  const title = ticket && !task.title.includes(ticket) ? `${ticket} ${task.title}` : task.title;
  const body = (shotUrls: Record<string, Shot>, number: number | null = null) =>
    prBody({
      title, ticket, context: task.context, description: task.description, output, changes, claims: task.claims, gate, tests: testsLine, specs,
      shots: shotUrls, checks, counts, baseRan: existsSync(join(folder, "proof", "base-report.json")) || existsSync(join(folder, "proof", "base-junit.xml")), tradeoffs, owners,
      stack: stackTasks.map((t) => ({ title: t.title, pr: t.id === task.id ? number : t.pr_number, current: t.id === task.id })),
    });

  const secrets = findSecrets([...specs, { name: "the PR body", text: body({}) }]);
  if (secrets.length) throw new ShipRefused(`secret scan: ${secrets.join("; ")}`, table);

  log(`push: ${task.branch}`);
  const push = await run("git", ["push", "-u", "origin", task.branch], worktree);
  if (push.code !== 0) throw new Error(`git push failed: ${push.out.trim()}`);

  const open = await run("gh", ["pr", "view", task.branch, "--json", "number,url,state"], worktree);
  let pr: { number: number; url: string } | null = null;
  if (open.code === 0) {
    const v = JSON.parse(open.out);
    if (v.state === "OPEN") pr = v;
  }
  if (!pr) {
    const bodyFile = join(folder, "proof", "pr-body.md");
    writeFileSync(bodyFile, body({}));
    const url = await gh(worktree, "pr", "create", "--draft", "--base", task.base, "--head", task.branch, "--title", title, "--body-file", bodyFile);
    pr = JSON.parse(await gh(worktree, "pr", "view", url.split("\n").at(-1)!, "--json", "number,url"));
    log(`draft PR: ${pr!.url}`);
  } else log(`draft PR exists: ${pr.url}`);

  const shotUrls = await uploadScreenshots(worktree, shots, pr!.number, log);
  const bodyFile = join(folder, "proof", "pr-body.md");
  writeFileSync(bodyFile, body(shotUrls, pr!.number));
  await gh(worktree, "pr", "edit", String(pr!.number), "--body-file", bodyFile);
  return { url: pr!.url, number: pr!.number, gate, table };
}

async function uploadScreenshots(worktree: string, shots: Record<string, Shot>, pr: number, log: (l: string) => void): Promise<Record<string, Shot>> {
  const wanted = Object.entries(shots).flatMap(([id, s]) => [
    ...(s.base ? [{ id, kind: "base" as const, path: s.base }] : []),
    ...(s.head ? [{ id, kind: "head" as const, path: s.head }] : []),
  ]).filter((s) => existsSync(s.path));
  if (!wanted.length) return shots;
  const files = wanted.map((s) => ({ path: s.path, name: `${s.id}-${s.kind}.png` }));
  const sha = screenshotsCommit(worktree, files, `awb proof screenshots for PR #${pr}`);
  const ref = `refs/heads/awb-shots-${pr}`;
  log(`push: ${files.length} screenshots to ${ref}`);
  const r = await run("git", ["push", "-q", "-f", "origin", `${sha}:${ref}`], worktree);
  if (r.code !== 0) throw new Error(`git push of the screenshots failed: ${r.out.trim()}`);
  const repo = JSON.parse(await gh(worktree, "repo", "view", "--json", "nameWithOwner")).nameWithOwner as string;
  const url = (name: string) => `https://raw.githubusercontent.com/${repo}/${sha}/${name}`;
  const out: Record<string, Shot> = { ...shots };
  for (const s of wanted) out[s.id] = { ...out[s.id], [s.kind]: url(`${s.id}-${s.kind}.png`) };
  return out;
}
