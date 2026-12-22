import { html, useEffect, useState } from "./vendor/htm-preact.js";
import { Empty, Failure, get, Loading, Page, time, type Json } from "./components.ts";

type Result = { job: Json; run: Json | null; text: string };

export function parseResult(text: string) {
  const points: { text: string; refs: string[] }[] = [];
  const items: { n: string; text: string; url: string | null }[] = [];
  let part = "";
  for (const line of text.split("\n")) {
    if (/^#+\s*What you need to know/i.test(line)) part = "know";
    else if (/^#+\s*Items/i.test(line)) part = "items";
    else if (part === "know" && line.startsWith("- ")) {
      const refs = [...line.matchAll(/\[#(\d+)\]/g)].map((m) => m[1]);
      points.push({ text: line.slice(2).replace(/\s*\[#\d+\]/g, "").trim(), refs });
    } else if (part === "items") {
      const m = line.match(/^(\d+)\.\s+(.*)$/);
      if (!m) continue;
      const url = m[2].match(/https?:\/\/\S+/)?.[0] ?? null;
      items.push({ n: m[1], text: url ? m[2].replace(url, "").trim() : m[2], url });
    }
  }
  return { points, items };
}

const jump = (e: Event, id: string) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ block: "center" });
  document.getElementById(id)?.focus();
};

function Teammate({ r }: { r: Result }) {
  const { points, items } = parseResult(r.text);
  const id = (n: string) => `${r.job.name}-item-${n}`;
  return html`<section aria-label=${"Teammate " + r.job.person}>
    <h2>${r.job.person} <span class="note">${r.run ? time(r.run.started_at) : ""}</span></h2>
    <h3>What you need to know</h3>
    <ul aria-label=${"What you need to know about " + r.job.person}>
      ${points.map(
        (p) => html`<li>${p.refs.length
          ? html`<a href=${"#" + id(p.refs[0])} onClick=${(e: Event) => jump(e, id(p.refs[0]))}>${p.text}</a>${p.refs.slice(1).map((n) => html` <a href=${"#" + id(n)} onClick=${(e: Event) => jump(e, id(n))}>[#${n}]</a>`)}`
          : p.text}</li>`,
      )}
    </ul>
    <h3>Items</h3>
    <ol aria-label=${"Items of " + r.job.person}>
      ${items.map((i) => html`<li id=${id(i.n)} tabindex="-1" value=${Number(i.n)}>${i.text} ${i.url ? html`<a href=${i.url} target="_blank" rel="noreferrer">${i.url}</a>` : null}</li>`)}
    </ol>
  </section>`;
}

export function Teammates() {
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [s, runs] = await Promise.all([get("/api/schedule"), get("/api/schedule/runs?limit=500")]);
        const jobs = s.jobs.filter((j: Json) => j.person);
        setResults(
          await Promise.all(
            jobs.map(async (job: Json) => {
              const run = runs.find((r: Json) => r.job === job.name && r.state === "done") ?? null;
              return { job, run, text: run ? await get(`/api/schedule/runs/${run.id}/output`) : "" };
            }),
          ),
        );
      } catch (err) {
        setError((err as Error).message);
      }
    })();
  }, []);

  return html`<${Page} title="Teammates">
    ${error ? html`<${Failure} text=${error} />` : null}
    ${results === null
      ? html`<${Loading} />`
      : !results.length
        ? html`<${Empty} text='No teammate jobs. Add a job with "person" to schedule.json.' />`
        : results.map((r) => (r.run ? html`<${Teammate} r=${r} />` : html`<section><h2>${r.job.person}</h2><${Empty} text="No result yet." /></section>`))}
  <//>`;
}
