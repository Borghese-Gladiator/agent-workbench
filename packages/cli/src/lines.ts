export type RunRow = { id: string; state: string; current: string | null; reason: string | null };

export const short = (id: string) => id.slice(0, 8);

type StackRow = { id: string; version: number; tasks: { id: string; status: string; branch: string | null; title: string; claims: unknown[] }[] };

export function stackSetLines(r: { stack: StackRow; changes: Record<string, string[]> }): string[] {
  const { stack, changes } = r;
  const taskLines = stack.tasks.map((t) => `task ${t.id}  ${t.status}  ${t.branch}  ${t.title} (${t.claims.length} claims)`);
  const lines = stack.tasks.length === 1 ? taskLines : [`stack ${stack.id} version ${stack.version}`, ...taskLines.map((l) => "  " + l)];
  for (const k of ["added", "removed", "changed", "moved"]) if (changes[k]?.length) lines.push(`  ${k}: ${changes[k].join(", ")}`);
  return lines;
}

export function runLine(r: RunRow): string {
  const head = `run ${short(r.id)}${r.current ? ` task ${short(r.current)}` : ""}`;
  const line = `${head}: ${r.state}${r.reason ? ` (${r.reason})` : ""}`;
  return r.state === "stopped" && r.current ? `${line}\nto retry it: awb retry ${short(r.current)} --wait` : line;
}
