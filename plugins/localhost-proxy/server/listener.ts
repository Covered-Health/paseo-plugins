import { createProxy } from "./proxy.ts";

export function proxyListener(lookup: Parameters<typeof createProxy>[0]) {
  let current: { port: number; proxy: ReturnType<typeof createProxy> } | undefined;
  let pending: Promise<unknown> = Promise.resolve();
  return {
    listen(port: number): Promise<number> {
      const next = pending.catch(() => {}).then(async () => {
        if (current?.port === port) return port;
        const proxy = createProxy(lookup);
        await new Promise<void>((resolve, reject) => {
          proxy.server.once("error", reject);
          proxy.server.listen(port, "127.0.0.1", () => {
            proxy.server.removeListener("error", reject);
            resolve();
          });
        });
        const address = proxy.server.address();
        if (!address || typeof address === "string") throw new Error("Proxy did not bind a TCP port.");
        const previous = current;
        current = { port: address.port, proxy };
        await previous?.proxy.close();
        return current.port;
      });
      pending = next;
      return next;
    },
    async close() {
      await pending.catch(() => {});
      await current?.proxy.close();
    },
  };
}
