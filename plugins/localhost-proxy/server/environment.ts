import { scriptUrl, type Script } from "./scripts.ts";

export function scriptEnvironment(entries: Script[], name: string | null, proxyPort: number, original: Record<string, string>, prefix: "PROXY" | "PASEO") {
  const env = { ...original };
  const names = new Map<string, string>();
  for (const script of entries) {
    const url = scriptUrl(script, proxyPort);
    if (!url) continue;
    const key = script.scriptName.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (!key || names.has(key)) throw new Error(`Service environment name collision: ${script.scriptName}`);
    names.set(key, script.scriptName);
    env[`${prefix}_SERVICE_${key}_URL`] = url;
    if (script.scriptName === name) {
      env[`${prefix}_URL`] = url;
    }
  }
  return env;
}
