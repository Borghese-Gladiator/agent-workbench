import { html, useEffect, useState } from "./vendor/htm-preact.js";
import { ago, Chip, Empty, Failure, get, Loading, Page, post, time, type Json } from "./components.ts";

export function Schedule() {
  const [s, setS] = useState<Json | null>(null);
  const [runs, setRuns] = useState<Json[]>([]);
  const [open, setOpen] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const [status, list] = await Promise.all([get("/api/schedule"), get("/api/schedule/runs?limit=20")]);
      setS(status);
      setRuns(list);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  };
  useEffect(() => {
    void load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, []);

  const runNow = async (name: string) => {
    try {
      await post("/api/schedule/run", { name });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const show = async (id: string) => {
    if (open?.id === id) return setOpen(null);
    try {
      setOpen({ id, text: await get(`/api/schedule/runs/${id}/output`) });
    } catch (err) {
      setOpen({ id, text: (err as Error).message });
    }
  };

  return html`<${Page} title="Schedule">
    ${error ? html`<${Failure} text=${error} />` : null}
    ${s?.error ? html`<${Failure} text=${"schedule.json is not valid: " + s.error} />` : null}
    ${s === null
      ? html`<${Loading} />`
      : html`<h2>Jobs</h2>
        ${!s.jobs.length
          ? html`<${Empty} text=${"No jobs. Add a job to " + s.file + "."} />`
          : html`<table aria-label="Jobs">
              <thead><tr><th>Job</th><th>At</th><th>Next start</th><th>Last state</th><th></th></tr></thead>
              <tbody>${s.jobs.map(
                (j: Json) => html`<tr>
                  <td><b>${j.name}</b></td>
                  <td class="mono">${j.at}</td>
                  <td class="muted">${j.next ? time(j.next) : "none"}</td>
                  <td>${j.running ? html`<${Chip} s="running" />` : j.last ? html`<${Chip} s=${j.last.state} />` : html`<span class="muted">never ran</span>`}</td>
                  <td><button aria-label=${"Run now " + j.name} disabled=${j.running} onClick=${() => runNow(j.name)}>Run now</button></td>
                </tr>`,
              )}</tbody>
            </table>`}
        <h2>Runs</h2>
        ${!runs.length
          ? html`<${Empty} text="No runs yet." />`
          : html`<table aria-label="Job runs">
              <thead><tr><th>Job</th><th>Day</th><th>State</th><th>Duration</th></tr></thead>
              <tbody>${runs.map(
                (r) => html`<tr class="click" aria-expanded=${open?.id === r.id} onClick=${() => show(r.id)}>
                    <td><button class="link" onClick=${(e: Event) => (e.stopPropagation(), show(r.id))}>${r.job}</button></td>
                    <td class="mono">${r.day}</td>
                    <td><${Chip} s=${r.state} />${r.end && r.end !== "done" ? html`<span class="note">${r.end}</span>` : null}</td>
                    <td class="muted">${ago(r.started_at, r.ended_at)}<span class="note">${time(r.started_at)}</span></td>
                  </tr>
                  ${open && open.id === r.id ? html`<tr><td colspan="4"><pre class="wrap" aria-label=${"Output of " + r.job + " " + r.day}>${open.text}</pre></td></tr>` : null}`,
              )}</tbody>
            </table>`}`}
  <//>`;
}
