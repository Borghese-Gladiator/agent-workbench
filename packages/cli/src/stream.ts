const decoder = new TextDecoder();

export type StreamDeps = { port: () => Promise<number>; log: (line: string) => void; tries?: number; retryMs?: number };

async function once(deps: StreamDeps, path: string, body: object, onResult: (r: any) => number): Promise<number> {
  const res = await fetch(`http://127.0.0.1:${await deps.port()}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error(`awb: ${(await res.json()).error}`);
    return 1;
  }
  let buf = "";
  let code = 1;
  for await (const chunk of res.body!) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const text = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!text) continue;
      const msg = JSON.parse(text);
      if (msg.log) deps.log(`awb: ${msg.log}`);
      if (msg.error && msg.table) {
        console.error(`awb: ${msg.error}`);
        console.log(msg.table);
      } else if (msg.error) console.error(`awb: ${msg.error}`);
      if (msg.result) code = onResult(msg.result);
    }
  }
  return code;
}

export async function streamNdjson(deps: StreamDeps, path: string, body: object, onResult: (r: any) => number): Promise<number> {
  const tries = deps.tries ?? 4;
  for (let i = 1; ; i++) {
    try {
      return await once(deps, path, body, onResult);
    } catch (err) {
      const reason = (err as Error).message || String(err);
      if (i >= tries) {
        console.error(`awb: the stream stopped ${i} times (${reason}); the daemon may still do the work, see awb logs`);
        return 1;
      }
      console.error(`awb: the stream stopped (${reason}); asking the daemon for the result again`);
      await new Promise((r) => setTimeout(r, deps.retryMs ?? 2000));
    }
  }
}
