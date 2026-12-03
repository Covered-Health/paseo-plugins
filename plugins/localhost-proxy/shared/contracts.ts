import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const scripts = defineRpc({
  name: "scripts.list",
  input: z.object({ workspaceId: z.string().min(1) }),
  output: z.array(z.object({ name: z.string(), url: z.string().url() })),
});
export const preferences = defineSettings({
  id: "preferences", scope: "host", version: 2,
  schema: z.object({
    defaultAction: z.enum(["browser", "paseo", "copy"]).default("browser"),
    port: z.number().int().min(1).max(65535).default(6768),
    envPrefix: z.enum(["PROXY", "PASEO"]).default("PROXY"),
  }),
  migrate(values, fromVersion) {
    if (fromVersion !== 1) throw new Error(`Unsupported preferences version: ${fromVersion}`);
    const { openIn, ...rest } = z.object({ openIn: z.enum(["browser", "paseo"]).default("browser") }).passthrough().parse(values);
    return { ...rest, defaultAction: openIn };
  },
});
