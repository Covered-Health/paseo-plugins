import { useState } from "react";
import { Text, View } from "react-native";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsInput, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { preferences } from "../shared/contracts.ts";

export function Settings({ theme }: PluginSurfaceProps) {
  const state = useSettings(preferences);
  return <View style={{ padding: 16, gap: 12 }}>
    {state.status === "ready" ? <SettingsSection title="Service URLs"><SettingsCard>
      <SettingsSelect label="Default action" value={state.values.defaultAction} disabled={state.saving}
        options={[{ label: "Open in browser", value: "browser" }, { label: "Open in Paseo", value: "paseo" }, { label: "Copy URL", value: "copy" }]}
        onValueChange={(defaultAction) => { void state.save({ ...state.values, defaultAction }, state.revision); }} />
      <SettingsSelect label="Environment variable prefix" value={state.values.envPrefix} disabled={state.saving}
        hint="PROXY preserves Paseo's variables. PASEO replaces its URL variables. Restart scripts after changing this."
        options={[{ label: "PROXY (default)", value: "PROXY" }, { label: "PASEO (replace URL variables)", value: "PASEO" }]}
        onValueChange={(envPrefix) => { void state.save({ ...state.values, envPrefix }, state.revision); }} />
      <PortSetting key={state.revision} port={state.values.port} disabled={state.saving}
        save={(port) => state.save({ ...state.values, port }, state.revision)} />
    </SettingsCard></SettingsSection> : <Text style={{ color: theme.colors.foreground }}>{state.status === "loading" ? "Loading…" : state.error}</Text>}
    {state.saveError && <Text style={{ color: theme.colors.foreground }}>{state.saveError}</Text>}
    {state.status !== "loading" && <SettingsAction label="Reload preferences" actionLabel="Reload" onPress={() => { void state.reload(); }} />}
    {state.status === "invalid" && <SettingsAction label="Reset preferences" actionLabel="Reset" onPress={() => { void state.reset(); }} />}
  </View>;
}

function PortSetting({ port, disabled, save }: { port: number; disabled: boolean; save(port: number): Promise<boolean> }) {
  const [draft, setDraft] = useState(String(port));
  const [error, setError] = useState("");
  return <>
    <SettingsInput label="Proxy port" initialValue={String(port)} disabled={disabled} onChangeText={setDraft}
      hint="Default: 6768. Saving changes the listener immediately; update your OAuth redirect URLs to match." />
    <SettingsAction label="Apply proxy port" actionLabel="Save port" disabled={disabled} error={error} onPress={() => {
      const parsed = preferences.schema.shape.port.safeParse(Number(draft));
      if (!parsed.success) { setError("Enter a whole-number port from 1 to 65535."); return; }
      setError("");
      void save(parsed.data);
    }} />
  </>;
}
