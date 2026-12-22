import { html, useEffect, useState } from "./vendor/htm-preact.js";
import { ago, Branch, Chip, Empty, Failure, file, get, Id, Loading, LogEntry, LogLine, Page, Pass, post, Stat, Stats, time, usd, type Data, type Json } from "./components.ts";
import { lastGate } from "./select.ts";

type Msg = [string, boolean];

function DropTask({ t, setMsg }: { t: Json; setMsg: (m: Msg) => void }) {
  const drop = async () => {
    if (!confirm("Drop the task " + t.title + "? Its attempts and gate results are removed.")) return;
    try {
      await post("/api/tasks/rm", { ids: [t.id] });
      location.hash = "#/stacks";
    } catch (err) {
      setMsg([(err as Error).message, true]);
    }
  };
  return html`<button class="danger" onClick=${drop}>Drop</button>`;
}

function RetryTask({ t, setMsg, reload }: { t: Json; setMsg: (m: Msg) => void; reload: () => void }) {
  const retry = async () => {
    try {
      await post("/api/retry", { taskId: t.id });
      setMsg(["Retried. The run starts again.", false]);
      setTimeout(reload, 800);
    } catch (err) {
      setMsg([(err as Error).message, true]);
    }
  };
  return html`<button class="primary" onClick=${retry}>Retry</button>`;
}

async function streamRewrite(t: Json, ids: string[], setOut: (s: string) => void, key: "rewrite" | "claims" = "rewrite") {
  let text = "";
  setOut(text);
  const r = await fetch("/api/prove", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ repo: t.stack.repo, branch: t.branch, worktree: t.worktree, [key]: ids }),
  });
  if (!r.ok || !r.body) {
    setOut((await r.json()).error);
    return;
  }
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const raw = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!raw.trim()) continue;
      const m = JSON.parse(raw);
      text += (m.log ?? m.error ?? (m.result ? (m.result.pass ? "PASS" : "FAIL") + "\n" + m.result.table : "")) + "\n";
      setOut(text);
    }
  }
}

function Rewrite({ t, setMsg }: { t: Json; setMsg: (m: Msg) => void }) {
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rewrite = async (e: Event) => {
    e.preventDefault();
    const ids = [...(e.target as HTMLFormElement).querySelectorAll<HTMLInputElement>("input[name=claim]:checked")].map((x) => x.value);
    if (!ids.length) return setMsg(["Select one or more claims to rewrite.", true]);
    setBusy(true);
    await streamRewrite(t, ids, setOut);
    setBusy(false);
  };
  return html`<section class="panel">
    <h3>Rewrite proof tests</h3>
    <p class="muted">Remove the test of a claim and write it again. The proof then runs.</p>
    <form onSubmit=${rewrite}>
      <div class="toolbar">
        ${t.claims.map(
          (c: Json) => html`<label class="box"><input type="checkbox" name="claim" value=${c.id} checked=${t.failed_claims.includes(c.id)} />${c.id}</label>`,
        )}
        <button disabled=${!t.worktree || busy}>Rewrite test</button>
      </div>
      ${t.worktree ? null : html`<p class="muted">This task has no worktree, so the proof cannot run from here.</p>`}
      ${out === null ? null : html`<pre class="wrap" aria-label="Rewrite output">${out}</pre>`}
    </form>
  </section>`;
}

