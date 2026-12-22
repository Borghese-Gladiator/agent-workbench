import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { claimTable, type Claim, type GateResult } from "./gate.ts";
import { gateFromDisk, PROOF_DIR, run, testFileClaim } from "./prove.ts";
import { fillTest, parseChecks, parseTest } from "./run-md.ts";
import { SECRETS } from "./log.ts";
import type { Task, TaskStatus } from "./stacks.ts";

export function findSecrets(files: { name: string; text: string }[]): string[] {
  return files.flatMap((f) => SECRETS.filter(([, re]) => re.test(f.text)).map(([kind]) => `${kind} in ${f.name}`));
}

export type Check = { cmd: string; code: number; out: string };
export type Shot = { base?: string; head?: string };
export type StateShot = { state: string; path: string };

export function stateShots(screens: string, claims: Claim[]): Record<string, StateShot[]> {
  if (!existsSync(screens)) return {};
  const files = readdirSync(screens).sort();
  const out: Record<string, StateShot[]> = {};
  for (const c of claims) {
    const re = new RegExp(`^${c.id}-(.+)\\.png$`, "i");
    const list = files.flatMap((f) => {
      const m = f.match(re);
      return m ? [{ state: m[1].replaceAll(/[-_]+/g, " "), path: join(screens, f) }] : [];
    });
    if (list.length) out[c.id] = list;
  }
  return out;
}

export type BodyInput = {
  title: string;
  ticket?: string | null;
  context: string;
  description: string;
  output?: string | null;
  changes: string;
  claims: Claim[];
  gate: GateResult;
  runs?: Run[];
  shots?: Record<string, Shot>;
  states?: Record<string, StateShot[]>;
  checks?: Check[];
  baseRan?: boolean;
  tradeoffs?: string[];
  owners?: string[];
  gaps?: string[];
  notes?: string;
  repo?: string;
  stack?: { title: string; pr: number | null; current: boolean }[];
};

export type Run = { claim: string; cmd: string; out: string };

const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");
const fence = (s: string) => `\`\`\`\`\n${s.trimEnd()}\n\`\`\`\``;

function strategy(b: BodyInput): string {
  return b.baseRan
    ? "Each check below fails on the base branch (old behavior) and passes on this branch."
    : "Each check below passes on this branch.";
}

const passed = (b: BodyInput) => b.claims.filter((c) => b.gate.rows.find((r) => r.id === c.id)?.status === "PASS");

function testPlan(b: BodyInput): string {
  const ok = new Set(passed(b).map((c) => c.id));
  const runs = (b.runs ?? []).filter((r) => ok.has(r.claim)).slice(0, 3);
  const shown = runs.map((r) => {
    const c = b.claims.find((c) => c.id === r.claim)!;
    return `**${c.short ?? c.text}**\n\n${fence(r.cmd)}\n\n${fence(r.out || "(no output)")}`;
  });
  const rest = ok.size - runs.length;
  if (rest > 0) shown.push(`${rest} more check${rest === 1 ? "" : "s"} pass${rest === 1 ? "es" : ""} in the same run.`);
  return `${strategy(b)}\n\n${shown.join("\n\n")}`;
}

type Box = { text: string; proof: (b: BodyInput) => string | null };
const check = (re: RegExp) => (b: BodyInput) => {
  const k = (b.checks ?? []).find((k) => k.code === 0 && re.test(k.cmd));
  return k ? `\`${k.cmd}\` passed` : null;
};
const claimsPass = (kind: "test" | "browser") => (b: BodyInput) => {
  const n = passed(b).filter((c) => (c.proof === "test") === (kind === "test")).length;
  return n ? `${n} ${kind === "test" ? "repo test" : "browser"} proof${n === 1 ? "" : "s"} pass` : null;
};
const never = () => null;
const LINT = /lint|ruff|flake8|eslint/;
const TYPES = /tsc|mypy|pyright|check-types|pants check/;
const FORMAT = /format|prettier|black/;

export const CHECKLISTS: Record<string, Box[]> = {
  backend: [
    { text: "Tests cover the changed behavior", proof: claimsPass("test") },
    { text: "Lint passes", proof: check(LINT) },
    { text: "Type check passes", proof: check(TYPES) },
    { text: "Each caller of a changed shared method is listed in Reviewer notes", proof: never },
    { text: "Migrations and data changes are safe to deploy and roll back", proof: never },
    { text: "Logs and metrics show the change after deploy", proof: never },
  ],
  frontend: [
    { text: "The UI change is proven in a browser", proof: claimsPass("browser") },
    { text: "Unit tests cover the changed behavior", proof: claimsPass("test") },
    { text: "Lint passes", proof: check(LINT) },
    { text: "Type check passes", proof: check(TYPES) },
    { text: "Format is clean", proof: check(FORMAT) },
    { text: "New text is translated", proof: never },
    { text: "Keyboard and screen reader use work", proof: never },
  ],
  monorepo: [
    { text: "Tests cover the changed behavior", proof: claimsPass("test") },
    { text: "Lint passes", proof: check(LINT) },
    { text: "Type check passes", proof: check(TYPES) },
    { text: "BUILD files and dependencies are updated", proof: never },
    { text: "Each package that uses a changed shared module is listed in Reviewer notes", proof: never },
  ],
  generic: [
    { text: "Tests cover the changed behavior", proof: (b) => claimsPass("test")(b) ?? claimsPass("browser")(b) },
    { text: "Lint passes", proof: check(LINT) },
    { text: "Type check passes", proof: check(TYPES) },
    { text: "Docs are updated", proof: never },
  ],
};

