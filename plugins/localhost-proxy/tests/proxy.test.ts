import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { createProxy } from "../server/proxy.ts";
import { isProxyHost, scriptUrl, type Script } from "../server/scripts.ts";

const host = "frontend--feature-login--app.localhost";
async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return address.port;
}
function get(port: number, host: string, path = "/", method = "GET", body = "") {
  return new Promise<{ status: number; body: string; headers: import("node:http").IncomingHttpHeaders }>((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port, path, method, headers: { host, origin: `http://${host}`, "content-length": Buffer.byteLength(body) } }, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (chunk) => text += chunk);
      res.on("end", () => resolve({ status: res.statusCode!, body: text, headers: res.headers }));
    });
    req.on("error", reject); req.end(body);
  });
}

test("URLs use Paseo's generated slug verbatim and reject non-proxy script names", () => {
  const script: Script = { scriptName: "frontend", hostname: host, lifecycle: "running", port: 5173 };
  assert.equal(scriptUrl(script, 8080), `http://${host}:8080`);
  assert.equal(scriptUrl({ ...script, hostname: "frontend" }, 8080), null);
  for (const value of ["evil.example", "localhost.evil.com", "foo.localhost:123", "a".repeat(64) + ".localhost"]) {
    assert.equal(isProxyHost(value), false);
  }
});

test("HTTP preserves OAuth host, origin, path, cookies and body; follows changed ports and stops", async (t) => {
  const upstream = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => body += chunk);
    req.on("end", () => {
      res.setHeader("set-cookie", ["session=abc; Path=/; HttpOnly", "csrf=xyz; Path=/"]);
      res.end(JSON.stringify({ host: req.headers.host, origin: req.headers.origin, url: req.url, method: req.method, body }));
    });
  });
  const first = await listen(upstream);
  t.after(() => upstream.close());
  const script: Script = { scriptName: "frontend", hostname: host, lifecycle: "running", port: first };
  let lookups = 0;
  const proxy = createProxy(async (hostname) => {
    if (hostname !== host) return null;
    lookups++;
    return script.lifecycle === "running" ? script.port : null;
  });
  const port = await listen(proxy.server);
  t.after(() => proxy.close());
  const externalHost = `${host}:${port}`;
  const result = await get(port, externalHost, "/oauth/callback?code=abc", "POST", "token=123");
  assert.equal(result.status, 200);
  assert.deepEqual(JSON.parse(result.body), { host: externalHost, origin: `http://${externalHost}`, url: "/oauth/callback?code=abc", method: "POST", body: "token=123" });
  assert.equal(result.headers["set-cookie"]?.length, 2);
  assert.equal((await get(port, "unrelated.example")).status, 404);
  assert.equal(lookups, 1);
  const next = createServer((_req, res) => res.end("restarted"));
  script.port = await listen(next);
  t.after(() => next.close());
  assert.equal((await get(port, host)).body, "restarted");
  script.lifecycle = "stopped";
  assert.equal((await get(port, host)).status, 404);
  script.lifecycle = "running";
  await new Promise<void>((resolve) => next.close(() => resolve()));
  assert.equal((await get(port, host)).status, 502);
});

test("lookup errors return 502", async (t) => {
  const proxy = createProxy(async () => { throw new Error("Daemon unavailable"); });
  const port = await listen(proxy.server);
  t.after(() => proxy.close());
  assert.equal((await get(port, host)).status, 502);
});

test("upgrade has one owner and pipes initial bytes and later traffic in both directions", async (t) => {
  const upstream = createServer();
  let upgrades = 0;
  upstream.on("upgrade", (_req, socket, head) => {
    upgrades++;
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nhello");
    if (head.length) socket.write(head);
    socket.pipe(socket);
  });
  const upstreamPort = await listen(upstream);
  t.after(() => upstream.close());
  const proxy = createProxy(async () => upstreamPort);
  const port = await listen(proxy.server);
  t.after(() => proxy.close());
  const socket = connect(port, "127.0.0.1");
  t.after(() => socket.destroy());
  await once(socket, "connect");
  const received = new Promise<void>((resolve, reject) => {
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString();
      if (text.includes("hello") && text.includes("initial")) {
        assert.equal((text.match(/101 Switching Protocols/g) || []).length, 1);
        assert.equal(upgrades, 1);
        resolve();
      }
    });
    socket.on("error", reject);
  });
  socket.write(`GET /hmr HTTP/1.1\r\nHost: ${host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\ninitial`);
  await received;
  const echo = once(socket, "data");
  socket.write("later");
  assert.equal((await echo)[0].toString(), "later");
  const closed = once(socket, "close");
  await proxy.close();
  await closed;
});