function ClaimRow({ c, r, t, reload }: { c: Json; r?: Json; t: Json; reload: () => void }) {
  const hasTest = c.carried ? null : !t.missing_tests.includes(c.id);
  const status = r?.status ?? "waiting";
  const approval = c.carried ? null : t.approvals?.[c.id];
  const failed = status === "FAIL" && !approval;
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<string | null>(null);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const error = typeof r?.error === "string" ? r.error : r?.error?.message;
  const reasonText = [...(r?.reasons ?? []), ...(error ? [error] : [])].join(", ").replace(/\u001b\[[0-9;]*m/g, "");
  const proof = c.carried ? null : t.proofs?.find((p: Json) => p.id === c.id);
  const videos: string[] = r?.videos ?? [];
  const traces: string[] = r?.traces ?? [];
  const rewrite = async () => {
    setBusy(true);
    await streamRewrite(t, [c.id], setOut);
    setBusy(false);
    reload();
  };
  const retry = async () => {
    setBusy(true);
    await streamRewrite(t, [c.id], setOut, "claims");
    setBusy(false);
    reload();
  };
  const save = async (e: Event) => {
    e.preventDefault();
    if (!note.trim()) return setErr("Write a note.");
    try {
      await post("/api/tasks/" + t.id + "/approve", { claim: c.id, note });
      reload();
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return html`<details class="ev claim" id=${"claim-" + c.id} open=${failed || !!approval}><summary style="grid-template-columns: 72px 90px 1fr auto">
      <b class="mono">${c.id}</b>${approval ? html`<${Chip} s="PASS" label="Approved by the user" />` : html`<${Chip} s=${status} label=${r ? undefined : "Not run"} />`}<span>${c.text}${reasonText && !approval ? html`<span class="note FAIL">${reasonText}</span>` : null}</span>
      ${failed && !c.carried ? html`<button disabled=${busy} onClick=${rewrite}>Rewrite this test</button>` : null}</summary>
    <div style="padding: 4px 4px 12px">
      ${approval ? html`<p aria-label=${"Approval note of " + c.id}>Note: ${approval.note}</p>` : null}
      ${failed && !c.carried
        ? html`<div class="toolbar"><button onClick=${() => setNoting(true)}>Approve</button><button disabled=${!t.worktree || busy} onClick=${retry}>Retry</button></div>
          ${noting ? html`<form onSubmit=${save}><label>Note <textarea aria-label="Note" value=${note} onInput=${(e: Event) => setNote((e.target as HTMLTextAreaElement).value)}></textarea></label> <button class="primary">Save</button></form>` : null}
          ${err ? html`<p class="FAIL" role="alert">${err}</p>` : null}`
        : null}
      ${hasTest === null ? null : html`<p class=${hasTest ? "muted" : "FAIL"}>${hasTest ? "Test file written." : "No test file."}</p>`}
      ${proof
        ? html`<h4>Script</h4><pre class="wrap" aria-label=${"Script of " + c.id}>${proof.script || "no script saved"}</pre>
          <h4>Output</h4><pre class="wrap" aria-label=${"Output of " + c.id}>${"$ " + proof.cmd + "\n" + (proof.out || "(no output)").replace(/\u001b\[[0-9;]*m/g, "")}</pre>`
        : null}
      ${failed ? html`<p>Reason: <span class="FAIL">${reasonText || "no reason saved"}</span></p>` : null}
      ${failed && error ? html`<pre class="wrap" aria-label=${"Test output of " + c.id}>${error.replace(/\u001b\[[0-9;]*m/g, "")}</pre>` : null}
      ${failed && c.proof === "test" && t.test_log ? html`<details><summary>Test log</summary><pre class="wrap">${t.test_log.replace(/\u001b\[[0-9;]*m/g, "")}</pre></details>` : null}
      ${videos.length ? html`<p><a href=${file(videos.at(-1)!)} target="_blank">Open video</a>${traces.length ? html` <span class="muted">· open the trace with</span> <code>npx playwright show-trace ${traces.at(-1)}</code>` : null}</p>` : null}
      ${videos.map((v: string) => html`<video controls preload="metadata" src=${file(v)}></video>`)}
      ${traces.map(
        (tr: string) => html`<p><a href=${file(tr)} download>Download trace.zip</a> <span class="muted">· open with</span> <code>npx playwright show-trace ${tr}</code></p>`,
      )}
      ${videos.length || traces.length ? null : html`<p class="muted">No video or trace for this claim.</p>`}
      ${out === null ? null : html`<pre class="wrap" aria-label="Rewrite output">${out}</pre>`}
    </div></details>`;
}

function CopyProof({ md }: { md: string }) {
  const [msg, setMsg] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(md);
      setMsg("Copied.");
    } catch (err) {
      setMsg("Copy failed: " + (err as Error).message);
    }
  };
  return html`<button onClick=${copy}>Copy proof</button>${msg ? html` <span class="muted" role="status">${msg}</span>` : null}`;
}

function MergePr({ t, reload }: { t: Json; reload: () => void }) {
  const [state, setState] = useState<Json | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => void get("/api/tasks/" + t.id + "/merge").then(setState, (x) => setErr((x as Error).message)), [t.id]);
  const merge = async () => {
    setBusy(true);
    try {
      await post("/api/tasks/" + t.id + "/merge", {});
      reload();
    } catch (x) {
      setErr((x as Error).message);
    }
    setBusy(false);
  };
  if (err) return html` <span class="FAIL" role="alert">Cannot merge: ${err}</span>`;
  if (!state) return html` <span class="muted">Reading the merge state…</span>`;
  if (!state.can) return html` <span class="FAIL" aria-label="Merge blocked">Cannot merge: ${state.reason}</span>`;
  return html` <button class="primary" disabled=${busy} onClick=${merge}>${busy ? "Merging…" : "Merge"}</button>`;
}

function Gates({ t }: { t: Json }) {
  const gates = t.attempts.flatMap((a: Json, i: number) => a.gates.map((x: Json) => ({ i, x })));
  if (!gates.length) return html`<${Empty} text="No gate has run for this task." />`;
  return gates.map(
    ({ i, x }: Json, n: number) => html`<details open=${n === gates.length - 1} aria-label=${"Attempt " + (i + 1) + " gate"}>
      <summary>Attempt ${i + 1} · ${x.pass ? "passed" : "failed"} · <span class="mono">${x.commit_sha.slice(0, 10)}</span></summary>
      <table><thead><tr><th>Claim</th><th>Result</th><th class="num">Tests</th><th>Evidence</th></tr></thead><tbody>
        ${x.result.rows.map(
          (r: Json) => html`<tr><td class="mono">${r.id}</td><td><${Pass} pass=${r.status === "PASS"} />${r.reasons.length ? html`<span class="note FAIL">${[...r.reasons, ...(r.error ? [r.error] : [])].join(", ")}</span>` : null}</td>
            <td class="num">${r.tests}</td>
            <td>${r.videos.length} video, ${r.traces.length} trace${r.videos.map((v: string) => html` <a href=${file(v)} target="_blank">video</a>`)}${r.traces.map((tr: string) => html` <a href=${file(tr)} download>trace</a>`)}</td></tr>`,
        )}
      </tbody></table></details>`,
  );
}

const Diff = ({ diff }: { diff: string }) =>
  diff.split("\n").map((l) => {
    const cls = l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : "";
    return html`<span class=${cls}>${l}</span>${"\n"}`;
  });

const splitDiff = (diff: string) =>
  diff
    .split(/^(?=diff --git )/m)
    .filter((p) => p.startsWith("diff --git "))
    .map((text) => {
      const lines = text.split("\n");
      return {
        name: text.match(/^diff --git a\/.* b\/(.*)$/m)?.[1] ?? "",
        text,
        add: lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length,
        del: lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length,
      };
    });

function ChangedFiles({ diff }: { diff: string }) {
  const [pick, setPick] = useState<string | null>(null);
  const files = splitDiff(diff);
  const shown = files.find((f) => f.name === pick);
  return html`<h2>Changed files (${files.length})</h2>
    ${files.length
      ? html`<table><tbody>${files.map(
          (f) => html`<tr class="click" onClick=${() => setPick(f.name === pick ? null : f.name)}><td><span class="mono">${f.name}</span></td>
            <td class="num add">+${f.add}</td><td class="num del">-${f.del}</td></tr>`,
        )}</tbody></table>`
      : null}
    ${shown ? html`<p><button onClick=${() => setPick(null)}>Show all files</button></p>` : null}
    <pre id="diff">${diff ? html`<${Diff} diff=${shown ? shown.text : diff} />` : html`<span class="muted">no diff</span>`}</pre>`;
}

const TABS: [string, string][] = [["overview", "Overview"], ["attempts", "Attempts"], ["verification", "Verification"], ["changes", "Changes"], ["logs", "Logs"]];

export function TaskView({ d, id, tab }: { d: Data; id: string; tab: string }) {
  const [data, setData] = useState<{ t: Json; diff: string; setupLog: string; grafana: string | null } | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<Msg>(["", false]);
  const load = async () => {
    try {
      const [t, diff, health] = await Promise.all([get("/api/tasks/" + id), get("/api/tasks/" + id + "/diff").catch(() => ""), get("/health").catch(() => ({}))]);
      const setupLog = await get(file(t.folder + "/setup.log")).catch(() => "");
      setData({ t, diff, setupLog, grafana: health.grafana ?? null });
    } catch (err) {
      setError((err as Error).message);
    }
  };
  useEffect(() => void load(), [id]);
  if (error) return html`<${Page} title="Task" crumbs=${[["Tasks", "#/tasks"], ["Not found"]]}><${Failure} text=${error} /><//>`;
  if (!data) return html`<${Loading} />`;
  const { diff, setupLog, grafana } = data;
  const t: Json = { ...data.t, failed_claims: d.tasks.find((x) => x.id === data.t.id)?.failed_claims ?? [] };
  const writer = t.transcripts.find((f: string) => f.endsWith("writer.jsonl"));
  const g = lastGate(t);
  const rows: Json[] = g ? g.result.rows : [];
  const carriedText = (id: string) => {
    const [label, cid] = id.split("/");
    const below = t.stack?.tasks.find((x: Json) => "T" + (x.position + 1) === label);
    const c = below?.claims.find((x: Json) => x.id === cid);
    return (c?.text ?? id) + " (claim of the task below: " + (below?.title ?? label) + ")";
  };
  const claimRows: Json[] = [...t.claims, ...rows.filter((r) => !t.claims.some((c: Json) => c.id === r.id)).map((r) => ({ id: r.id, text: carriedText(r.id), carried: true }))];
  const passed = claimRows.filter((c) => rows.find((r) => r.id === c.id)?.status === "PASS" || (!c.carried && t.approvals?.[c.id])).length;
  const tested = t.claims.length - t.missing_tests.length;
  const errors = t.log.filter((l: Json) => l.level === "error").length;
  const failedIds = rows.filter((r) => r.status === "FAIL" && !t.approvals?.[r.id]).map((r) => r.id);
  const failedRows = rows.filter((r) => r.status === "FAIL" && !t.approvals?.[r.id]);
  const envError = failedRows.length && failedRows.every((r) => r.sameOnBase) ? failedRows[0].error : "";
  const from = t.attempts[0]?.started_at ?? t.created_at;
  const to = t.attempts.at(-1)?.ended_at ?? null;
  const cur = TABS.some(([k]) => k === tab) ? tab : "overview";

  const overview = html`<section class="panel">
      <p><${Branch} b=${t.branch} /> <span class="muted">into</span> <${Branch} b=${t.base} /></p>
      <p>${t.pr_url ? null : html`<span class="muted">No PR yet · </span>`}
        ${g ? html`<span class="muted">last gate</span> <${Pass} pass=${g.pass} />` : html`<span class="muted">no gate has run</span>`}</p>
      ${t.writer_end ? html`<p class="muted">Test writer ended: <span class=${t.writer_end.startsWith("success") ? "PASS" : "FAIL"}>${t.writer_end}</span> · <span class=${tested < t.claims.length ? "FAIL" : ""}>test files for ${tested} of ${t.claims.length} claims</span></p>` : null}
    </section>
    ${t.code_reviews?.length ? html`<h2>Code review</h2>${t.code_reviews.map((r: Json) => html`<section class="panel">
      <p><a href=${t.pr_url ?? r.url} target="_blank">${r.url}</a> <span class="muted">· ${r.state}</span>
        ${r.fix_commit ? html` <span class="muted">· fix commit</span> <span class="mono">${r.fix_commit.slice(0, 7)}</span>` : null}</p>
      ${r.error ? html`<${Failure} text=${r.error} />` : null}
      ${r.findings.length
        ? html`<table><thead><tr><th>Location</th><th>Note</th><th>Alternative</th><th>Real problem</th></tr></thead>
            <tbody>${r.findings.map((f: Json) => html`<tr><td class="mono nowrap">${f.file}:${f.line}</td><td>${f.summary}</td><td>${f.alternative}</td><td>${f.real ? "yes" : "no"}</td></tr>`)}</tbody></table>`
        : html`<p class="muted">${r.state === "running" ? "The review is running." : "No review notes."}</p>`}
    </section>`)}` : null}
    <h2>Claims</h2>
    ${t.proof_md ? html`<div class="toolbar"><${CopyProof} md=${t.proof_md} /></div>` : null}
    ${claimRows.map((c: Json) => html`<${ClaimRow} key=${c.id} c=${c} r=${rows.find((x) => x.id === c.id)} t=${t} reload=${load} />`)}
    <details><summary>Proof tests (${t.specs.length})</summary>
      ${t.specs.map((s: Json) => html`<h3 class="mono">${s.name}</h3><pre>${s.text}</pre>`)}</details>
    <details><summary>Technical details</summary>
      <dl class="kv" style="padding-left:4px"><dt>Task id</dt><dd>${t.id}</dd><dt>Folder</dt><dd>${t.folder}</dd><dt>Worktree</dt><dd>${t.worktree ?? "none"}</dd><dt>Tool calls</dt><dd>${t.tool_calls}</dd></dl>
      ${t.transcripts.map((f: string) => html`<div class="mono"><a href=${file(f)} target="_blank">${f}</a></div>`)}
    </details>`;

  const attempts = t.attempts.length
    ? html`<table><thead><tr><th>#</th><th>Started</th><th>Duration</th><th>Gate</th></tr></thead><tbody>${t.attempts.map(
        (a: Json, i: number) => html`<tr><td class="muted">${i + 1}</td><td>${time(a.started_at)}</td><td class="muted">${a.ended_at ? ago(a.started_at, a.ended_at) : "running"}</td>
          <td>${a.gates.length ? a.gates.map((x: Json) => html`<div><${Pass} pass=${x.pass} /> <span class="mono muted">${x.commit_sha.slice(0, 10)}</span> <span class="muted">${x.result.rows.map((r: Json) => r.id + " " + r.status.toLowerCase()).join(", ")}</span></div>`) : html`<span class="muted">no gate</span>`}</td></tr>`,
      )}</tbody></table>`
    : html`<${Empty} text="No attempt has run." />`;

  const verification = html`${t.status === "failed" ? html`<${Rewrite} t=${t} setMsg=${setMsg} />` : null}
    <h2>Gate history</h2><${Gates} t=${t} />`;

  const logs = html`<p class="muted">${t.log.length} lines · ${errors} ${errors === 1 ? "error" : "errors"}</p>
    ${t.log.length ? html`<div class="events">${t.log.map((l: Json) => html`<${LogEntry} l=${l} />`)}</div>` : html`<${Empty} text="No log lines for this task." />`}
    <details><summary>Raw log</summary><pre class="wrap">${t.log.map((l: Json) => html`<${LogLine} l=${l} />`)}</pre></details>
    ${setupLog ? html`<details><summary>Setup log</summary><pre class="wrap">${setupLog}</pre></details>` : null}
    ${writer ? html`<p><a href=${file(writer)} target="_blank">Test writer log</a></p>` : null}
    <p><a href=${"#/logs/" + t.id}>All logs of this task</a>${grafana ? html` · <a href=${grafana.replace(/\/$/, "") + "/d/awb/awb?var-task=" + encodeURIComponent(t.id)} target="_blank">Open in Grafana</a>` : null}</p>`;

  const goToClaim = (e: Event) => {
    e.preventDefault();
    location.hash = "#/task/" + id + "/overview";
    setTimeout(() => document.getElementById("claim-" + failedIds[0])?.scrollIntoView(), 50);
  };

  const reason = String(t.fail_reason ?? "");
  const errLog = t.log.filter((l: Json) => l.level === "error").map((l: Json) => l.error ?? l.reason).filter(Boolean).join("\n");
  const fr = failedRows[0];
  const step: [string, string, string] = fr
    ? ["Claim " + fr.id, claimRows.find((c) => c.id === fr.id)?.text ?? fr.id, [...fr.reasons, ...(fr.error ? [typeof fr.error === "string" ? fr.error : fr.error.message] : [])].join("\n")]
    : g && !g.pass
      ? ["Gate", "The gate", (g.result.reasons ?? []).join("\n") || reason]
      : /setup/i.test(reason)
        ? ["Setup", "Setup", setupLog || reason]
        : /ship/i.test(reason)
          ? ["Ship", "awb ship", errLog || reason]
          : ["Session", "The task session", errLog || reason];

  return html`<${Page} crumbs=${[["Tasks", "#/tasks"], [t.title]]} title=${html`${t.title} <${Chip} s=${t.status} />`}>
    ${t.status === "failed"
      ? html`<section class="callout" role="alert" aria-label="Next step">
          <p class="muted">Failing step: ${step[0]}</p>
          <h2 class="step">${step[1]}</h2>
          <pre class="wrap" aria-label="Failing step log">${step[2].replace(/\u001b\[[0-9;]*m/g, "") || "no log saved"}</pre>
          ${reason ? html`<b>${reason}</b>` : null}
          <span class="note">${failedIds.length ? html`Failed claims: <a href=${"#claim-" + failedIds[0]} onClick=${goToClaim}>${failedIds.join(", ")}</a>. ` : ""}${envError ? "The same error happens on the base commit, so the environment is the likely cause: " + envError + ". Fix the environment, then retry the task." : "Retry the task, or rewrite the proof tests in Verification."}</span>
          <div class="toolbar"><${RetryTask} t=${t} setMsg=${setMsg} reload=${load} /> <${DropTask} t=${t} setMsg=${setMsg} /></div></section>`
      : null}
    ${t.pr_url ? html`<section class="panel" aria-label="Pull request"><a class="pr-link" href=${t.pr_url} target="_blank">Open PR #${t.pr_number}</a>${t.status === "done" ? html`<${MergePr} t=${t} reload=${load} />` : null}</section>` : null}
    ${msg[0] ? html`<p class=${msg[1] ? "FAIL" : "muted"} role="status">${msg[0]}</p>` : null}
    <${Stats}>
      <${Stat} label="Attempts" value=${t.attempts.length} />
      <${Stat} label="Claims passed" value=${rows.length ? passed + " / " + claimRows.length : "none"} tone=${rows.length && passed < claimRows.length ? "FAIL" : ""} />
      <${Stat} label="Cost" value=${usd(t.cost_usd) + " USD"} />
      <${Stat} label="Time" value=${ago(from, to)} />
    <//>
    <div class="tabs" role="tablist" aria-label="Task sections">
      ${TABS.map(([k, label]) => html`<button role="tab" aria-selected=${cur === k} onClick=${() => (location.hash = "#/task/" + id + "/" + k)}>${label}</button>`)}
    </div>
    ${cur === "attempts" ? attempts : cur === "verification" ? verification : cur === "changes" ? html`<${ChangedFiles} diff=${diff} />` : cur === "logs" ? logs : overview}
  <//>`;
}
