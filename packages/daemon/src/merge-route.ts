import { run } from "./process.ts";
import { StackError, type Stacks } from "./stacks.ts";

export type Gh = (args: string[], cwd: string) => Promise<{ code: number; out: string }>;
const realGh: Gh = (args, cwd) => run("gh", args, cwd);

export type MergeState = { can: boolean; draft: boolean; reason: string | null };

type Check = { __typename?: string; name?: string; context?: string; status?: string; conclusion?: string | null; state?: string };
type PrView = { state: string; isDraft: boolean; mergeable: string; mergeStateStatus: string; reviewDecision: string | null; statusCheckRollup: Check[] | null };

const FAILED = ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"];
const FIELDS = "state,isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup";

export function mergeReason(pr: PrView): string | null {
  if (pr.state !== "OPEN") return `the PR is ${pr.state.toLowerCase()}`;
  const checks = pr.statusCheckRollup ?? [];
  const nameOf = (c: Check) => c.name ?? c.context ?? "unnamed";
  const failed = checks.filter((c) => FAILED.includes(c.conclusion ?? c.state ?? ""));
  if (failed.length) return `the check ${failed.map(nameOf).join(", ")} failed`;
  const pending = checks.filter((c) => (c.__typename === "StatusContext" ? ["PENDING", "EXPECTED"].includes(c.state ?? "") : c.status !== "COMPLETED"));
  if (pending.length) return `the check ${pending.map(nameOf).join(", ")} still runs`;
  if (pr.mergeable === "CONFLICTING") return "the PR has merge conflicts with its base";
  if (pr.reviewDecision === "CHANGES_REQUESTED") return "a reviewer requested changes";
  if (pr.reviewDecision === "REVIEW_REQUIRED") return "the PR needs an approving review";
  if (pr.mergeable === "UNKNOWN" || pr.mergeStateStatus === "UNKNOWN") return "GitHub did not compute the merge state yet; try again";
  if (pr.mergeStateStatus === "BEHIND") return "the branch is behind its base";
  if (pr.mergeStateStatus === "BLOCKED") return "a branch protection rule blocks the merge";
  return null;
}

function shippedTask(stacks: Stacks, id: string) {
  const t = stacks.find(id);
  if (!t) throw new StackError(`no task ${id}`, 404);
  if (!t.pr_number) throw new StackError(`task ${t.id} has no PR`);
  if (t.status !== "done") throw new StackError(`task ${t.id} is ${t.status}; only a done task with an open PR can merge`);
  return { t, cwd: stacks.get(t.stack_id)!.repo, pr: String(t.pr_number) };
}

async function gh(f: Gh, cwd: string, args: string[]): Promise<string> {
  const r = await f(args, cwd);
  if (r.code !== 0) throw new StackError(`gh ${args.slice(0, 2).join(" ")} failed: ${r.out.trim()}`, 502);
  return r.out;
}

export async function mergeState(stacks: Stacks, id: string, f: Gh = realGh): Promise<MergeState> {
  const { cwd, pr } = shippedTask(stacks, id);
  const view = JSON.parse(await gh(f, cwd, ["pr", "view", pr, "--json", FIELDS])) as PrView;
  const reason = mergeReason(view);
  return { can: !reason, draft: view.isDraft, reason };
}

export async function mergeTask(stacks: Stacks, id: string, f: Gh = realGh): Promise<{ merged: true } | { merged: false; reason: string }> {
  const { t, cwd, pr } = shippedTask(stacks, id);
  const state = await mergeState(stacks, id, f);
  if (!state.can) return { merged: false, reason: state.reason! };
  if (state.draft) await gh(f, cwd, ["pr", "ready", pr]);
  await gh(f, cwd, ["pr", "merge", pr, "--merge"]);
  stacks.setStatus(t.id, "merged");
  return { merged: true };
}
