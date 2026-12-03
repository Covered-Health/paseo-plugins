import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { openExternalUrl, useRpc, useSettings, type PluginButtonContentProps } from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { preferences, scripts } from "../shared/contracts.ts";

type DefaultAction = "browser" | "paseo" | "copy";
const actions = [
  { id: "browser", label: "Open in browser", icon: "ExternalLink" },
  { id: "paseo", label: "Open in Paseo", icon: "PanelsTopLeft" },
  { id: "copy", label: "Copy URL", icon: "Copy" },
] as const;

export function ScriptMenu({ theme, layout, workspaceId, close, openInPaseo }: PluginButtonContentProps & { openInPaseo(url: string): void }) {
  const rpc = useRpc(scripts);
  const settings = useSettings(preferences);
  const toast = useToast();
  const [entries, setEntries] = useState<{ name: string; url: string }[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const result = await rpc({ workspaceId });
        if (!stopped) { setEntries(result); setError(""); }
      } catch (error) { if (!stopped) setError(error instanceof Error ? error.message : String(error)); }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 3000);
    return () => { stopped = true; clearInterval(timer); };
  }, [rpc, workspaceId]);
  async function run(action: DefaultAction, url: string) {
    try {
      if (action === "copy") { await copyText(url); toast.show("URL copied", { variant: "success" }); }
      else if (action === "paseo") openInPaseo(url);
      else await openExternalUrl(url);
      close();
    } catch (error) { toast.show(error instanceof Error ? error.message : String(error), { variant: "error" }); }
  }
  const message = { color: theme.colors.foregroundMuted, padding: 12 };
  return <ScrollView style={{ maxHeight: 440, minWidth: 260 }} contentContainerStyle={{ padding: 4, gap: 2 }}>
    {error ? <Text style={message}>{error}</Text> : null}
    {!error && !entries && <Text style={message}>Loading services…</Text>}
    {!error && entries?.length === 0 && <Text style={message}>No running services.</Text>}
    {!error && settings.status === "ready" && entries?.map((script) => <ServiceRow key={script.url}
      script={script} theme={theme} compact={layout.compact} defaultAction={settings.values.defaultAction}
      onAction={(action) => { void run(action, script.url); }} />)}
    {settings.status !== "ready" && <Text style={message}>{settings.status === "loading" ? "Loading preferences…" : settings.error}</Text>}
  </ScrollView>;
}

function ServiceRow({ script, theme, compact, defaultAction, onAction }: {
  script: { name: string; url: string }; theme: PluginButtonContentProps["theme"]; compact: boolean;
  defaultAction: DefaultAction; onAction(action: DefaultAction): void;
}) {
  const [hovered, setHovered] = useState(false);
  const hover = { onHoverIn: () => setHovered(true), onHoverOut: () => setHovered(false) };
  const selected = actions.find((action) => action.id === defaultAction)!;
  return <View style={{ flexDirection: "row", alignItems: "center", borderRadius: 6, backgroundColor: hovered ? theme.colors.surface1 : theme.colors.surface0 }}>
    <Pressable {...hover} accessibilityRole="button" accessibilityLabel={`${selected.label}: ${script.name}`} accessibilityHint={script.url}
      onPress={() => onAction(defaultAction)} style={{ flex: 1, minWidth: 0, minHeight: compact ? 48 : 36, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Icon name="Server" size={16} color={theme.colors.foregroundMuted} />
      <Text numberOfLines={1} style={{ flexShrink: 1, color: theme.colors.foreground, fontSize: 13 }}>{script.name}</Text>
    </Pressable>
    {actions.filter((action) => action.id !== defaultAction).map((action) => <Pressable key={action.id} {...hover}
      accessibilityRole="button" accessibilityLabel={`${action.label}: ${script.name}`} accessibilityHint={script.url}
      onPress={() => onAction(action.id)} style={({ pressed }) => ({ minWidth: compact ? 44 : 32, minHeight: compact ? 48 : 32, alignItems: "center", justifyContent: "center", borderRadius: 4, backgroundColor: pressed ? theme.colors.surface2 : "transparent" })}>
      <Icon name={action.icon} size={16} color={theme.colors.foregroundMuted} />
    </Pressable>)}
  </View>;
}
