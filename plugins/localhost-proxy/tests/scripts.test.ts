import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptLookup } from "../server/scripts.ts";

test("CLI discovery uses the selected daemon home, coalesces requests, refreshes ports, validates output", async (t) => {
  const home = await mkdtemp(join(tmpdir(), "localhost-proxy-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const cli = join(home, "paseo");
  await writeFile(cli, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'workspace') { if (!args.includes('--background')) process.exit(3); process.stdout.write(JSON.stringify([{ workspaceId: 'wks_797a30a040478fa1' }])); process.exit(0); }
if (args[0] !== 'script' || args[1] !== 'ls' || args[2] !== '--workspace' || args[4] !== '--home' || args[6] !== '--json') process.exit(2);
const home = args[5];
fs.appendFileSync(home + '/calls', args[3] + '\\n');
process.stdout.write(fs.readFileSync(home + '/state.json'));
`, { mode: 0o700 });
  const previous = process.env.PASEO_CLI;
  process.env.PASEO_CLI = cli;
  t.after(() => { if (previous === undefined) delete process.env.PASEO_CLI; else process.env.PASEO_CLI = previous; });
  let clock = 10_000;
  t.mock.method(Date, "now", () => clock);
  const state = (port: number) => JSON.stringify([{ scriptName: "frontend", hostname: "frontend--feature-login--app.localhost", lifecycle: "running", port }]);
  await writeFile(join(home, "state.json"), state(43210));
  const lookup = scriptLookup(home);
  const [first, second] = await Promise.all([lookup.list("wks_797a30a040478fa1"), lookup.list("wks_797a30a040478fa1")]);
  assert.equal(first[0].port, 43210);
  assert.deepEqual(first, second);
  assert.equal((await readFile(join(home, "calls"), "utf8")).trim().split("\n").length, 1);
  await writeFile(join(home, "state.json"), state(43211));
  clock += 1001;
  assert.equal((await lookup.list("wks_797a30a040478fa1"))[0].port, 43211);
  assert.equal(await lookup.resolve("frontend--feature-login--app.localhost"), 43211);
  assert.equal(await lookup.resolve("evil.example"), null);
  await writeFile(join(home, "state.json"), state(70000));
  clock += 1001;
  await assert.rejects(lookup.list("wks_797a30a040478fa1"));
  await writeFile(join(home, "state.json"), state(43212));
  const restarted = scriptLookup(home);
  assert.equal(await restarted.resolve("frontend--feature-login--app.localhost"), 43212);
  assert.equal(await restarted.resolve("unknown.localhost"), null);
});
