import assert from "node:assert/strict";
import { test } from "node:test";
import { preferences } from "../shared/contracts.ts";

test("default action accepts all three actions and migrates existing opening preferences", async () => {
  assert.equal(preferences.schema.parse({}).defaultAction, "browser");
  for (const defaultAction of ["browser", "paseo", "copy"]) {
    assert.equal(preferences.schema.parse({ defaultAction }).defaultAction, defaultAction);
  }
  assert.equal(preferences.schema.safeParse({ defaultAction: "invalid" }).success, false);
  for (const openIn of ["browser", "paseo"]) {
    const migrated = preferences.schema.parse(await preferences.migrate!({ openIn, port: 8080, envPrefix: "PASEO" }, 1));
    assert.deepEqual(migrated, { defaultAction: openIn, port: 8080, envPrefix: "PASEO" });
    assert.equal("openIn" in migrated, false);
  }
  assert.equal(preferences.schema.parse(await preferences.migrate!({}, 1)).defaultAction, "browser");
});
