import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { rmSync } from "node:fs";
import { run } from "./process.ts";
import type { Log } from "./log.ts";

export type Finding = { file: string; line: number; severity: string; summary: string; failure: string; alternative: string; real: boolean };
export type Compared = Finding & { status: "new" | "still open" | "fixed" };
export type Comment = { file: string; line: number | null; author: string; body: string; url: string; state: "resolved" | "open" };
export type Review = {
  id: string;
  url: string;
  task_id: string | null;
  state: "running" | "done" | "failed";
  started_at: string;
  ended_at: string | null;
  error: string | null;
  findings: Finding[];
  sha: string | null;
  fix_state: "running" | "done" | "failed" | null;
  fix_error: string | null;
  fix_commit: string | null;
};
export type Target = { url: string } | { diff: string; body: string };
export type ReviewOpts = { claude?: string; gh?: string; cwd: string; timeoutMin?: number; exec?: typeof run };
export type ShippedTask = { id: string; branch: string | null; base: string | null };

const PR_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?$/;

const TOOLS = ["Skill", "Read", "Glob", "Grep", "Write", "Bash(gh pr view:*)", "Bash(gh pr diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(git diff:*)"];
const DENY = ["Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh pr create:*)", "Bash(gh issue comment:*)", "Bash(gh api:*)", "Bash(git push:*)", "Bash(curl:*)"];
const FIX_TOOLS = ["Read", "Glob", "Grep", "Edit", "Write", "Bash"];

const ASK = `Review it as a strong human reviewer. Report:
- a defect, with the file, the line and the reason,
- a test that does not cover a changed path,
- a PR body that does not match the code.
For each finding, give the severity ("important", "nit" or "pre_existing"), the failure case (the inputs and the wrong result), and the most simple alternative.
Set "real" to true only for a real problem that must be fixed before the merge.

Do not post anything to GitHub. Keep the review local.
At the end, print every finding as one JSON array in a \`\`\`json block, in this form:
[{"file": "src/a.py", "line": 10, "severity": "important", "summary": "the problem and the reason", "failure": "the inputs and the wrong result", "alternative": "the most simple fix", "real": true}]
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
  return list.map((f) => ({
    file: String(f.file ?? ""),
    line: Number(f.line) || 0,
    severity: String(f.severity ?? ""),
    summary: String(f.summary ?? ""),
    failure: String(f.failure ?? f.failure_scenario ?? ""),
    alternative: String(f.alternative ?? ""),
    real: f.real === true,
  }));
}

// ponytail: exact match on file and summary, so a reworded finding shows as fixed plus new. Match on a similarity score if that is noisy.
const findingKey = (f: Finding) => f.file + "\n" + f.summary.trim();

export function compareFindings(before: Finding[], after: Finding[]): Compared[] {
  const was = new Set(before.map(findingKey));
  const now = new Set(after.map(findingKey));
  return [
    ...after.map((f) => ({ ...f, status: was.has(findingKey(f)) ? ("still open" as const) : ("new" as const) })),
    ...before.filter((f) => !now.has(findingKey(f))).map((f) => ({ ...f, status: "fixed" as const })),
  ];
}

function prParts(url: string) {
  const m = url.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)\/?$/);
  if (!m) throw new Error(`not a GitHub PR URL: ${url}`);
  return { owner: m[1], name: m[2], number: m[3] };
}

async function gh(args: string[], o: ReviewOpts) {
  const r = await (o.exec ?? run)(o.gh ?? "gh", args, o.cwd);
  if (r.code !== 0) throw new Error(`gh ${args.slice(0, 2).join(" ")} failed: ${r.out.trim().slice(-300)}`);
  return JSON.parse(r.stdout ?? r.out);
}

export async function headCommit(url: string, o: ReviewOpts): Promise<string> {
  return (await gh(["pr", "view", url, "--json", "headRefOid"], o)).headRefOid;
}

const THREADS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) { reviewThreads(first: 100) { nodes {
    isResolved path line originalLine comments(first: 1) { nodes { body url author { login } } }
  } } } }
}`;

export async function reviewComments(url: string, o: ReviewOpts): Promise<Comment[]> {
  const p = prParts(url);
  const j = await gh(["api", "graphql", "-f", `query=${THREADS}`, "-F", `owner=${p.owner}`, "-F", `name=${p.name}`, "-F", `number=${p.number}`], o);
  return j.data.repository.pullRequest.reviewThreads.nodes.map((t: any) => {
    const c = t.comments?.nodes?.[0] ?? {};
    return { file: t.path ?? "", line: t.line ?? t.originalLine ?? null, author: c.author?.login ?? "", body: c.body ?? "", url: c.url ?? "", state: t.isResolved ? "resolved" : "open" };
  });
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
  for (const c of ["sha", "fix_state", "fix_error"]) if (!cols.includes(c)) db.exec(`ALTER TABLE reviews ADD COLUMN ${c} TEXT`);
}

