import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nativePane } from '../client/pane.ts';

const workspace = { serverId: 'host', workspaceId: 'workspace' };
const commands = { openFileInWorkspace() {}, openTab() {} };
const target = { kind: 'file', path: 'src/main.ts' };

function element(props: unknown) {
  return { __reactFiber$test: { return: { memoizedProps: props } } } as unknown as HTMLElement;
}

test('Paseo 0.23 provides the tab target alongside nested workspace and commands', () => {
  for (const tab of [target, { kind: 'working_diff' }]) {
    const pane = nativePane(element({ value: { workspace, commands }, target: tab }));
    assert.deepEqual(pane, { ...workspace, ...commands, target: tab });
  }
});

test('legacy pane context still works', () => {
  const value = { ...workspace, ...commands, target };
  assert.deepEqual(nativePane(element({ value })), value);
});

test('incomplete or unrelated providers do not bind an editor', () => {
  assert.equal(nativePane(element({ value: { workspace, commands } })), undefined);
  assert.equal(nativePane(element({ value: { workspace, commands: {} }, target })), undefined);
  assert.equal(nativePane(element({ value: { workspace, commands }, target: { kind: 'file', path: 42 } })), undefined);
});

test('supports the intermediate pane with only workspace nested', () => {
  const value = { workspace, ...commands, target };
  assert.deepEqual(nativePane(element({ value })), { ...workspace, ...commands, target });
});
