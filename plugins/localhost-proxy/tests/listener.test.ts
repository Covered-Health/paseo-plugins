import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { preferences } from "../shared/contracts.ts";
import { proxyListener } from "../server/listener.ts";

function status(port: number) {
  return new Promise<number>((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port }, (response) => {
      response.resume();
      response.once("end", () => resolve(response.statusCode!));
    });
    req.once("error", reject);
    req.end();
  });
}

test("port defaults preserve existing settings and reject invalid ports", () => {
  assert.deepEqual(preferences.schema.parse({ defaultAction: "paseo" }), { defaultAction: "paseo", port: 6768, envPrefix: "PROXY" });
  assert.equal(preferences.schema.parse({ port: 8080 }).port, 8080);
  assert.equal(preferences.schema.parse({ envPrefix: "PASEO" }).envPrefix, "PASEO");
  assert.equal(preferences.schema.safeParse({ envPrefix: "INVALID" }).success, false);
  for (const port of [0, -1, 65536, 12.5, "8080", NaN]) {
    assert.equal(preferences.schema.safeParse({ port }).success, false);
  }
});

test("listener changes ports, serializes saves, preserves the old listener on conflict, and recovers", async (t) => {
  const listener = proxyListener(async () => null);
  t.after(() => listener.close());
  const first = await listener.listen(0);
  assert.equal(await listener.listen(first), first);
  assert.equal(await status(first), 404);
  const blocker = createServer();
  blocker.listen(0, "127.0.0.1");
  await once(blocker, "listening");
  t.after(() => blocker.close());
  const address = blocker.address();
  assert.ok(address && typeof address !== "string");
  await assert.rejects(listener.listen(address.port), { code: "EADDRINUSE" });
  assert.equal(await status(first), 404);
  await new Promise<void>((resolve) => blocker.close(() => resolve()));
  const changes = await Promise.all([listener.listen(address.port), listener.listen(address.port)]);
  assert.deepEqual(changes, [address.port, address.port]);
  assert.equal(await status(address.port), 404);
  await assert.rejects(status(first));
  await listener.close();
  await assert.rejects(status(address.port));
});
