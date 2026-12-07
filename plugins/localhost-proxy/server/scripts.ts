import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";

const exec = promisify(execFile);
const listing = z.array(z.object({
  scriptName: z.string(), hostname: z.string(), lifecycle: z.enum(["running", "stopped"]),
  type: z.enum(["service", "script"]).optional(),
  port: z.number().int().min(1).max(65535).nullable(),
}));
export type Script = z.output<typeof listing>[number];
export function isProxyHost(host: string) {
  return host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+localhost$/.test(host);
}
export function scriptUrl(script: Script, port: number) {
  return isProxyHost(script.hostname) ? `http://${script.hostname}:${port}` : null;
}

export function scriptLookup(home: string) {
  const cache = new Map<string, { expires: number; result: Promise<Script[]> }>();
  const routes = new Map<string, string>();
  async function cli(args: string[]) {
    const { stdout } = await exec(process.env.PASEO_CLI || "paseo", [
      ...args, "--home", home, "--json",
    ], { timeout: 5000, maxBuffer: 1024 * 1024 });
    return JSON.parse(stdout);
  }
  function list(workspaceId: string) {
    const cached = cache.get(workspaceId);
    if (cached && cached.expires > Date.now()) return cached.result;
    for (const [id, entry] of cache) if (entry.expires <= Date.now()) cache.delete(id);
    if (cache.size >= 64) return Promise.reject(new Error("Too many script lookups. Try again shortly."));
    const result = cli(["script", "ls", "--workspace", workspaceId]).then((value) => {
      const entries = listing.parse(value);
      for (const script of entries) {
        if (script.type === "script") continue;
        const name = script.scriptName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, "") || "service";
        const suffix = createHash("sha256").update(`${workspaceId}\0${script.scriptName}`).digest("hex").slice(0, 20);
        script.hostname = `${name}--${suffix}.localhost`;
      }
      for (const [host, id] of routes) if (id === workspaceId) routes.delete(host);
      for (const script of entries) if (isProxyHost(script.hostname)) {
        const owner = routes.get(script.hostname);
        if (owner && owner !== workspaceId) throw new Error(`Duplicate script hostname: ${script.hostname}`);
        routes.set(script.hostname, workspaceId);
      }
      return entries;
    });
    cache.set(workspaceId, { expires: Date.now() + 1000, result });
    return result;
  }
  let discovery: { expires: number; result: Promise<void> } | undefined;
  async function discover() {
    const workspaces = z.array(z.object({ workspaceId: z.string() })).parse(await cli(["workspace", "ls", "--background"]));
    const ids = new Set(workspaces.map((workspace) => workspace.workspaceId));
    for (const [host, id] of routes) if (!ids.has(id)) routes.delete(host);
    // Limit CLI subprocesses while recovering routes after plugin restart.
    for (let i = 0; i < workspaces.length; i += 4) {
      const results = await Promise.allSettled(workspaces.slice(i, i + 4).map(({ workspaceId }) => list(workspaceId)));
      for (const result of results) if (result.status === "rejected") console.error("Could not discover workspace script routes", result.reason);
    }
  }
  return {
    list,
    async resolve(host: string) {
      if (!isProxyHost(host)) return null;
      if (!routes.has(host)) {
        if (!discovery || discovery.expires <= Date.now()) {
          discovery = { expires: Date.now() + 5000, result: discover() };
        }
        await discovery.result;
      }
      const workspaceId = routes.get(host);
      if (!workspaceId) return null;
      const matches = (await list(workspaceId)).filter((script) => script.hostname === host);
      const script = matches.length === 1 ? matches[0] : undefined;
      return script?.lifecycle === "running" ? script.port : null;
    },
  };
}
