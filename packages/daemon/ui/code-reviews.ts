import { html, useEffect, useState } from "./vendor/htm-preact.js";
import { Chip, Empty, Failure, Loading, Page, get, post, time, type Json } from "./components.ts";

const STATE: Record<string, string> = { running: "busy", done: "PASS", failed: "FAIL" };
const STATUS: Record<string, string> = { new: "FAIL", "still open": "busy", fixed: "PASS", resolved: "PASS", open: "busy" };
const short = (sha?: string | null) => (sha ? sha.slice(0, 7) : "unknown");

function Comments({ url }: { url: string }) {
  const [list, setList] = useState<Json[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => void get("/api/reviews/comments?url=" + encodeURIComponent(url)).then(setList, (e: Error) => setError(e.message)), [url]);
  if (error) return html`<p class="muted">The GitHub review comments did not load: ${error}</p>`;
  if (!list) return html`<${Loading} />`;
  if (!list.length) return html`<${Empty} text="No GitHub review comments." />`;
  return html`<table>
    <thead><tr><th>Location</th><th>Author</th><th>Comment</th><th>Thread</th></tr></thead>
    <tbody>${list.map(
      (c) => html`<tr>
        <td class="mono nowrap">${c.file}${c.line ? ":" + c.line : ""}</td>
        <td>${c.author}</td>
        <td>${c.url ? html`<a href=${c.url} target="_blank">${c.body}</a>` : c.body}</td>
        <td><${Chip} s=${STATUS[c.state]} label=${c.state} /></td>
      </tr>`,
    )}</tbody>
  </table>`;
}

function Run({ r, latest, picked, toggle }: { r: Json; latest: boolean; picked: Set<number>; toggle: (i: number) => void }) {
  const pickable = latest && r.state === "done";
  return html`<section class="panel" aria-label=${"Run at commit " + short(r.sha)}>
    <p><${Chip} s=${STATE[r.state] ?? r.state} label=${r.state === "running" ? "in progress" : r.state} />
      <span class="muted"> Commit </span><span class="mono">${short(r.sha)}</span>
      <span class="muted"> · ${time(r.started_at)}</span>
      ${r.fix_state ? html`<span class="muted"> · fix ${r.fix_state}</span>${r.fix_commit ? html` <span class="mono">${short(r.fix_commit)}</span>` : null}` : null}</p>
    ${r.error ? html`<${Failure} text=${r.error} />` : null}
    ${r.fix_error ? html`<${Failure} text=${"Fix: " + r.fix_error} />` : null}
    ${r.findings.length
      ? html`<table>
          <thead><tr>${pickable ? html`<th>Select</th>` : null}<th>Location</th><th>Severity</th>${r.findings.some((f: Json) => f.status) ? html`<th>Status</th>` : null}<th>Finding</th></tr></thead>
          <tbody>${r.findings.map(
            (f: Json, i: number) => html`<tr>
              ${pickable ? html`<td>${f.status === "fixed" ? null : html`<input type="checkbox" aria-label=${"Select " + f.file + ":" + f.line} checked=${picked.has(i)} onChange=${() => toggle(i)} />`}</td>` : null}
              <td class="mono nowrap">${f.file}:${f.line}</td>
              <td>${f.severity || "none"}</td>
              ${f.status ? html`<td><${Chip} s=${STATUS[f.status]} label=${f.status} /></td>` : r.findings.some((x: Json) => x.status) ? html`<td></td>` : null}
              <td>${f.summary}
                ${f.failure ? html`<div class="muted">Failure case: ${f.failure}</div>` : null}
                ${f.alternative ? html`<div class="muted">Alternative: ${f.alternative}</div>` : null}</td>
            </tr>`,
          )}</tbody>
        </table>`
      : html`<${Empty} text=${r.state === "running" ? "The review is in progress." : "No findings."} />`}
  </section>`;
}

