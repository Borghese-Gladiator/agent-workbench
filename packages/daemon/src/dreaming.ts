import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import type { Exec, Job } from "./schedule.ts";
import { homeDir } from "./paths.ts";

export const DREAMING_DAY = 5;
const WEEK_MS = 7 * 24 * 3600_000;
const MAX_CHARS = 200_000;

export type Change = { path: string; before: string; after: string; why: string };
export type Proposal = { skill: string; text: string; why: string };
export type DreamResult = { sessions: number; changes: Change[]; proposals: Proposal[]; skipped: { path: string; why: string }[] };

export const claudeDir = () => process.env.CLAUDE_CONFIG_DIR || join(homeDir(), ".claude");

export function withDreaming(jobs: Job[]): Job[] {
  const standup = jobs.find((j) => j.name === "standup");
  if (!standup || jobs.some((j) => j.name === "dreaming")) return jobs;
  return [...jobs, { name: "dreaming", at: standup.at, days: [DREAMING_DAY], cwd: standup.cwd, prompt: "built-in: read the sessions of the week and change the memory files", allowedTools: [], timeoutMin: 30 }];
}

const list = (dir: string) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

function userText(line: string): string | null {
  let ev: any;
  try {
    ev = JSON.parse(line);
  } catch {
    return null;
  }
  if (ev?.type !== "user" || ev.isMeta) return null;
  const c = ev.message?.content;
  const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter((p: any) => p?.type === "text").map((p: any) => p.text).join("\n") : "";
  return text.trim() ? text.trim() : null;
}

export function weekOfSessions(claude: string, now: Date) {
  const since = now.getTime() - WEEK_MS;
  const sessions: { file: string; messages: string[] }[] = [];
  for (const p of list(join(claude, "projects"))) {
    for (const f of list(join(claude, "projects", p))) {
      const file = join(claude, "projects", p, f);
      if (!f.endsWith(".jsonl") || statSync(file).mtimeMs < since) continue;
      const messages = readFileSync(file, "utf8").split("\n").map(userText).filter((t): t is string => t !== null);
      if (messages.length) sessions.push({ file, messages });
    }
  }
  return sessions;
}

export function memoryFiles(claude: string, home: string) {
  const dirs = [...list(join(claude, "projects")).map((p) => join(claude, "projects", p, "memory")), join(home, "repos")].filter((d) => existsSync(d));
  const files = dirs.flatMap((d) => list(d).filter((f) => f.endsWith(".md")).map((f) => join(d, f)));
  return { dirs, files };
}

function prompt(sessions: ReturnType<typeof weekOfSessions>, dirs: string[], files: string[]) {
  let week = sessions.map((s) => `### Session ${s.file}\n${s.messages.map((m) => `- USER: ${m.replace(/\n/g, " ")}`).join("\n")}`).join("\n\n");
  if (week.length > MAX_CHARS) week = week.slice(-MAX_CHARS);
  return `You are Dreaming, a weekly job that learns from the sessions of the week.

Read the user messages below. Find:
1. Each correction from the user (the user says that the agent did a thing wrong, or tells it how to do it).
2. Each request that the user made two or more times.
3. Each job that the user did more than one time.

For each one, change a memory file so that the next session does not need the correction or the repeat.
You can change a file in the list below, or add a new .md file in one of these folders: ${dirs.join(", ")}.
Give the full new text of each file. Keep the text that is already in the file, and keep the format of the file.
Do not change a skill file. For a skill change, write a proposal.

Reply with JSON only, with no other text:
{"changes":[{"path":"<absolute path>","after":"<full new text>","why":"<one sentence>"}],"proposals":[{"skill":"<skill name>","text":"<the change>","why":"<one sentence>"}]}

## Memory files
${files.map((f) => `### ${f}\n${readFileSync(f, "utf8")}`).join("\n\n") || "(none)"}

## Sessions of the week
${week || "(none)"}
`;
}

function parse(text: string): { changes: any[]; proposals: any[] } {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("the agent did not reply with JSON");
  const j = JSON.parse(text.slice(a, b + 1));
  return { changes: Array.isArray(j.changes) ? j.changes : [], proposals: Array.isArray(j.proposals) ? j.proposals : [] };
}

const inside = (path: string, dir: string) => resolve(path).startsWith(resolve(dir) + sep);

export async function dream(o: { home: string; cwd: string; exec: Exec; agent: string; now: Date; claude?: string; timeoutMs?: number }): Promise<DreamResult> {
  const claude = o.claude ?? claudeDir();
  const sessions = weekOfSessions(claude, o.now);
  const { dirs, files } = memoryFiles(claude, o.home);
  if (!dirs.length) mkdirSync(join(o.home, "repos"), { recursive: true }), dirs.push(join(o.home, "repos"));
  const r = await o.exec(o.agent, ["-p", "--allowedTools", "Read"], o.cwd, prompt(sessions, dirs, files), o.timeoutMs ?? 30 * 60_000);
  if (r.code !== 0 || r.timedOut) throw new Error(`the agent ended with ${r.timedOut ? "a timeout" : `exit ${r.code}`}: ${r.out.slice(-2000)}`);
  const reply = parse(r.stdout ?? r.out);
  const result: DreamResult = { sessions: sessions.length, changes: [], proposals: [], skipped: [] };
  for (const c of reply.changes) {
    const path = String(c?.path ?? "");
    if (!path.endsWith(".md") || !dirs.some((d) => inside(path, d))) {
      result.skipped.push({ path, why: "not a memory file that awb uses" });
      continue;
    }
    const before = existsSync(path) ? readFileSync(path, "utf8") : "";
    const after = String(c.after ?? "");
    if (after === before) continue;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, after);
    result.changes.push({ path: resolve(path), before, after, why: String(c.why ?? "") });
  }
  result.proposals = reply.proposals.map((p) => ({ skill: String(p?.skill ?? ""), text: String(p?.text ?? ""), why: String(p?.why ?? "") }));
  return result;
}
