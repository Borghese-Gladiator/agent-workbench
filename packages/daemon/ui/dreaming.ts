import { html, useEffect, useState } from "./vendor/htm-preact.js";
import { Chip, Empty, Failure, get, Loading, Page, time, type Json } from "./components.ts";

export function Dreaming() {
  const [runs, setRuns] = useState<Json[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    get("/api/dreaming").then(setRuns, (err: Error) => setError(err.message));
  }, []);

  return html`<${Page} title="Dreaming">
    ${error ? html`<${Failure} text=${error} />` : null}
    ${runs === null
      ? error ? null : html`<${Loading} />`
      : !runs.length
        ? html`<${Empty} text="No Dreaming runs yet. The job runs one time each week, at the time of the standup job." />`
        : runs.map(
            (r) => html`<section aria-label=${"Dreaming run " + r.day}>
              <h2>${r.day} <${Chip} s=${r.state} /> <span class="note">${time(r.started_at)}</span></h2>
              ${r.result?.error ? html`<${Failure} text=${r.result.error} />` : null}
              ${r.result && !r.result.error
                ? html`<p class="muted">${r.result.sessions} sessions read, ${r.result.changes.length} changes, ${r.result.proposals.length} skill proposals.</p>`
                : null}
              ${(r.result?.changes ?? []).map(
                (c: Json) => html`<article aria-label=${"Change to " + c.path}>
                  <h3 class="mono">${c.path}</h3>
                  ${c.why ? html`<p>${c.why}</p>` : null}
                  <div class="split">
                    <div><h4>Before</h4><pre class="wrap" aria-label=${"Before " + c.path}>${c.before || "(new file)"}</pre></div>
                    <div><h4>After</h4><pre class="wrap" aria-label=${"After " + c.path}>${c.after}</pre></div>
                  </div>
                </article>`,
              )}
              ${(r.result?.proposals ?? []).map(
                (p: Json) => html`<article aria-label=${"Proposal for " + p.skill}>
                  <h3>Proposal for skill ${p.skill} <span class="note">not applied</span></h3>
                  ${p.why ? html`<p>${p.why}</p>` : null}
                  <pre class="wrap">${p.text}</pre>
                </article>`,
              )}
            </section>`,
          )}
  <//>`;
}
