export type Pane = {
  serverId: string; workspaceId: string; target: { kind: string; path?: string };
  openTab?(target: Pane['target']): void;
  openFileInWorkspace(input: { location: { path: string; lineStart: number; lineEnd: number }; disposition: 'main' }): void;
};
type Fiber = { memoizedProps?: Record<string, unknown>; return?: Fiber | null };
function object(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null; }

// shortcut: React's DOM fiber key and Paseo's pane context are private; fail closed if their shapes change.
export function nativePane(element: HTMLElement): Pane | undefined {
  const key = Object.keys(element).find(key => key.startsWith('__reactFiber$'));
  let fiber = key ? (element as unknown as Record<string, Fiber>)[key] : undefined;
  for (let depth = 0; fiber && depth < 150; depth++, fiber = fiber.return ?? undefined) {
    const props = fiber.memoizedProps;
    const value = props?.value;
    if (!object(value)) continue;
    // In 0.23 PaneProvider passes the target separately from workspace and commands.
    // Read all three from the same provider so nested panes cannot mix identities.
    const workspace = value.workspace ?? value;
    const commands = value.commands ?? value;
    const target = props?.target ?? value.target;
    if (!object(workspace) || typeof workspace.serverId !== 'string' || typeof workspace.workspaceId !== 'string'
      || !object(commands) || typeof commands.openFileInWorkspace !== 'function'
      || !object(target) || typeof target.kind !== 'string'
      || (target.path !== undefined && typeof target.path !== 'string')) continue;
    return {
      serverId: workspace.serverId, workspaceId: workspace.workspaceId, target: target as Pane['target'],
      openFileInWorkspace: commands.openFileInWorkspace as Pane['openFileInWorkspace'],
      openTab: typeof commands.openTab === 'function' ? commands.openTab as Pane['openTab'] : undefined,
    };
  }
}
