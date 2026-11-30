import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run, startService, waitService } from "./process.ts";
import { expand, slug, type Recipe, type Vars } from "./stack-recipe.ts";

export type Evidence = {
  recipe: string;
  folder: string;
  services: { name: string; ready: boolean }[];
  state: Record<string, string>;
  workarounds: { name: string; applied: boolean; undone: boolean }[];
  checks: { name: string; screenshot: string | null }[];
};
export type ValidateGate = { pass: boolean; reasons: string[] };

export const screenshotPath = (folder: string, check: string) => join(folder, "screenshots", `${slug(check)}.png`);

export function validateGate(e: Evidence): ValidateGate {
  const reasons = [
    ...e.services.filter((s) => !s.ready).map((s) => `service ${s.name} is not ready`),
    ...e.workarounds.filter((w) => w.applied && !w.undone).map((w) => `workaround ${w.name} is not undone`),
    ...e.checks.filter((c) => !c.screenshot).map((c) => `no screenshot for check ${c.name}`),
  ];
  return { pass: reasons.length === 0, reasons };
}

export type Validation = {
  evidence: () => Evidence;
  setup: (check: string) => Promise<void>;
  stop: () => Promise<{ evidence: Evidence; gate: ValidateGate }>;
};

export async function startValidation(
  name: string,
  recipe: Recipe,
  opts: { home: string; folder: string; log: (msg: string) => void; signal?: AbortSignal },
): Promise<Validation> {
  const { folder, log } = opts;
  mkdirSync(join(folder, "stack"), { recursive: true });
  mkdirSync(join(folder, "screenshots"), { recursive: true });
  const vars: Vars = { repo: recipe.repos, state: {}, home: opts.home };
  const services = recipe.services.map((s) => ({ name: s.name, ready: false }));
  const workarounds = recipe.workarounds.map((w) => ({ name: w.name, applied: false, undone: false }));
  const stops: (() => void)[] = [];
  const sh = (cmd: string, repo: string) => run("sh", ["-c", expand(cmd, vars)], recipe.repos[repo], undefined, 600_000, opts.signal);

  const evidence = (): Evidence => ({
    recipe: name,
    folder,
    services,
    state: vars.state,
    workarounds,
    checks: recipe.checks.map((c) => ({ name: c.name, screenshot: existsSync(screenshotPath(folder, c.name)) ? screenshotPath(folder, c.name) : null })),
  });

  const stop = async () => {
    for (let i = recipe.workarounds.length - 1; i >= 0; i--) {
      const w = recipe.workarounds[i];
      if (!workarounds[i].applied || workarounds[i].undone) continue;
      const r = await run("sh", ["-c", expand(w.undo, vars)], recipe.repos[w.cwd], undefined, 600_000);
      workarounds[i].undone = r.code === 0;
      if (r.code !== 0) log(`undo ${w.name} failed: ${r.out.trim().slice(-300)}`);
    }
    for (const s of stops.splice(0).reverse()) s();
    const e = evidence();
    writeFileSync(join(folder, "stack.json"), JSON.stringify(e, null, 2));
    return { evidence: e, gate: validateGate(e) };
  };

  const applyWorkarounds = async (when: "before" | "after") => {
    for (const [i, w] of recipe.workarounds.entries()) {
      if (w.when !== when) continue;
      log(`apply ${w.name}`);
      workarounds[i].applied = true;
      const r = await sh(w.apply, w.cwd);
      if (r.code !== 0) throw new Error(`workaround ${w.name} failed: ${r.out.trim().slice(-500)}`);
    }
  };

  try {
    for (const p of recipe.preflight) {
      log(`preflight: ${p.cmd.split("\n")[0]}`);
      const r = await sh(p.cmd, p.cwd);
      if (r.code !== 0) throw new Error(`environment problem, not a feature failure: preflight failed: ${r.out.trim().slice(-500)}`);
    }
    await applyWorkarounds("before");
    for (const [i, s] of recipe.services.entries()) {
      log(`start ${s.name}`);
      stops.push(startService(expand(s.start, vars), recipe.repos[s.cwd], join(folder, "stack", `${slug(s.name)}.log`)));
      await waitService(expand(s.ready, vars), recipe.repos[s.cwd], s.timeoutSec * 1000, opts.signal);
      services[i].ready = true;
    }
    if (recipe.seed) {
      log("seed");
      const r = await sh(recipe.seed.cmd, recipe.seed.cwd);
      if (r.code !== 0) throw new Error(`seed failed: ${r.out.trim().slice(-500)}`);
      for (const m of (r.stdout ?? "").matchAll(/^([\w-]+)=(.*)$/gm)) vars.state[m[1]] = m[2].trim();
    }
    await applyWorkarounds("after");
    for (const v of recipe.verify) {
      log(`verify: ${v.cmd.split("\n")[0]}`);
      const r = await sh(v.cmd, v.cwd);
      if (r.code !== 0) throw new Error(`verify failed, the data did not land: ${r.out.trim().slice(-500)}`);
    }
  } catch (err) {
    await stop();
    throw err;
  }
  writeFileSync(join(folder, "stack.json"), JSON.stringify(evidence(), null, 2));

  return {
    evidence,
    stop,
    setup: async (check) => {
      const c = recipe.checks.find((x) => x.name === check || slug(x.name) === slug(check));
      if (!c) throw new Error(`no check ${check}; checks are: ${recipe.checks.map((x) => x.name).join(", ")}`);
      if (!c.setup) return;
      log(`setup ${c.name}`);
      const cwd = recipe.repos[Object.keys(recipe.repos)[0]];
      const r = await run("sh", ["-c", expand(c.setup, vars)], cwd, undefined, 600_000);
      if (r.code !== 0) throw new Error(`setup of ${c.name} failed: ${r.out.trim().slice(-500)}`);
      for (const m of (r.stdout ?? "").matchAll(/^([\w-]+)=(.*)$/gm)) vars.state[m[1]] = m[2].trim();
    },
  };
}
