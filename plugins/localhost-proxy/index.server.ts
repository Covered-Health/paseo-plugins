import type { PluginServerContext } from "@getpaseo/plugin/server";
import { homedir } from "node:os";
import { join } from "node:path";
import { preferences, scripts } from "./shared/contracts.ts";
import { scriptUrl, scriptLookup } from "./server/scripts.ts";
import { proxyListener } from "./server/listener.ts";
import { scriptEnvironment } from "./server/environment.ts";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(preferences);
  const lookup = scriptLookup(process.env.PASEO_HOME || join(homedir(), ".paseo"));
  const listener = proxyListener(lookup.resolve);
  const reportError = (error: unknown) => console.error("Localhost proxy could not apply port setting", error);
  const unsubscribe = settings.subscribe(async (state) => {
    if (state.status === "ready") await listener.listen(state.values.port).catch(reportError);
  });
  const initial = settings.read().then(async (state) => {
    if (state.status === "ready") await listener.listen(state.values.port);
  }).catch(reportError);
  server.handle(scripts, async ({ workspaceId }) => {
    const entries = await lookup.list(workspaceId);
    const state = await settings.read();
    if (state.status !== "ready") throw new Error(state.error);
    const port = await listener.listen(state.values.port);
    return entries.flatMap((script) => {
      const url = scriptUrl(script, port);
      return script.lifecycle === "running" && script.port !== null && url ? [{ name: script.scriptName, url }] : [];
    });
  });
  async function environment(workspaceId: string, name: string | null, env: Record<string, string>) {
    const entries = await lookup.list(workspaceId);
    const state = await settings.read();
    if (state.status !== "ready") throw new Error(state.error);
    const port = await listener.listen(state.values.port);
    return scriptEnvironment(entries, name, port, env, state.values.envPrefix);
  }
  const removeTerminalHook = server.addHook("terminal.create.before", async ({ request }) => {
    if (request.source !== "script" && request.source !== "worktree") return;
    return { ...request, env: await environment(request.workspaceId, request.source === "script" ? request.name : null, request.env) };
  });
  const removeCommandHook = server.addHook("command.run.before", async ({ request }) => {
    if (!request.workspaceId) return;
    return { ...request, env: await environment(request.workspaceId, null, request.env) };
  });
  return async () => { unsubscribe(); removeTerminalHook(); removeCommandHook(); await initial; await listener.close(); };
}
