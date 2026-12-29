import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentScopes, enclosingScope } from '../server/scope.ts';

const uri = 'file:///example.ts';
const point = (line: number, character = 0) => ({ line, character });
const span = (first: number, last: number) => ({ start: point(first), end: point(last) });

test('nested callables use their full path, skip locals, and respect exclusive end lines', () => {
  const inner = { kind: 12, name: 'inner()', range: span(3, 5), children: [{ kind: 13, name: 'local', range: span(4, 5) }] };
  const method = { kind: 6, name: 'run', range: span(2, 6), children: [inner] };
  const scopes = documentScopes([{ kind: 5, name: 'Worker', range: span(1, 8), children: [method] }], uri);
  assert.equal(enclosingScope(scopes, point(4)), 'Worker.run().inner()');
  assert.equal(enclosingScope(scopes, point(5)), 'Worker.run()');
  assert.equal(enclosingScope(scopes, point(6)), 'Worker');
  assert.equal(enclosingScope(scopes, point(8)), undefined);
});

test('same-line siblings use the pointer column', () => {
  const scopes = documentScopes(['first', 'second'].map((name, i) => ({
    name, kind: 12, range: { start: point(0, i * 20), end: point(0, i * 20 + 15) },
  })), uri);
  assert.equal(enclosingScope(scopes, point(0, 4)), 'first()');
  assert.equal(enclosingScope(scopes, point(0, 27)), 'second()');
});

test('flat symbols use the server container and ignore invalid or unrelated entries', () => {
  const entry = { kind: 6, name: 'run', containerName: 'Outer.Worker', location: { uri, range: span(1, 6) } };
  const parent = { kind: 5, name: 'Worker', location: { uri, range: span(0, 7) } };
  const scopes = documentScopes([null, {}, { ...entry, name: 42 }, parent, entry, { ...entry, location: { uri: 'file:///other.ts', range: span(7, 9) } }], uri);
  assert.equal(enclosingScope(scopes, point(4)), 'Outer.Worker.run()');
  assert.equal(enclosingScope(scopes, point(7)), undefined);
  assert.deepEqual(documentScopes(null, uri), []);
});
