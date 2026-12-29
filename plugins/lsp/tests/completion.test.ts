import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moduleIds, paneBundlePaths } from '../client/metro.ts';

test('finds Metro module IDs from named exports without assuming their IDs', () => {
  const script = '__d(function(g,r){Object.defineProperty(g,"EditorState",{})},987,[1,2]);\n__d(function(g,r){Object.defineProperty(g,"EditorView",{})},42,[987]);\n__d(function(g,r){},3,[]);\n';
  assert.deepEqual(moduleIds(script, 'EditorState'), [987]);
  assert.deepEqual(moduleIds(script, 'EditorView'), [42]);
  assert.deepEqual(moduleIds(script, 'syntaxTree'), []);
});

test('finds the lazy file pane bundle in Metro paths after the script tag is removed', () => {
  const script = '__d(function(){},23,{"0":45,"paths":{"45":"/_expo/static/js/web/pane-abc123.js"}});'
    + '__d(function(){},24,{"paths":{"46":"/_expo/static/js/web/terminal-pane-aabb.js"}});';
  assert.deepEqual(paneBundlePaths(script), ['/_expo/static/js/web/pane-abc123.js']);
  assert.deepEqual(paneBundlePaths('__d(function(){},1,[]);'), []);
});
