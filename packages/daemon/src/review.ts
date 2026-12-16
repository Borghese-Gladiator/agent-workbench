import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { run } from "./process.ts";
import type { Log } from "./log.ts";

export type Finding = { file: string; line: number; summary: string };
export type Review = { id: string; url: string; state: "running" | "done" | "failed"; started_at: string; ended_at: string | null; error: string | null; findings: Finding[] };
export type Target = { url: string } | { diff: string };
export type ReviewOpts = { claude?: string; cwd: string; timeoutMin?: number; exec?: typeof run };

const PR_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?$/;

const TOOLS = ["Skill", "Read", "Glob", "Grep", "Write", "Bash(gh pr view:*)", "Bash(gh pr diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(git diff:*)"];
const DENY = ["Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh issue comment:*)", "Bash(gh api:*)", "Bash(curl:*)"];

export function reviewPrompt(t: Target) {
  const what = "url" in t ? `the pull request ${t.url}` : `this diff:\n\n\`\`\`diff\n${t.diff}\n\`\`\``;
  return `Run the code-review skill on ${what}

Do not post anything to GitHub. Keep the review local.
At the end, print every finding as one JSON array in a \`\`\`json block, in this form:
[{"file": "src/a.py", "line": 10, "summary": "one sentence"}]
Print [] when there is no finding.`;
}

export function parseFindings(out: string): Finding[] {
  const blocks = [...out.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const text = (blocks.at(-1) ?? out).trim();
  const list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  if (!Array.isArray(list)) throw new Error("the review output is not a JSON array");
  return list.map((f) => ({ file: String(f.file ?? ""), line: Number(f.line) || 0, summary: String(f.summary ?? "") }));
}

export async function reviewOne(t: Target, o: ReviewOpts): Promise<Finding[]> {
  const claude = o.claude ?? "claude";
  const args = ["-p", "--output-format", "text", "--allowedTools", ...TOOLS, "--disallowedTools", ...DENY];
  const timeoutMin = o.timeoutMin ?? 30;
  const r = await (o.exec ?? run)(claude, args, o.cwd, reviewPrompt(t), timeoutMin * 60_000);
  if (r.timedOut) throw new Error(`the review took more than ${timeoutMin} min`);
  if (r.code !== 0) throw new Error(`claude exit ${r.code}: ${r.out.slice(-500)}`);
  return parseFindings(r.stdout ?? r.out);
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
}

export function createReviews(db: DatabaseSync, o: ReviewOpts & { log?: Log }) {
  migrateReviews(db);
  const insert = db.prepare("INSERT INTO reviews (id, url, state, started_at) VALUES (?, ?, 'running', ?)");
  const finish = db.prepare("UPDATE reviews SET state = ?, ended_at = ?, error = ?, findings = ? WHERE id = ?");
  const all = db.prepare("SELECT * FROM reviews ORDER BY started_at DESC, rowid DESC");
  const one = db.prepare("SELECT * FROM reviews WHERE id = ?");
  const stopAll = db.prepare("UPDATE reviews SET state = 'failed', ended_at = ?, error = 'daemon restart' WHERE state = 'running'");
  const row = (r: any): Review => ({ ...r, findings: JSON.parse(r.findings) });
  const pending = new Map<string, Promise<void>>();

  async function work(id: string, url: string) {
    o.log?.("info", "review", "start", { review: id, url });
    try {
      const findings = await reviewOne({ url }, o);
      finish.run("done", new Date().toISOString(), null, JSON.stringify(findings), id);
      o.log?.("info", "review", "end", { review: id, findings: findings.length });
    } catch (err) {
      finish.run("failed", new Date().toISOString(), (err as Error).message, "[]", id);
      o.log?.("warn", "review", "error", { review: id, error: err });
    }
  }

  return {
    recover: () => Number(stopAll.run(new Date().toISOString()).changes),
    start(urls: string[]): Review[] {
      const bad = urls.filter((u) => !PR_URL.test(u));
      if (!urls.length || bad.length) throw new Error(`give one or more GitHub PR URLs; not valid: ${bad.join(" ") || "none given"}`);
      return urls.map((url) => {
        const id = randomUUID();
        insert.run(id, url, new Date().toISOString());
        pending.set(id, work(id, url).finally(() => pending.delete(id)));
        return this.get(id)!;
      });
    },
    list: () => all.all().map(row),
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
