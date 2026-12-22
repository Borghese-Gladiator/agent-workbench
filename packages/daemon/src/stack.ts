import { spawnSync } from "node:child_process";
import { sectionOf } from "./run-md.ts";

export type Check = { name: string; ok: boolean; detail: string; fix?: string };

type StackItem = { kind: "http" | "containers"; name: string; target: string; fix?: string };

export function parseStack(text: string): StackItem[] {
  const items: StackItem[] = [];
  for (const line of (sectionOf(text, "stack") ?? "").split("\n")) {
    const m = line.match(/^(http|containers|fix):\s*(.+?)\s*$/);
    if (!m) continue;
    if (m[1] === "fix") {
      if (items.length) items[items.length - 1].fix = m[2];
    } else if (m[1] === "http") {
      const [name, url] = m[2].split(/\s+/);
      items.push({ kind: "http", name, target: url });
    } else items.push({ kind: "containers", name: "containers", target: m[2] });
  }
  return items;
}

async function httpCheck(name: string, url: string, fix?: string): Promise<Check> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "manual" });
    return r.status < 500 ? { name, ok: true, detail: `${url} answered ${r.status}` } : { name, ok: false, detail: `${url} answered ${r.status}`, fix };
  } catch (err) {
    return { name, ok: false, detail: `no answer on ${url}: ${(err as Error).message}`, fix };
  }
}

export function containerChecks(output: string, fix?: string): Check[] {
  const text = output.trim();
  if (!text) return [{ name: "containers", ok: false, detail: "no container of the stack exists", fix }];
  const rows: any[] = text.startsWith("[") ? JSON.parse(text) : text.split("\n").map((l) => JSON.parse(l));
  return rows.map((c) => {
    const name = c.Name || c.Service;
    const health = c.Health || "";
    const ok = (c.State === "running" && (health === "" || health === "healthy")) || (c.State === "exited" && c.ExitCode === 0);
    const detail = c.State === "exited" ? `exited ${c.ExitCode}` : health ? `${c.State}, ${health}` : c.State;
    return { name, ok, detail, fix: ok ? undefined : fix };
  });
}

export async function stackChecks(text: string): Promise<Check[]> {
  const checks: Check[] = [];
  for (const item of parseStack(text)) {
    if (item.kind === "http") {
      checks.push(await httpCheck(item.name, item.target, item.fix));
      continue;
    }
    const r = spawnSync(item.target, { shell: true, encoding: "utf8", timeout: 20_000, windowsHide: true });
    if (r.error || r.status !== 0) {
      checks.push({ name: "docker", ok: false, detail: `${item.target}: ${r.error?.message ?? (r.stderr || `exit ${r.status}`).trim().slice(0, 200)}`, fix: "start Docker Desktop" });
      continue;
    }
    try {
      checks.push(...containerChecks(r.stdout, item.fix));
    } catch {
      checks.push({ name: "containers", ok: false, detail: `${item.target} printed no JSON`, fix: item.fix });
    }
  }
  return checks;
}

export const stackFailure = (checks: Check[]): string | null => {
  const bad = checks.filter((c) => !c.ok);
  return bad.length ? `the local stack is not ready: ${bad.map((c) => `${c.name} ${c.detail}${c.fix ? ` (fix: ${c.fix})` : ""}`).join("; ")}` : null;
};
