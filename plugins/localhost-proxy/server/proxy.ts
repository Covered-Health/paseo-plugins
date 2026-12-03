import { createServer, request, type IncomingHttpHeaders } from "node:http";
import type { Duplex } from "node:stream";

function headers(source: IncomingHttpHeaders) {
  const result = { ...source };
  const hop = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", ...(source.connection || "").toLowerCase().split(/\s*,\s*/)];
  for (const key of hop) delete result[key];
  return result;
}

export function createProxy(lookup: (host: string) => Promise<number | null>) {
  let closing: Promise<void> | undefined;
  const sockets = new Set<Duplex>();
  const track = (socket: Duplex) => {
    sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.once("close", () => sockets.delete(socket));
  };
  async function resolve(hostHeader: string | undefined) {
    const host = (hostHeader || "").toLowerCase().replace(/:\d+$/, "");
    return lookup(host);
  }
  const server = createServer(async (req, res) => {
    try {
      const port = await resolve(req.headers.host);
      if (!port) { res.writeHead(404).end("No running script at this hostname.\n"); return; }
      if (req.destroyed) return;
      const upstream = request({ hostname: "localhost", port, method: req.method, path: req.url, headers: headers(req.headers) }, (reply) => {
        res.writeHead(reply.statusCode || 502, headers(reply.headers));
        reply.on("error", () => res.destroy());
        reply.pipe(res);
      });
      upstream.setTimeout(30_000, () => upstream.destroy(new Error("Upstream timeout")));
      upstream.on("error", () => {
        if (res.headersSent) res.destroy();
        else res.writeHead(502).end("Script is unavailable.\n");
      });
      res.on("close", () => upstream.destroy());
      req.on("error", () => upstream.destroy());
      req.pipe(upstream);
    } catch { res.writeHead(502).end("Could not look up the script.\n"); }
  });
  server.on("connection", track);
  server.on("upgrade", async (req, socket, head) => {
    try {
      const port = await resolve(req.headers.host);
      if (!port) { socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); return; }
      if (socket.destroyed) return;
      const upstream = request({ hostname: "localhost", port, path: req.url, headers: {
        ...headers(req.headers), connection: "Upgrade", upgrade: req.headers.upgrade,
      } });
      const fail = () => socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      upstream.setTimeout(5000, () => upstream.destroy(new Error("Upgrade timeout")));
      upstream.on("error", fail);
      socket.once("close", () => upstream.destroy());
      upstream.on("response", (reply) => { reply.resume(); fail(); });
      upstream.on("upgrade", (reply, remote, remoteHead) => {
        track(remote);
        upstream.setTimeout(0);
        if (socket.destroyed) { remote.destroy(); return; }
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${reply.rawHeaders.reduce((text, value, i) => text + (i % 2 ? `${value}\r\n` : `${value}: `), "")}\r\n`);
        if (remoteHead.length) socket.write(remoteHead);
        if (head.length) remote.write(head);
        socket.on("close", () => remote.destroy());
        remote.on("close", () => socket.destroy());
        socket.pipe(remote).pipe(socket);
      });
      upstream.end();
    } catch { socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); }
  });
  return { server, close: () => closing ??= new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    for (const socket of sockets) socket.destroy();
  }) };
}
