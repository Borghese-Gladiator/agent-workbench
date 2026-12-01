import { html, useEffect, useRef, useState } from "./vendor/htm-preact.js";
import { Branch, Chip, Empty, Failure, get, Id, Loading, Page, post, repoName, Seg, usd, type Data, type Json } from "./components.ts";
import { costlyFailures, filterTasks, splitStacks, stackCost, stackProgress, stepStates } from "./select.ts";
import { STATUS } from "./tasks.ts";

function EditModal({ st, t, onSaved }: { st: Json; t: Json; onSaved: () => void }) {
  const dlg = useRef<HTMLDialogElement | null>(null);
  const [title, setTitle] = useState<string>(t.title);
  const [context, setContext] = useState<string>(t.context ?? "");
  const [description, setDescription] = useState<string>(t.description ?? "");
  const [claims, setClaims] = useState<string>(t.claims.map((c: Json) => c.id + ": " + c.text).join("\n"));
  const [msg, setMsg] = useState("");
  const open = () => {
    setTitle(t.title);
    setContext(t.context ?? "");
    setDescription(t.description ?? "");
    setClaims(t.claims.map((c: Json) => c.id + ": " + c.text).join("\n"));
    setMsg("");
    dlg.current?.showModal();
  };
  const save = async (e: Event) => {
    e.preventDefault();
    const parsed = claims
      .split("\n")
      .map((l) => l.match(/^\s*(C\d+)\s*:\s*(.+)$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map((m) => ({ id: m[1], text: m[2], proof: t.claims.find((o: Json) => o.id === m[1])?.proof }));
    try {
      await post("/api/stacks", {
        stackId: st.id,
        version: st.version,
        repo: st.repo,
        branch: st.tasks[0].branch,
        base: st.base,
        tasks: st.tasks.map((x: Json) => (x.id === t.id
            ? { id: x.id, title, context, description, claims: parsed }
            : { id: x.id, title: x.title, context: x.context, description: x.description, claims: x.claims })),
      });
      dlg.current?.close();
      onSaved();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  return html`<button onClick=${open} aria-label=${"Edit " + t.title}>Edit</button>
    <dialog ref=${dlg} aria-label="Edit task" onClick=${(e: MouseEvent) => e.target === dlg.current && dlg.current?.close()}>
      <form class="body" onSubmit=${save}>
        <h3>Edit task</h3>
        <label>Title<input name="title" value=${title} onInput=${(e: Event) => setTitle((e.target as HTMLInputElement).value)} /></label>
        <label>Context, the reason for the work
          <textarea name="context" rows="3" value=${context} onInput=${(e: Event) => setContext((e.target as HTMLTextAreaElement).value)}></textarea>
        </label>
        <label>Description, what changes in the code
          <textarea name="description" rows="3" value=${description} onInput=${(e: Event) => setDescription((e.target as HTMLTextAreaElement).value)}></textarea>
        </label>
        <label>Claims, one a line, like <code>C1: text</code>
          <textarea name="claims" rows="8" value=${claims} onInput=${(e: Event) => setClaims((e.target as HTMLTextAreaElement).value)}></textarea>
        </label>
        ${msg ? html`<p class="FAIL" role="alert">${msg}</p>` : null}
        <div class="actions"><button type="button" onClick=${() => dlg.current?.close()}>Cancel</button><button class="primary">Save</button></div>
      </form>
    </dialog>`;
}

const STEP: Record<string, string> = { done: "done", running: "doing", failed: "failed", blocked: "Blocked", waiting: "waiting" };

function Progress({ tasks }: { tasks: Json[] }) {
  const { finished, total, current } = stackProgress(tasks);
  return html`<p class="muted"><progress max=${total} value=${finished} aria-label="Stack progress"></progress> ${finished} of ${total} tasks done${current ? html` · now: <a href=${"#/task/" + current.id}>${current.title}</a>` : null}</p>`;
}

const KEY = "awb.archivedStacks";
const readArchived = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { return new Set(); }
};

function StackPanel({ st, d, costly, onSaved, action, rows }: { st: Json; d: Data; costly: Set<string>; onSaved: () => void; action: unknown; rows: Json[] }) {
  const steps = stepStates(st.tasks);
  const many = st.tasks.length > 1;
  return html`<section class="panel" key=${st.id + ":" + st.version}>
    <div class="panel-head">
      <h3>${many ? html`${repoName(st.repo)} <span class="muted">· base <span class="mono">${st.base}</span> · version ${st.version} · <${Id} v=${st.id} /></span>` : st.tasks[0]?.title}</h3>
      ${action}
    </div>
    ${many
      ? html`<${Progress} tasks=${st.tasks} />
    <p class="muted">Stack cost <b class="mono">${usd(stackCost(st.tasks, d.taskUsd))} USD</b></p>`
      : null}
    ${st.tasks.length
      ? html`<table class="list">
          <thead><tr><th>#</th><th>State</th><th>Task</th><th>Branch</th><th class="num">USD</th><th>PR</th><th></th></tr></thead>
          <tbody>${rows.map(
            (t: Json) => {
              const i = st.tasks.indexOf(t);
              return html`<tr>
              <td class="muted">${i + 1}</td>
              <td class="nowrap"><${Chip} s=${STEP[steps[i]]} label=${steps[i]} /></td>
              <td><a href=${"#/task/" + t.id}>${t.title}</a>${t.fail_reason ? html`<span class="note FAIL">${t.fail_reason}</span>` : null}</td>
              <td><${Branch} b=${t.branch} /></td>
              <td class="mono num">${usd(d.taskUsd[t.id])}${costly.has(t.id) ? html`<span class="note FAIL">costly failure</span>` : null}</td>
              <td class="pr">${t.pr_url ? html`<a href=${t.pr_url} target="_blank">#${t.pr_number}</a>` : null}</td>
              <td class="end">${t.status === "waiting" ? html`<${EditModal} st=${st} t=${t} onSaved=${onSaved} />` : null}</td>
            </tr>`;
            },
          )}</tbody>
        </table>`
      : html`<p class="muted">This stack has no tasks.</p>`}
  </section>`;
}

export function Stacks({ d }: { d: Data }) {
  const [list, setList] = useState<Json[] | null>(null);
  const [error, setError] = useState("");
  const [archived, setArchived] = useState(readArchived);
  const [status, setStatus] = useState("all");
  const load = () => get("/api/stacks").then(setList, (e: Error) => setError(e.message));
  useEffect(() => void load(), []);
  if (error) return html`<${Page} title="Stacks"><${Failure} text=${error} /><//>`;
  if (!list) return html`<${Page} title="Stacks"><${Loading} /><//>`;
  const costly = costlyFailures(list.flatMap((st) => st.tasks), d.taskUsd);
  const saved = async () => {
    await d.reload();
    await load();
  };
  const toggle = (id: string) => {
    const next = new Set(archived);
    next.has(id) ? next.delete(id) : next.add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...next])); } catch {}
    setArchived(next);
  };
  const { shown, hidden } = splitStacks(list, archived);
  const rowsOf = (st: Json) => filterTasks(st.tasks, "", status);
  const matching = shown.filter((st) => rowsOf(st).length || status === "all");
  const count = matching.reduce((n, st) => n + rowsOf(st).length, 0);
  return html`<${Page} title="Stacks">
    <div class="toolbar">
      <${Seg} label="Status" value=${status} options=${STATUS} onPick=${setStatus} />
      <span class="muted">${count} ${count === 1 ? "task" : "tasks"}</span>
    </div>
    ${matching.length ? null : html`<${Empty} text=${!list.length ? "No stacks yet." : shown.length ? "No task matches." : "Every stack is archived."} />`}
    ${matching.map((st) => html`<${StackPanel} st=${st} rows=${rowsOf(st)} d=${d} costly=${costly} onSaved=${saved} action=${html`<button onClick=${() => toggle(st.id)} aria-label=${"Archive stack " + st.id.slice(0, 8)}>Archive</button>`} />`)}
    ${hidden.length
      ? html`<details><summary>Archived (${hidden.length})</summary>
          ${hidden.map((st) => html`<${StackPanel} st=${st} rows=${st.tasks} d=${d} costly=${costly} onSaved=${saved} action=${archived.has(st.id) ? html`<button onClick=${() => toggle(st.id)} aria-label=${"Restore stack " + st.id.slice(0, 8)}>Restore</button>` : null} />`)}
        </details>`
      : null}
  <//>`;
}
