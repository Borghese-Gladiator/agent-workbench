import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateRoutes } from "../src/validate-routes.ts";

const recipe = (root: string) => `## repos
- app: ${root}

## services
### one
ready: test -f ${root}/one.ready
\`\`\`sh
touch ${root}/one.ready; sleep 30
\`\`\`

## seed
\`\`\`sh
echo company=AB12
\`\`\`

## checks
### Trial active
\`\`\`sh
echo plan=trial
\`\`\`
Look.
`;

async function setup(active = 0) {
  const home = mkdtempSync(join(tmpdir(), "awb-vr-"));
  const root = mkdtempSync(join(tmpdir(), "awb-vr-app-"));
  mkdirSync(join(home, "stacks"));
  writeFileSync(join(home, "stacks", "demo.md"), recipe(root));
  writeFileSync(join(home, "stacks", "bad.md"), "## nothing\n");
  const handle = validateRoutes(home, () => active, () => {});
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x");
    let raw = "";
    for await (const c of req) raw += c;
    const ok = await handle(req, res, url, async () => (raw ? JSON.parse(raw) : {}));
    if (!ok) res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: (await r.json()) as any };
  };
  return { home, root, call, close: () => server.close() };
}

test("start, setup, stop; a second start of the same recipe is 409", async () => {
  const s = await setup();
  try {
    assert.equal((await s.call("POST", "/api/validate", { recipe: "nope" })).status, 404);
    assert.equal((await s.call("POST", "/api/validate", { recipe: "bad" })).status, 400);
    const a = await s.call("POST", "/api/validate", { recipe: "demo" });
    assert.equal(a.status, 201);
    assert.equal(a.json.evidence.state.company, "AB12");
    assert.equal((await s.call("POST", "/api/validate", { recipe: "demo" })).status, 409);
    assert.equal((await s.call("GET", "/api/validate")).json.length, 1);
    const set = await s.call("POST", "/api/validate/setup", { check: "trial-active" });
    assert.equal(set.json.evidence.state.plan, "trial");
    assert.equal((await s.call("POST", "/api/validate/setup", { check: "zzz" })).status, 400);
    const stop = await s.call("POST", "/api/validate/stop", {});
    assert.equal(stop.status, 200);
    assert.equal(stop.json.gate.pass, false);
    assert.match(stop.json.gate.reasons[0], /no screenshot for check Trial active/);
    assert.equal(existsSync(join(a.json.folder, "stack.json")), true);
    assert.equal((await s.call("POST", "/api/validate/stop", {})).status, 404);
  } finally {
    s.close();
  }
});

test("the stack limit counts running task stacks", async () => {
  const s = await setup(99);
  try {
    const r = await s.call("POST", "/api/validate", { recipe: "demo" });
    assert.equal(r.status, 409);
    assert.match(r.json.error, /limit is/);
  } finally {
    s.close();
  }
});