function PrReview({ url }: { url: string }) {
  const [runs, setRuns] = useState<Json[] | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const load = () => get("/api/reviews/pr?url=" + encodeURIComponent(url)).then((d: Json) => setRuns(d.runs), (e: Error) => setError(e.message));
  const busy = !!runs?.some((r) => r.state === "running" || r.fix_state === "running");
  useEffect(() => void load(), [url]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [busy, url]);
  if (!runs) return error ? html`<${Failure} text=${error} />` : html`<${Loading} />`;
  const latest = runs.find((r) => r.state !== "failed") ?? runs[0];
  const toggle = (i: number) => setPicked((p) => (p.has(i) ? (p.delete(i), new Set(p)) : new Set(p.add(i))));
  const rerun = () => (setError(""), setPicked(new Set()), post("/api/reviews", { urls: [url] }).then(load, (e: Error) => setError(e.message)));
  const fix = () => (setError(""), post(`/api/reviews/${latest.id}/fix`, { picks: [...picked] }).then(() => (setPicked(new Set()), load()), (e: Error) => setError(e.message)));
  return html`<${Page}
    title=${url}
    crumbs=${[["Code reviews", "#/code-reviews"], [url]]}
    actions=${html`<button onClick=${rerun} disabled=${runs.some((r) => r.state === "running")}>Rerun review</button>
      <button onClick=${fix} disabled=${!picked.size || latest?.fix_state === "running"}>Fix</button>`}>
    <p class="muted"><a href=${url} target="_blank">Open the PR on GitHub</a>. "Rerun review" reviews the latest commit. "Fix" pushes a fix of the selected findings to the PR branch. The app posts no reply on GitHub.</p>
    ${error ? html`<${Failure} text=${error} />` : null}
    <h2>Review runs</h2>
    ${runs.map((r) => html`<${Run} key=${r.id} r=${r} latest=${r === latest} picked=${picked} toggle=${toggle} />`)}
    <h2>GitHub review comments</h2>
    <${Comments} url=${url} />
  <//>`;
}

function ById({ id }: { id: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => void get("/api/reviews/" + id).then((r: Json) => setUrl(r.url), (e: Error) => setError(e.message)), [id]);
  if (error) return html`<${Failure} text=${error} />`;
  return url ? html`<${PrReview} key=${url} url=${url} />` : html`<${Loading} />`;
}

export function CodeReviews({ id }: { id?: string }) {
  const [list, setList] = useState<Json[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => void (id || get("/api/reviews").then(setList, (e: Error) => setError(e.message))), [id]);
  if (id) return html`<${ById} key=${id} id=${id} />`;
  const prs = list?.filter((r, i) => list.findIndex((x) => x.url === r.url) === i);
  return html`<${Page} title="Code reviews">
    <p class="muted">Start a local review with <code>awb review &lt;PR url&gt;...</code>. A review posts nothing on GitHub.</p>
    ${error ? html`<${Failure} text=${error} />` : null}
    ${!prs
      ? html`<${Loading} />`
      : prs.length
        ? html`<table>
            <thead><tr><th>Pull request</th><th>Last run</th><th class="num">Findings</th><th class="num">Runs</th><th>Started</th></tr></thead>
            <tbody>${prs.map(
              (r) => html`<tr class="click" onClick=${() => (location.hash = "#/code-reviews/" + r.id)}>
                <td><a href=${"#/code-reviews/" + r.id}>${r.url}</a></td>
                <td><${Chip} s=${STATE[r.state] ?? r.state} label=${r.state} /></td>
                <td class="num">${r.state === "running" ? "" : r.findings.length}</td>
                <td class="num">${list!.filter((x) => x.url === r.url).length}</td>
                <td class="muted">${time(r.started_at)}</td>
              </tr>`,
            )}</tbody>
          </table>`
        : html`<${Empty} text="No code reviews yet." />`}
  <//>`;
}