export function createReviews(db: DatabaseSync, o: ReviewOpts & { log?: Log }) {
  migrateReviews(db);
  const insert = db.prepare("INSERT INTO reviews (id, url, task_id, state, started_at) VALUES (?, ?, ?, 'running', ?)");
  const setFindings = db.prepare("UPDATE reviews SET findings = ? WHERE id = ?");
  const finish = db.prepare("UPDATE reviews SET state = ?, ended_at = ?, error = ?, fix_commit = ? WHERE id = ?");
  const all = db.prepare("SELECT * FROM reviews ORDER BY started_at DESC, rowid DESC");
  const ofTask = db.prepare("SELECT * FROM reviews WHERE task_id = ? ORDER BY started_at DESC, rowid DESC");
  const ofUrl = db.prepare("SELECT * FROM reviews WHERE url = ? ORDER BY started_at DESC, rowid DESC");
  const one = db.prepare("SELECT * FROM reviews WHERE id = ?");
  const setCommit = db.prepare("UPDATE reviews SET sha = ? WHERE id = ?");
  const setFix = db.prepare("UPDATE reviews SET fix_state = ?, fix_error = ?, fix_commit = ? WHERE id = ?");
  const stopAll = db.prepare("UPDATE reviews SET state = 'failed', ended_at = ?, error = 'daemon restart' WHERE state = 'running'");
  const stopFixes = db.prepare("UPDATE reviews SET fix_state = 'failed', fix_error = 'daemon restart' WHERE fix_state = 'running'");
  const row = (r: any): Review => ({ ...r, findings: JSON.parse(r.findings).map((f: any) => ({ severity: "", failure: "", alternative: "", real: false, ...f })) });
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
    recover: () => (stopFixes.run(), Number(stopAll.run(new Date().toISOString()).changes)),
    start(urls: string[]): Review[] {
      const bad = urls.filter((u) => !PR_URL.test(u));
      if (!urls.length || bad.length) throw new Error(`give one or more GitHub PR URLs; not valid: ${bad.join(" ") || "none given"}`);
      return urls.map((url) =>
        begin(url, null, (id) =>
          work(id, async () => {
            setCommit.run(await headCommit(url, o), id);
            return reviewOne({ url }, o);
          }),
        ),
      );
    },
    afterShip(t: ShippedTask, worktree: string, url: string, body: string): Review {
      const wo = { ...o, cwd: worktree };
      return begin(url, t.id, (id) =>
        work(
          id,
          async () => {
            setCommit.run(git(worktree, "rev-parse", "HEAD"), id);
            return reviewOne({ diff: git(worktree, "diff", `origin/${t.base}...HEAD`), body: publicBody(body) }, wo);
          },
          (real) => fixFindings(real, t.branch!, wo),
        ),
      );
    },
    pr(url: string) {
      const runs = ofUrl.all(url).map(row);
      return runs.map((r, i) => {
        const before = runs.slice(i + 1).find((p) => p.state === "done");
        return { ...r, findings: r.state === "done" && before ? compareFindings(before.findings, r.findings) : r.findings };
      });
    },
    comments: (url: string) => reviewComments(url, o),
    fix(id: string, picks: number[]): Review {
      const r = one.get(id) ? row(one.get(id)) : undefined;
      if (!r) throw new Error("no review with that id");
      if (r.fix_state === "running") throw new Error("a fix of this review is already running");
      const findings = [...new Set(picks)].map((i) => r.findings[i]).filter(Boolean);
      if (!findings.length) throw new Error("select one or more findings of the review");
      const p = prParts(r.url);
      const dir = join(o.cwd, "fixes", id);
      setFix.run("running", null, null, id);
      const job = (async () => {
        o.log?.("info", "review", "fix.start", { review: id, findings: findings.length });
        try {
          rmSync(dir, { recursive: true, force: true });
          // ponytail: a fresh partial clone for each fix; reuse a task worktree if the clone is slow on a big repo.
          const clone = await run(o.gh ?? "gh", ["repo", "clone", `${p.owner}/${p.name}`, dir, "--", "--filter=blob:none"], o.cwd);
          if (clone.code !== 0) throw new Error(`gh repo clone failed: ${clone.out.trim().slice(-300)}`);
          const co = await run(o.gh ?? "gh", ["pr", "checkout", p.number], dir);
          if (co.code !== 0) throw new Error(`gh pr checkout failed: ${co.out.trim().slice(-300)}`);
          const commit = await fixFindings(findings, git(dir, "rev-parse", "--abbrev-ref", "HEAD"), { ...o, cwd: dir });
          setFix.run("done", null, commit, id);
          o.log?.("info", "review", "fix.end", { review: id, commit });
        } catch (err) {
          setFix.run("failed", (err as Error).message, null, id);
          o.log?.("warn", "review", "fix.error", { review: id, error: err });
        }
      })();
      pending.set(id + ":fix", job.finally(() => pending.delete(id + ":fix")));
      return row(one.get(id));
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
    if (req.method === "GET" && url.pathname === "/api/reviews/pr") {
      const pr = url.searchParams.get("url") ?? "";
      if (!PR_URL.test(pr)) return send(400, { error: "give a GitHub PR URL in ?url=" });
      return send(200, { url: pr, runs: r.pr(pr) });
    }
    if (req.method === "GET" && url.pathname === "/api/reviews/comments") {
      const pr = url.searchParams.get("url") ?? "";
      if (!PR_URL.test(pr)) return send(400, { error: "give a GitHub PR URL in ?url=" });
      try {
        return send(200, await r.comments(pr));
      } catch (err) {
        return send(502, { error: (err as Error).message });
      }
    }
    const fix = url.pathname.match(/^\/api\/reviews\/([\w-]+)\/fix$/);
    if (req.method === "POST" && fix) {
      const { picks } = await body();
      try {
        return send(202, r.fix(fix[1], Array.isArray(picks) ? picks.map(Number) : []));
      } catch (err) {
        return send(400, { error: (err as Error).message });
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
