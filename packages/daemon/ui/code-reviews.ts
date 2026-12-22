import { html, useEffect, useState } from "./vendor/htm-preact.js";
import { Chip, Empty, Failure, Loading, Page, get, time, type Json } from "./components.ts";

const STATE: Record<string, string> = { running: "busy", done: "PASS", failed: "FAIL" };

function Findings({ id }: { id: string }) {
  const [r, setR] = useState<Json | null>(null);
  const [error, setError] = useState("");
  useEffect(() => void get("/api/reviews/" + id).then(setR, (e: Error) => setError(e.message)), [id]);
  if (error) return html`<${Failure} text=${error} />`;
  if (!r) return html`<${Loading} />`;
  return html`<${Page} title=${r.url} crumbs=${[["Code reviews", "#/code-reviews"], [r.url]]}>
    <p><${Chip} s=${STATE[r.state] ?? r.state} label=${r.state} /> <span class="muted">${time(r.started_at)}</span></p>
    ${r.error ? html`<${Failure} text=${r.error} />` : null}
    ${r.findings.length
      ? html`<table>
          <thead><tr><th>Location</th><th>Finding</th></tr></thead>
          <tbody>${r.findings.map((f: Json) => html`<tr><td class="mono nowrap">${f.file}:${f.line}</td><td>${f.summary}</td></tr>`)}</tbody>
        </table>`
      : html`<${Empty} text=${r.state === "running" ? "The review is running." : "No findings."} />`}
  <//>`;
}

export function CodeReviews({ id }: { id?: string }) {
  const [list, setList] = useState<Json[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => void (id || get("/api/reviews").then(setList, (e: Error) => setError(e.message))), [id]);
  if (id) return html`<${Findings} key=${id} id=${id} />`;
  return html`<${Page} title="Code reviews">
    <p class="muted">Start a local review with <code>awb review &lt;PR url&gt;...</code>. A review posts nothing on GitHub.</p>
    ${error ? html`<${Failure} text=${error} />` : null}
    ${!list
      ? html`<${Loading} />`
      : list.length
        ? html`<table>
            <thead><tr><th>Pull request</th><th>State</th><th class="num">Findings</th><th>Started</th></tr></thead>
            <tbody>${list.map(
              (r) => html`<tr class="click" onClick=${() => (location.hash = "#/code-reviews/" + r.id)}>
                <td><a href=${"#/code-reviews/" + r.id}>${r.url}</a></td>
                <td><${Chip} s=${STATE[r.state] ?? r.state} label=${r.state} /></td>
                <td class="num">${r.state === "running" ? "" : r.findings.length}</td>
                <td class="muted">${time(r.started_at)}</td>
              </tr>`,
            )}</tbody>
          </table>`
        : html`<${Empty} text="No code reviews yet." />`}
  <//>`;
}
