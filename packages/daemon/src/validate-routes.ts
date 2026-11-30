import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { currentLimit } from "./config.ts";
import { parseRecipe, slug } from "./stack-recipe.ts";
import { startValidation, type Validation } from "./stack-run.ts";
import type { Log } from "./log.ts";

type Json = Record<string, any>;
type Live = { id: string; recipe: string; folder: string; validation: Validation; startedAt: string };

export const recipePath = (home: string, name: string) => join(home, "stacks", `${slug(name)}.md`);

export function validateRoutes(home: string, activeRuns: () => number, log: Log) {
  const live = new Map<string, Live>();

  return async (req: IncomingMessage, res: ServerResponse, url: URL, body: () => Promise<Json>): Promise<boolean> => {
    if (!url.pathname.startsWith("/api/validate")) return false;
    const send = (status: number, data: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const pick = (id: unknown) => (id ? live.get(String(id)) : live.size === 1 ? [...live.values()][0] : undefined);

    if (req.method === "GET" && url.pathname === "/api/validate") {
      send(200, [...live.values()].map((l) => ({ id: l.id, recipe: l.recipe, folder: l.folder, startedAt: l.startedAt, evidence: l.validation.evidence() })));
      return true;
    }

    if (req.method === "POST" && url.pathname === "/api/validate") {
      const b = await body();
      const file = recipePath(home, String(b.recipe ?? ""));
      if (!existsSync(file)) return send(404, { error: `no recipe: write ${file}` }), true;
      const same = [...live.values()].find((l) => l.recipe === b.recipe);
      if (same) return send(409, { error: `validation ${same.id} of recipe ${b.recipe} is running; its ports are fixed, so run awb validate stop first` }), true;
      if (activeRuns() + live.size >= currentLimit(home)) return send(409, { error: `${activeRuns() + live.size} stacks are running and the limit is ${currentLimit(home)}` }), true;
      let recipe;
      try {
        recipe = parseRecipe(readFileSync(file, "utf8"));
      } catch (err) {
        return send(400, { error: (err as Error).message }), true;
      }
      const id = randomUUID().slice(0, 8);
      const folder = join(home, "validations", `${slug(b.recipe)}-${id}`);
      mkdirSync(folder, { recursive: true });
      log("info", "validate", "start", { id, recipe: b.recipe, folder });
      try {
        const validation = await startValidation(b.recipe, recipe, { home, folder, log: (msg) => log("info", "validate", "step", { id, msg }) });
        live.set(id, { id, recipe: b.recipe, folder, validation, startedAt: new Date().toISOString() });
        send(201, { id, folder, checks: recipe.checks, evidence: validation.evidence() });
      } catch (err) {
        log("error", "validate", "error", { id, error: err });
        send(500, { error: (err as Error).message, folder });
      }
      return true;
    }

    if (req.method === "POST" && url.pathname === "/api/validate/setup") {
      const b = await body();
      const l = pick(b.id);
      if (!l) return send(404, { error: "no running validation" }), true;
      try {
        await l.validation.setup(String(b.check ?? ""));
        send(200, { evidence: l.validation.evidence() });
      } catch (err) {
        send(400, { error: (err as Error).message });
      }
      return true;
    }

    if (req.method === "POST" && url.pathname === "/api/validate/stop") {
      const b = await body();
      const l = pick(b.id);
      if (!l) return send(404, { error: "no running validation" }), true;
      live.delete(l.id);
      const r = await l.validation.stop();
      log(r.gate.pass ? "info" : "warn", "validate", "stop", { id: l.id, pass: r.gate.pass, reasons: r.gate.reasons });
      send(200, r);
      return true;
    }

    return false;
  };
}
