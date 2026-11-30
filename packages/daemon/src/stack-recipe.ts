import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { sectionOf } from "./run-md.ts";

export type Service = { name: string; cwd: string; ready: string; timeoutSec: number; start: string };
export type Step = { cwd: string; cmd: string };
export type Workaround = { name: string; cwd: string; when: "before" | "after"; apply: string; undo: string };
export type Check = { name: string; setup: string | null; hint: string };
export type Recipe = {
  repos: Record<string, string>;
  preflight: Step[];
  services: Service[];
  seed: Step | null;
  workarounds: Workaround[];
  verify: Step[];
  checks: Check[];
};
export type Vars = { repo: Record<string, string>; state: Record<string, string>; home: string };

const BLOCK = /```\w*\n([\s\S]*?)```/g;

const blocks = (text: string) => [...text.matchAll(BLOCK)].map((m) => m[1].trim());
const labeled = (text: string, label: string) => text.match(new RegExp("```" + label + "\\n([\\s\\S]*?)```"))?.[1].trim();
const prose = (text: string) => text.replace(BLOCK, "");
const field = (text: string, key: string) => prose(text).match(new RegExp(`^${key}:\\s*(.+?)\\s*$`, "m"))?.[1];

function subsections(section: string | undefined): [string, string][] {
  return (section ?? "")
    .split(/^###\s+/m)
    .slice(1)
    .map((s) => {
      const i = s.indexOf("\n");
      return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), s.slice(i + 1)];
    });
}

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const untilde = (p: string) => (p === "~" || p.startsWith("~/") ? join(homedir(), p.slice(1)) : resolve(p));

export function parseRecipe(text: string): Recipe {
  const repos: Record<string, string> = {};
  for (const line of (sectionOf(text, "repos") ?? "").split("\n")) {
    const m = line.match(/^\s*[-*]?\s*([\w-]+):\s*(\S+)\s*$/);
    if (m) repos[m[1]] = untilde(m[2]);
  }
  const names = Object.keys(repos);
  if (!names.length) throw new Error("recipe has no '## repos' lines like 'app: ~/path/to/worktree'");
  const repoName = (given: string | undefined, where: string) => {
    const name = given ?? names[0];
    if (!repos[name]) throw new Error(`${where}: cwd '${name}' is not in '## repos'`);
    return name;
  };

  const steps = (name: string): Step[] => {
    const body = sectionOf(text, name);
    if (!body) return [];
    const cwd = repoName(field(body, "cwd"), `'## ${name}'`);
    return blocks(body).map((cmd) => ({ cwd, cmd }));
  };

  const services = subsections(sectionOf(text, "services")).map(([name, body]): Service => {
    const ready = field(body, "ready");
    if (!ready) throw new Error(`service '${name}' has no 'ready:' line`);
    const start = blocks(body)[0];
    if (!start) throw new Error(`service '${name}' has no \`\`\`sh block with the start command`);
    return { name, cwd: repoName(field(body, "cwd"), `service '${name}'`), ready, timeoutSec: Number(field(body, "timeout") ?? 120), start };
  });
  if (!services.length) throw new Error("recipe has no '### <name>' service under '## services'");

  const seedText = sectionOf(text, "seed");
  const seedCmd = seedText ? blocks(seedText)[0] : undefined;
  const seed = seedCmd ? { cwd: repoName(field(seedText!, "cwd"), "seed"), cmd: seedCmd } : null;

  const workarounds = subsections(sectionOf(text, "workarounds")).map(([name, body]): Workaround => {
    const apply = labeled(body, "apply");
    const undo = labeled(body, "undo");
    if (!apply || !undo) throw new Error(`workaround '${name}' needs an \`\`\`apply block and an \`\`\`undo block`);
    const when = field(body, "when") ?? "after";
    if (when !== "before" && when !== "after") throw new Error(`workaround '${name}': when must be 'before' or 'after', not '${when}'`);
    return { name, cwd: repoName(field(body, "cwd"), `workaround '${name}'`), when, apply, undo };
  });

  const checks = subsections(sectionOf(text, "checks")).map(([name, body]): Check => ({
    name,
    setup: blocks(body)[0] ?? null,
    hint: prose(body).trim(),
  }));
  if (!checks.length) throw new Error("recipe has no '### <state>' check under '## checks'");

  for (const m of text.matchAll(/\{repo\.([\w-]+)\}/g)) if (!repos[m[1]]) throw new Error(`recipe uses {repo.${m[1]}} but '## repos' has no ${m[1]}`);
  return { repos, preflight: steps("preflight"), services, seed, workarounds, verify: steps("verify"), checks };
}

export function expand(s: string, vars: Vars): string {
  return s.replace(/\{(?:repo|state)\.([\w-]+)\}|\{home\}/g, (all, key: string | undefined) => {
    if (all === "{home}") return vars.home;
    const table = all.startsWith("{repo.") ? vars.repo : vars.state;
    if (!(key! in table)) throw new Error(`recipe uses ${all} but it has no value`);
    return table[key!];
  });
}
