import type { PluginClientContext } from "@getpaseo/plugin/client";
import { ScriptMenu } from "./client/menu.tsx";
import { Settings } from "./client/settings.tsx";
import { OpenInPaseo } from "./client/open.tsx";

export default function contribute(client: PluginClientContext) {
  const buttons = new Map<string, ReturnType<typeof client.addHeaderButton>>();
  const removeSettings = client.addSettingsScreen({ id: "preferences", title: "Service URLs", icon: "Server", Component: Settings });
  const removeScreen = client.addScreen({ id: "open", title: "Open service", Component: OpenInPaseo });
  let stopped = false;
  let release: (() => Promise<void>) | undefined;
  const remove = (id: string) => { buttons.get(id)?.remove(); buttons.delete(id); };
  const register = (workspace: { id: string; archivingAt: string | null }) => {
    if (workspace.archivingAt) { remove(workspace.id); return; }
    if (stopped || buttons.has(workspace.id)) return;
    buttons.set(workspace.id, client.addHeaderButton({
      id: "script-urls", workspaceId: workspace.id,
      button: { title: "Workspace services", label: "Services", icon: "Server", behavior: {
        kind: "popover", Content: (props) => <ScriptMenu {...props} openInPaseo={(url) => {
          client.openScreen({ screenId: "open", params: { workspaceId: props.workspaceId, url, requestId: String(Date.now()) } });
        }} />,
      } },
    }));
  };
  let generation = 0;
  const changed = new Set<string>();
  void client.paseo.workspaces.list({ subscribe: {} }).then(async ({ subscription }) => {
    if (stopped) { await subscription.release(); return; }
    release = () => subscription.release();
    subscription.subscribe({
      snapshot({ entries, pageInfo }) {
        const version = ++generation;
        changed.clear();
        for (const id of buttons.keys()) remove(id);
        for (const workspace of entries) register(workspace);
        void (async () => {
          let cursor = pageInfo.nextCursor;
          while (cursor && !stopped && version === generation) {
            const page = await client.paseo.workspaces.list({ page: { cursor, limit: 200 } });
            if (stopped || version !== generation) return;
            for (const workspace of page.entries) if (!changed.has(workspace.id)) register(workspace);
            cursor = page.pageInfo.nextCursor;
          }
        })().catch(console.error);
      },
      update(message) {
        if (message.type !== "workspace_update") return;
        const update = message.payload;
        changed.add(update.kind === "upsert" ? update.workspace.id : update.id);
        if (update.kind === "upsert") register(update.workspace);
        else remove(update.id);
      },
      error: console.error,
    });
  }).catch(console.error);
  return async () => {
    stopped = true;
    for (const id of buttons.keys()) remove(id);
    removeSettings(); removeScreen();
    await release?.();
  };
}
