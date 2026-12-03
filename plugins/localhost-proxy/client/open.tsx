import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";

// Browser navigation is exposed on screens and panels, not header button content.
export function OpenInPaseo({ navigation, params, theme }: PluginScreenProps) {
  const [error, setError] = useState("");
  const opened = useRef("");
  useEffect(() => {
    if (opened.current === params.requestId) return;
    opened.current = params.requestId;
    try {
      if (!navigation?.openBrowser) throw new Error("Opening in Paseo requires the desktop app. Choose Open in browser or Copy URL as the default action in Localhost proxy settings on this device.");
      navigation.openBrowser({ workspaceId: params.workspaceId, url: params.url });
    } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
  }, [navigation, params.workspaceId, params.url, params.requestId]);
  return <Text style={{ color: theme.colors.foreground }}>{error || "Opening workspace browser…"}</Text>;
}
