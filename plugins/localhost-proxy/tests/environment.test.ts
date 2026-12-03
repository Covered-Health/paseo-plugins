import assert from "node:assert/strict";
import { test } from "node:test";
import { scriptEnvironment } from "../server/environment.ts";
import type { Script } from "../server/scripts.ts";

const entries: Script[] = [
  { scriptName: "frontend", hostname: "frontend--feature-login--app.localhost", lifecycle: "stopped", port: null },
  { scriptName: "api-server", hostname: "api-server--feature-login--app.localhost", lifecycle: "running", port: 8000 },
  { scriptName: "test", hostname: "test", lifecycle: "stopped", port: null },
];
test("script env restores self and peer URLs using generated slugs and the configured port", () => {
  const original = { PASEO_PORT: "5173", PASEO_SERVICE_API_SERVER_PORT: "8001", PASEO_URL: "http://old.localhost:6767", OTHER: "keep" };
  assert.deepEqual(scriptEnvironment(entries, "frontend", 8080, original, "PROXY"), {
    ...original,
    PROXY_URL: "http://frontend--feature-login--app.localhost:8080",
    PROXY_SERVICE_FRONTEND_URL: "http://frontend--feature-login--app.localhost:8080",
    PROXY_SERVICE_API_SERVER_URL: "http://api-server--feature-login--app.localhost:8080",
  });
  assert.equal(original.PASEO_URL, "http://old.localhost:6767");
});
test("ordinary scripts and setup commands get all service URLs without inventing a self URL", () => {
  const env = scriptEnvironment(entries, "test", 6768, {}, "PROXY");
  assert.equal(env.PASEO_URL, undefined);
  assert.equal(env.PASEO_PORT, undefined);
  assert.equal(env.PASEO_SERVICE_API_SERVER_PORT, undefined);
  assert.equal(env.PROXY_SERVICE_FRONTEND_URL, "http://frontend--feature-login--app.localhost:6768");
  assert.deepEqual(scriptEnvironment(entries, null, 6768, {}, "PROXY"), env);
});
test("all Paseo variables are preserved; ambiguous peer variable names fail before launch", () => {
  const original = { PASEO_URL: "http://127.0.0.1:5173", PASEO_SERVICE_API_SERVER_URL: "http://127.0.0.1:8000", PASEO_PORT: "5173" };
  const env = scriptEnvironment(entries, "frontend", 6768, original, "PROXY");
  for (const [key, value] of Object.entries(original)) assert.equal(env[key], value);
  assert.throws(() => scriptEnvironment([...entries, { ...entries[1], scriptName: "api.server" }], "frontend", 6768, {}, "PROXY"), /collision/);
});

test("PASEO mode replaces only self and peer URL variables", () => {
  const original = { PASEO_URL: "http://127.0.0.1:5173", PASEO_SERVICE_API_SERVER_URL: "http://127.0.0.1:8000", PASEO_PORT: "5173", PASEO_SERVICE_API_SERVER_PORT: "8000", OTHER: "keep" };
  assert.deepEqual(scriptEnvironment(entries, "frontend", 8080, original, "PASEO"), {
    ...original,
    PASEO_URL: "http://frontend--feature-login--app.localhost:8080",
    PASEO_SERVICE_FRONTEND_URL: "http://frontend--feature-login--app.localhost:8080",
    PASEO_SERVICE_API_SERVER_URL: "http://api-server--feature-login--app.localhost:8080",
  });
  assert.equal(original.PASEO_URL, "http://127.0.0.1:5173");
  const ordinary = scriptEnvironment(entries, "test", 8080, {}, "PASEO");
  assert.equal(ordinary.PASEO_URL, undefined);
  assert.equal(ordinary.PASEO_SERVICE_FRONTEND_URL, "http://frontend--feature-login--app.localhost:8080");
});
