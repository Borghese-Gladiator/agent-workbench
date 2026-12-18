import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Claim } from "../../daemon/src/gate.ts";
import type { Stacks } from "../../daemon/src/stacks.ts";
import { api, ensureDaemon } from "./home.ts";

export type EvalTask = { id: string; repo: string; base: string; title: string; context: string; description: string; claims: Claim[] };
export type EvalSet = { tasks: EvalTask[] };
export type TaskScore = { claims: number; passed: number; gate: boolean; minutes: number; usd: number };
export type Score = {
  label: string;
  tasks: (TaskScore & { id: string; title: string })[];
  totals: { claims: number; passed: number; gates: number; minutes: number; usd: number };
};
export type EvalRunner = (task: EvalTask, label: string, index: number) => Promise<TaskScore>;
export type BaseOf = (repo: string, head: string, base: string) => string;

export const MIN_TASKS = 5;
export const MAX_TASKS = 10;
export const MAX_CLAIMS = 6;

const git = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim();

export const gitBaseOf: BaseOf = (repo, head, base) => {
  const ref = [`origin/${base}`, base].find((r) => {
    try {
      return !!git(repo, ["rev-parse", "--verify", "-q", r]);
    } catch {
      return false;
    }
  });
  if (!ref) return base;
  try {
    const merge = git(repo, ["rev-list", "--first-parent", "--ancestry-path", `${head}..${ref}`]).split("\n").filter(Boolean).at(-1);
    return merge ? git(repo, ["rev-parse", `${merge}^1`]) : git(repo, ["merge-base", head, ref]);
  } catch {
    return base;
  }
};

export function pickSet(stacks: Stacks, baseOf: BaseOf = gitBaseOf): EvalSet {
  const picked = stacks
    .list({ status: ["done", "merged"] })
    .filter((t) => t.pr_url && t.claims.length > 0 && t.claims.length <= MAX_CLAIMS && t.base)
    .sort((a, b) => a.claims.length - b.claims.length || b.created_at.localeCompare(a.created_at))
    .slice(0, MAX_TASKS);
  if (picked.length < MIN_TASKS) throw new Error(`the store has ${picked.length} small done or merged tasks with a PR; eval needs ${MIN_TASKS}`);
  return {
    tasks: picked.map((t) => {
      const head = stacks.history(t.id).flatMap((a) => a.gates).at(-1)?.commit_sha ?? t.branch ?? t.base!;
      return { id: t.id, repo: t.repo, base: baseOf(t.repo, head, t.base!), title: t.title, context: t.context, description: t.description, claims: t.claims };
    }),
  };
}

export const setFile = (root: string) => join(root, "evals", "set.json");
export const scoreFile = (root: string, label: string) => (label.endsWith(".json") ? label : join(root, "evals", "runs", `${label}.json`));

const writeJson = (file: string, v: unknown) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(v, null, 2) + "\n");
};

export function writeSet(root: string, set: EvalSet): string {
  writeJson(setFile(root), set);
  return setFile(root);
}

export async function runSet(root: string, label: string, runner: EvalRunner): Promise<Score> {
  if (!/^[\w.-]+$/.test(label)) throw new Error(`bad label ${label}: use letters, digits, dot, dash or underscore`);
  const set = JSON.parse(readFileSync(setFile(root), "utf8")) as EvalSet;
  const tasks: Score["tasks"] = [];
  for (const [i, t] of set.tasks.entries()) tasks.push({ id: t.id, title: t.title, ...(await runner(t, label, i)) });
  const sum = (f: (t: TaskScore) => number) => tasks.reduce((n, t) => n + f(t), 0);
  const score: Score = {
    label,
    tasks,
    totals: { claims: sum((t) => t.claims), passed: sum((t) => t.passed), gates: sum((t) => (t.gate ? 1 : 0)), minutes: sum((t) => t.minutes), usd: sum((t) => t.usd) },
  };
  writeJson(scoreFile(root, label), score);
  return score;
}

export function compareScores(a: Score, b: Score): string[] {
  const rows: [string, number, number, number][] = [
    ["claims passed", a.totals.passed, b.totals.passed, 0],
    ["claims", a.totals.claims, b.totals.claims, 0],
    ["gates passed", a.totals.gates, b.totals.gates, 0],
    ["minutes", a.totals.minutes, b.totals.minutes, 1],
    ["cost USD", a.totals.usd, b.totals.usd, 2],
  ];
  return [
    `${"".padEnd(14)} ${a.label.padStart(10)} ${b.label.padStart(10)} ${"change".padStart(10)}`,
    ...rows.map(([name, x, y, digits]) => {
      const d = y - x;
      return `${name.padEnd(14)} ${x.toFixed(digits).padStart(10)} ${y.toFixed(digits).padStart(10)} ${`${d >= 0 ? "+" : ""}${d.toFixed(digits)}`.padStart(10)}`;
    }),
  ];
}

export function daemonRunner(home: string): EvalRunner {
  return async (t, label, i) => {
    const d = await ensureDaemon(home);
    const start = Date.now();
    const branch = `awb/eval-${label}-${i + 1}-${start.toString(36)}`;
    const { stack } = await api(d, "/api/stacks", { repo: t.repo, branch, base: t.base, tasks: [{ title: t.title, context: t.context, description: t.description, claims: t.claims }] });
    let r = await api(d, "/api/run", { id: stack.id });
    while (r.state === "running") {
      await new Promise((ok) => setTimeout(ok, 5000));
      r = await api(d, `/api/runs/${r.id}`);
    }
    const task = await api(d, `/api/tasks/${stack.tasks[0].id}`);
    const gate = task.attempts.flatMap((a: any) => a.gates).at(-1);
    const ids = new Set(t.claims.map((c) => c.id));
    const passed = gate ? gate.result.rows.filter((x: any) => ids.has(x.id) && x.status === "PASS").length : 0;
    return { claims: t.claims.length, passed, gate: !!gate?.pass, minutes: (Date.now() - start) / 60_000, usd: task.cost_usd ?? 0 };
  };
}