const KINDS: Record<string, string> = { app: "backend", fender: "frontend", "k-repo": "monorepo" };
export const repoKind = (repo = "") => KINDS[repo] ?? "generic";

function checklist(b: BodyInput): string[] {
  const lines = CHECKLISTS[repoKind(b.repo)].map((box) => {
    const p = box.proof(b);
    return p ? `- [x] ${box.text} (${p})` : `- [ ] ${box.text}`;
  });
  for (const k of (b.checks ?? []).filter((k) => k.code !== 0)) lines.push(`- [ ] \`${k.cmd}\` failed: ${k.out.split("\n").find(Boolean) ?? `exit ${k.code}`}`);
  for (const c of b.claims.filter((c) => c.proof !== "test" && !b.shots?.[c.id] && !b.states?.[c.id])) lines.push(`- [ ] "${c.short ?? c.text}" has no screenshot. Play its video in the awb UI.`);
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

function stateTable(claims: Claim[], states: Record<string, StateShot[]>): string {
  const parts = claims.filter((c) => states[c.id]?.length).map((c) => {
    const list = states[c.id];
    return `**${c.id}: ${cell(c.short ?? c.text)}**

| ${list.map((s) => cell(s.state)).join(" | ")} |
| ${list.map(() => "---").join(" | ")} |
| ${list.map((s) => `![${cell(s.state)}](${s.path})`).join(" | ")} |`;
  });
  return parts.length ? `## States\n\n${parts.join("\n\n")}\n\n` : "";
}

export function prBody(b: BodyInput): string {
  const order = (b.stack ?? []).map((t, i) => `| ${i + 1} | ${t.pr ? `#${t.pr}` : "not shipped"}${t.current ? " (this PR)" : ""} | ${cell(t.title)} |`);
  const mergeOrder = order.length > 1
    ? `<details open><summary><b>PR Merge Order</b></summary>

| # | PR | What it does |
| --- | --- | --- |
${order.join("\n")}

</details>

`
    : "";
  const notes = [
    ...(b.tradeoffs ?? []).map((t) => `- ${t}`),
    ...((b.owners ?? []).length ? [`- Needs approval from ${b.owners!.join(", ")}.`] : []),
    ...(b.notes?.trim() ? [`\n${b.notes.trim()}`] : []),
  ];
  const works = passed(b).map((c) => `- ${c.short ?? c.text}`);
  const failed = b.claims.filter((c) => !passed(b).includes(c)).map((c) => `- ${c.short ?? c.text} (not proven)`);
  const gaps = [...failed, ...(b.gaps ?? []).map((g) => `- ${g}`)];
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

${mergeOrder}## What works

${works.join("\n") || "- Nothing is proven yet."}

## What does not work

${gaps.join("\n") || "- No known gaps."}

## Test Plan

${testPlan(b)}

${shotTable(b.shots ?? {})}${stateTable(b.claims, b.states ?? {})}${notes.length ? `## Reviewer notes\n\n${notes.join("\n")}\n\n` : ""}## Checklist

${checklist(b).join("\n")}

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

export type ShipResult = { url: string; number: number; gate: GateResult; table: string; body: string };

export function runsOf(claims: Claim[], files: string[], folder: string, runMdText: string): Run[] {
  const read = (f: string) => (existsSync(join(folder, "proof", f)) ? readFileSync(join(folder, "proof", f), "utf8").split("\n") : []);
  const testLog = read("test.log");
  const pwLog = read("run.log");
  const summary = testLog.filter((l) => /\b\d+ (passed|failed)\b/.test(l)).at(-1);
  return claims.flatMap((c) => {
    const file = files.find((f) => (testFileClaim(f) ?? f.match(/^(c\d+)\.spec\./i)?.[1]?.toUpperCase()) === c.id);
    if (!file) return [];
    if (c.proof === "test") {
      const cmd = fillTest(parseTest(runMdText), [`${PROOF_DIR}/${file}`], "junit.xml");
      const out = [...testLog.filter((l) => l.includes(file)), ...(summary ? [summary] : [])].join("\n");
      return [{ claim: c.id, cmd, out }];
    }
    return [{ claim: c.id, cmd: `npx playwright test ${file}`, out: pwLog.filter((l) => l.includes(file)).map((l) => l.replace(/\bC\d+:\s*/g, "")).join("\n") }];
  });
}

export async function ship(task: Task, worktree: string, runMdText: string, log: (l: string) => void, stackTasks: Task[] = [], output: string | null = null, changesText: string | null = null, repo = ""): Promise<ShipResult> {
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
  const runs = runsOf(task.claims, specs.map((s) => s.name), folder, runMdText);
  await run("git", ["fetch", "-q", "origin", `+refs/heads/${task.base}:refs/remotes/origin/${task.base}`], worktree);
  const changed = changesOf(worktree, task.base);
  const changes = changesText?.trim() || changed.map((c) => c.label).join("\n") || "- no file changes";
  const shotsFile = join(folder, "proof", "shots.json");
  const shots: Record<string, Shot> = existsSync(shotsFile) ? JSON.parse(readFileSync(shotsFile, "utf8")) : {};
  const ticket = ticketOf([task.title, task.branch.toUpperCase(), task.context, task.description]);
  const tradeoffs = tradeoffsOf(worktree, task.base, changed);
  const owners = ownersOf(worktree, changed.filter((c) => c.status !== "D").map((c) => c.path));
  const checks = await runChecks(worktree, runMdText, changed.map((c) => c.path), log);
  const badCheck = checks.find((c) => c.code !== 0);
  if (badCheck) throw new ShipRefused(`the repo check \`${badCheck.cmd}\` failed`, `${badCheck.out.trim()}\n\n${table}`);
  const title = ticket && !task.title.includes(ticket) ? `${ticket} ${task.title}` : task.title;
  const states = stateShots(join(folder, "proof", "screens"), task.claims);
  const body = (shotUrls: Record<string, Shot>, number: number | null = null, stateUrls: Record<string, StateShot[]> = {}) =>
    prBody({
      title, ticket, context: task.context, description: task.description, output, changes, claims: task.claims, gate, runs,
      gaps: task.gaps, notes: task.notes, repo,
      shots: shotUrls, states: stateUrls, checks, baseRan: existsSync(join(folder, "proof", "base-report.json")) || existsSync(join(folder, "proof", "base-junit.xml")), tradeoffs, owners,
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

  const up = await uploadScreenshots(worktree, shots, states, pr!.number, log);
  const bodyFile = join(folder, "proof", "pr-body.md");
  const finalBody = body(up.shots, pr!.number, up.states);
  writeFileSync(bodyFile, finalBody);
  await gh(worktree, "pr", "edit", String(pr!.number), "--body-file", bodyFile);
  return { url: pr!.url, number: pr!.number, gate, table, body: finalBody };
}

async function uploadScreenshots(worktree: string, shots: Record<string, Shot>, states: Record<string, StateShot[]>, pr: number, log: (l: string) => void): Promise<{ shots: Record<string, Shot>; states: Record<string, StateShot[]> }> {
  const wanted = Object.entries(shots).flatMap(([id, s]) => [
    ...(s.base ? [{ id, kind: "base" as const, path: s.base }] : []),
    ...(s.head ? [{ id, kind: "head" as const, path: s.head }] : []),
  ]).filter((s) => existsSync(s.path));
  const stateFiles = Object.values(states).flat().map((s) => ({ path: s.path, name: `states/${basename(s.path)}` }));
  if (!wanted.length && !stateFiles.length) return { shots, states };
  const files = [...wanted.map((s) => ({ path: s.path, name: `${s.id}-${s.kind}.png` })), ...stateFiles];
  const sha = screenshotsCommit(worktree, files, `awb proof screenshots for PR #${pr}`);
  const ref = `refs/heads/awb-shots-${pr}`;
  log(`push: ${files.length} screenshots to ${ref}`);
  const r = await run("git", ["push", "-q", "-f", "origin", `${sha}:${ref}`], worktree);
  if (r.code !== 0) throw new Error(`git push of the screenshots failed: ${r.out.trim()}`);
  const repo = JSON.parse(await gh(worktree, "repo", "view", "--json", "nameWithOwner")).nameWithOwner as string;
  const url = (name: string) => `https://raw.githubusercontent.com/${repo}/${sha}/${name}`;
  const out: Record<string, Shot> = { ...shots };
  for (const s of wanted) out[s.id] = { ...out[s.id], [s.kind]: url(`${s.id}-${s.kind}.png`) };
  const stateUrls = Object.fromEntries(Object.entries(states).map(([id, list]) => [id, list.map((s) => ({ state: s.state, path: url(`states/${basename(s.path)}`) }))]));
  return { shots: out, states: stateUrls };
}
