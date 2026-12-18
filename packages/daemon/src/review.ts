import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { run } from "./process.ts";
import type { Log } from "./log.ts";

export type Finding = { file: string; line: number; summary: string; alternative: string; real: boolean };
export type Review = {
  id: string;
  url: string;
  task_id: string | null;
  state: "running" | "done" | "failed";
  started_at: string;
  ended_at: string | null;
  error: string | null;
  findings: Finding[];
  fix_commit: string | null;
};
export type Target = { url: string } | { diff: string; body: string };
export type ReviewOpts = { claude?: string; cwd: string; timeoutMin?: number; exec?: typeof run };
export type ShippedTask = { id: string; branch: string | null; base: string | null };

const PR_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?$/;

const TOOLS = ["Skill", "Read", "Glob", "Grep", "Write", "Bash(gh pr view:*)", "Bash(gh pr diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(git diff:*)"];
const DENY = ["Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh pr create:*)", "Bash(gh issue comment:*)", "Bash(gh api:*)", "Bash(git push:*)", "Bash(curl:*)"];
const FIX_TOOLS = ["Read", "Glob", "Grep", "Edit", "Write", "Bash"];

const ASK = `Review it as a strong human reviewer. Report:
- a defect, with the file, the line and the reason,
- a test that does not cover a changed path,
- a PR body that does not match the code.
For each finding, give the most simple alternative.
Set "real" to true only for a real problem that must be fixed before the merge.

Do not post anything to GitHub. Keep the review local.
At the end, print every finding as one JSON array in a \`\`\`json block, in this form:
[{"file": "src/a.py", "line": 10, "summary": "the problem and the reason", "alternative": "the most simple fix", "real": true}]
Print [] when there is no finding.`;

export function reviewPrompt(t: Target) {
  if ("url" in t) return `Run the code-review skill on the pull request ${t.url}\n\n${ASK}`;
  return `Review this diff of a pull request. The repo is the current folder.\n\n\`\`\`diff\n${t.diff}\n\`\`\`\n\nThe PR body:\n\n${t.body}\n\n${ASK}`;
}

export function fixPrompt(findings: Finding[]) {
  return `Fix these review findings in the current folder with the most simple change:

${findings.map((f) => `- ${f.file}:${f.line}: ${f.summary}${f.alternative ? ` Alternative: ${f.alternative}` : ""}`).join("\n")}

Run the repo tests for the changed files. Do not push and do not post anything to GitHub.`;
}

export function publicBody(body: string) {
  return body.replace(/^[\s\S]*?(?=^#### Changes)/m, "");
}

export function parseFindings(out: string): Finding[] {
  const blocks = [...out.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const text = (blocks.at(-1) ?? out).trim();
  const list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  if (!Array.isArray(list)) throw new Error("the review output is not a JSON array");
  return list.map((f) => ({ file: String(f.file ?? ""), line: Number(f.line) || 0, summary: String(f.summary ?? ""), alternative: String(f.alternative ?? ""), real: f.real === true }));
}

async function claudeRun(prompt: string, tools: string[], o: ReviewOpts) {
  const timeoutMin = o.timeoutMin ?? 30;
  const args = ["-p", "--output-format", "text", "--allowedTools", ...tools, "--disallowedTools", ...DENY];
  const r = await (o.exec ?? run)(o.claude ?? "claude", args, o.cwd, prompt, timeoutMin * 60_000);
  if (r.timedOut) throw new Error(`the claude session took more than ${timeoutMin} min`);
  if (r.code !== 0) throw new Error(`claude exit ${r.code}: ${r.out.slice(-500)}`);
  return r.stdout ?? r.out;
}

export async function reviewOne(t: Target, o: ReviewOpts): Promise<Finding[]> {
  return parseFindings(await claudeRun(reviewPrompt(t), TOOLS, o));
}

const gitEnv = { GIT_AUTHOR_NAME: "awb", GIT_AUTHOR_EMAIL: "awb@localhost", GIT_COMMITTER_NAME: "awb", GIT_COMMITTER_EMAIL: "awb@localhost" };
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 20 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...gitEnv } }).trim();

