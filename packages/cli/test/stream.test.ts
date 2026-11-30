import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { streamNdjson } from "../src/stream.ts";

const listen = async (body: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void): Promise<Server> => {
  const server = createServer(body);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return server;
};

const portOf = (s: Server) => async () => (s.address() as AddressInfo).port;

test("the stream retries a stopped body, and a second request gets the result", async () => {
  let calls = 0;
  const server = await listen((_req, res) => {
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    if (calls++ === 0) {
      res.write(JSON.stringify({ log: "still working" }) + "\n");
      setTimeout(() => res.destroy(new Error("UND_ERR_BODY_TIMEOUT")), 10);
      return;
    }
    res.write(JSON.stringify({ log: "the proof is running; waiting for its result" }) + "\n");
    res.end(JSON.stringify({ result: { pass: true, table: "C1 PASS" } }) + "\n");
  });
  const logs: string[] = [];
  try {
    const code = await streamNdjson(
      { port: portOf(server), log: (l) => logs.push(l), retryMs: 10 },
      "/api/prove",
      {},
      (r) => (r.pass ? 0 : 1),
    );
    assert.equal(code, 0);
    assert.equal(calls, 2);
    assert.deepEqual(logs, ["awb: still working", "awb: the proof is running; waiting for its result"]);
  } finally {
    server.close();
  }
});

test("the stream stops after the last try and names the cause", async () => {
  const server = await listen((_req, res) => {
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    res.destroy(new Error("socket hang up"));
  });
  const errors: string[] = [];
  const print = console.error;
  console.error = (...a: unknown[]) => errors.push(a.map(String).join(" "));
  try {
    const code = await streamNdjson({ port: portOf(server), log: () => {}, tries: 2, retryMs: 10 }, "/api/prove", {}, () => 0);
    assert.equal(code, 1);
    assert.match(errors.at(-1)!, /the stream stopped 2 times \(fetch failed\)/);
  } finally {
    console.error = print;
    server.close();
  }
});

test("an HTTP error reply prints the daemon message and does not retry", async () => {
  let calls = 0;
  const server = await listen((_req, res) => {
    calls++;
    res.writeHead(409, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "task t1 is done" }));
  });
  const errors: string[] = [];
  const print = console.error;
  console.error = (...a: unknown[]) => errors.push(a.map(String).join(" "));
  try {
    assert.equal(await streamNdjson({ port: portOf(server), log: () => {} }, "/api/prove", {}, () => 0), 1);
    assert.equal(calls, 1);
    assert.deepEqual(errors, ["awb: task t1 is done"]);
  } finally {
    console.error = print;
    server.close();
  }
});
