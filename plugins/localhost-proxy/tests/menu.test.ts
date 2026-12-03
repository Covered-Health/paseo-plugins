import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { readFile, writeFile, rm } from "node:fs/promises";
import { URL } from "node:url";
import { createElement, type ComponentType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { transpileModule, ModuleKind, JsxEmit } from "typescript";
import type { PluginButtonContentProps } from "@getpaseo/plugin/client";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const service = { name: "frontend", url: "http://frontend--branch--project.localhost:6768" };
const rpc = async () => [service];
let defaultAction: "browser" | "paseo" | "copy" = "browser";
let failBrowser = false;
const calls: { action: string; url: string }[] = [];
const messages: string[] = [];
mock.module("react-native", { namedExports: { Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", View: "View" } });
mock.module("@getpaseo/plugin/client", { namedExports: {
  useRpc: () => rpc,
  useSettings: () => ({ status: "ready", values: { defaultAction } }),
  openExternalUrl: async (url: string) => { if (failBrowser) throw new Error("Browser failed"); calls.push({ action: "browser", url }); },
} });
mock.module("@getpaseo/plugin/client/ui", { namedExports: {
  Icon: "Icon",
  copyText: async (url: string) => { calls.push({ action: "copy", url }); },
  useToast: () => ({ show: (message: string) => messages.push(message) }),
} });

test("service dropdown dispatches the default row and exactly two alternate actions", async (t) => {
  // Node cannot load TSX; compile only this component, keeping the real React hooks for interaction tests.
  const source = new URL("../client/menu.tsx", import.meta.url);
  const compiled = new URL(`../client/.menu-test-${process.pid}.mjs`, import.meta.url);
  await writeFile(compiled, transpileModule(await readFile(source, "utf8"), {
    compilerOptions: { module: ModuleKind.ESNext, jsx: JsxEmit.ReactJSX },
  }).outputText);
  t.after(() => rm(compiled, { force: true }));
  const { ScriptMenu } = await import(compiled.href) as { ScriptMenu: ComponentType<PluginButtonContentProps & { openInPaseo(url: string): void }> };
  const colors = { surface0: "#fff", surface1: "#eee", surface2: "#ddd", border: "#ccc", foreground: "#111", foregroundMuted: "#555", accent: "#00f", accentForeground: "#fff", statusSuccess: "#080", statusWarning: "#880", statusDanger: "#800" };
  const labels = { browser: "Open in browser", paseo: "Open in Paseo", copy: "Copy URL" };
  let closed = 0;
  function render() {
    return createElement(ScriptMenu, { theme: { colors }, host: { id: "local", label: "Local" }, layout: { compact: false, platform: "web" }, context: "workspace", workspaceId: "workspace", close: () => closed++, openInPaseo: (url) => { calls.push({ action: "paseo", url }); } });
  }
  for (const action of ["browser", "paseo", "copy"] as const) {
    defaultAction = action;
    let renderer: ReactTestRenderer;
    await act(async () => { renderer = create(render()); });
    try {
      const buttons = renderer!.root.findAll((node) => node.props.accessibilityRole === "button");
      assert.equal(buttons.length, 3);
      const alternatives = (["browser", "paseo", "copy"] as const).filter((id) => id !== action);
      for (const [index, expected] of [action, ...alternatives].entries()) {
        assert.equal(buttons[index].props.accessibilityLabel, `${labels[expected]}: frontend`);
        calls.length = 0; closed = 0; messages.length = 0;
        await act(async () => { buttons[index].props.onPress(); });
        assert.deepEqual(calls, [{ action: expected, url: service.url }]);
        assert.equal(closed, 1);
        assert.deepEqual(messages, expected === "copy" ? ["URL copied"] : []);
      }
      if (action === "browser") {
        failBrowser = true; closed = 0; messages.length = 0;
        await act(async () => { buttons[0].props.onPress(); });
        assert.equal(closed, 0);
        assert.deepEqual(messages, ["Browser failed"]);
        failBrowser = false;
      }
    } finally { await act(async () => renderer!.unmount()); }
  }
});