export async function fixFindings(findings: Finding[], branch: string, o: ReviewOpts): Promise<string | null> {
  if (git(o.cwd, "status", "--porcelain")) throw new Error("the worktree has uncommitted changes, so no fix session ran");
  const before = git(o.cwd, "rev-parse", "HEAD");
  await claudeRun(fixPrompt(findings), FIX_TOOLS, o);
  if (git(o.cwd, "status", "--porcelain")) {
    git(o.cwd, "add", "-A");
    git(o.cwd, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", `fix(review): fix the review findings\n\n${findings.map((f) => `- ${f.file}:${f.line} ${f.summary}`).join("\n")}`);
  }
  const after = git(o.cwd, "rev-parse", "HEAD");
  if (after === before) return null;
  const push = await run("git", ["push", "origin", `HEAD:refs/heads/${branch}`], o.cwd);
  if (push.code !== 0) throw new Error(`git push of the fix failed: ${push.out.trim()}`);
  return after;
}

export function migrateReviews(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      state TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      error TEXT,
      findings TEXT NOT NULL DEFAULT '[]'
    );
  `);
  const cols = (db.prepare("PRAGMA table_info(reviews)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("task_id")) db.exec("ALTER TABLE reviews ADD COLUMN task_id TEXT");
  if (!cols.includes("fix_commit")) db.exec("ALTER TABLE reviews ADD COLUMN fix_commit TEXT");
}

export function createReviews(db: DatabaseSync, o: ReviewOpts & { log?: Log }) {
  migrateReviews(db);
  const insert = db.prepare("INSERT INTO reviews (id, url, task_id, state, started_at) VALUES (?, ?, ?, 'running', ?)");
  const setFindings = db.prepare("UPDATE reviews SET findings = ? WHERE id = ?");
  const finish = db.prepare("UPDATE reviews SET state = ?, ended_at = ?, error = ?, fix_commit = ? WHERE id = ?");
  const all = db.prepare("SELECT * FROM reviews ORDER BY started_at DESC, rowid DESC");
  const ofTask = db.prepare("SELECT * FROM reviews WHERE task_id = ? ORDER BY started_at DESC, rowid DESC");
  const one = db.prepare("SELECT * FROM reviews WHERE id = ?");
  const stopAll = db.prepare("UPDATE reviews SET state = 'failed', ended_at = ?, error = 'daemon restart' WHERE state = 'running'");
  const row = (r: any): Review => ({ ...r, findings: JSON.parse(r.findings) });
  const pending = new Map<string, Promise<void>>();

  async function work(id: string, review: () => Promise<Finding[]>, fix?: (real: Finding[]) => Promise<string | null>) {
    o.log?.("info", "review", "start", { review: id });
    let fixCommit: string | null = null;
    try {
      const findings = await review();
      setFindings.run(JSON.stringify(findings), id);
      o.log?.("info", "review", "end", { review: id, findings: findings.length });
      const real = findings.filter((f) => f.real);
      if (fix && real.length) {
        fixCommit = await fix(real);
        o.log?.("info", "review", "fix", { review: id, commit: fixCommit });
      }
      finish.run("done", new Date().toISOString(), null, fixCommit, id);
    } catch (err) {
      finish.run("failed", new Date().toISOString(), (err as Error).message, fixCommit, id);
      o.log?.("warn", "review", "error", { review: id, error: err });
    }
  }

  function begin(url: string, taskId: string | null, job: (id: string) => Promise<void>): Review {
    const id = randomUUID();
    insert.run(id, url, taskId, new Date().toISOString());
    pending.set(id, job(id).finally(() => pending.delete(id)));
    return row(one.get(id));
  }

  return {
    recover: () => Number(stopAll.run(new Date().toISOString()).changes),
    start(urls: string[]): Review[] {
      const bad = urls.filter((u) => !PR_URL.test(u));
      if (!urls.length || bad.length) throw new Error(`give one or more GitHub PR URLs; not valid: ${bad.join(" ") || "none given"}`);
      return urls.map((url) => begin(url, null, (id) => work(id, () => reviewOne({ url }, o))));
    },
    afterShip(t: ShippedTask, worktree: string, url: string, body: string): Review {
      const wo = { ...o, cwd: worktree };
      return begin(url, t.id, (id) =>
        work(
          id,
          async () => reviewOne({ diff: git(worktree, "diff", `origin/${t.base}...HEAD`), body: publicBody(body) }, wo),
          (real) => fixFindings(real, t.branch!, wo),
        ),
      );
    },
    list: () => all.all().map(row),
    forTask: (taskId: string) => ofTask.all(taskId).map(row),
    get(id: string): Review | undefined {
      const r = one.get(id);
      return r ? row(r) : undefined;
    },
    idle: () => Promise.all(pending.values()),
  };
}

export type Reviews = ReturnType<typeof createReviews>;

export function reviewRoutes(r: Reviews) {
  return async (req: IncomingMessage, res: ServerResponse, url: URL, body: () => Promise<Record<string, any>>): Promise<boolean> => {
    const send = (status: number, data: unknown) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(data)), true);
    if (url.pathname === "/api/reviews") {
      if (req.method === "GET") return send(200, r.list());
      if (req.method === "POST") {
        const { urls } = await body();
        try {
          return send(202, r.start(Array.isArray(urls) ? urls.map(String) : []));
        } catch (err) {
          return send(400, { error: (err as Error).message });
        }
      }
    }
    const m = url.pathname.match(/^\/api\/reviews\/([\w-]+)$/);
    if (req.method === "GET" && m) {
      const one = r.get(m[1]);
      return one ? send(200, one) : send(404, { error: "no review with that id" });
    }
    return false;
  };
}
