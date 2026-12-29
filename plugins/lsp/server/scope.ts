import { z } from 'zod';
import { range, type Target } from '../shared/contracts.ts';

const symbol = z.object({
  name: z.string().trim().min(1).max(1024),
  kind: z.number().int(),
  range: range.optional(),
  children: z.array(z.unknown()).optional(),
  location: z.object({ uri: z.string(), range }).optional(),
  containerName: z.string().optional(),
});

// LSP SymbolKind values. Ignore locals, parameters and fields in the outline.
const containers = new Set([2, 3, 5, 10, 11, 23]); // Module, Namespace, Class, Enum, Interface, Struct
const callables = new Set([6, 9, 12]); // Method, Constructor, Function
type Scope = { range: Target['range']; path: string; depth: number };

export function documentScopes(response: unknown, uri: string) {
  const scopes: Scope[] = [];
  let remaining = 20_000;
  function visit(entries: unknown[], parent: string, depth: number) {
    if (depth > 64) return;
    for (const entry of entries) {
      if (--remaining < 0) return;
      const parsed = symbol.safeParse(entry);
      if (!parsed.success) continue;
      const { name, kind, range, children, location, containerName } = parsed.data;
      // Flat SymbolInformation responses have no tree. Use only the reported container.
      if (location && location.uri !== uri) continue;
      const span = range ?? location?.range;
      if (!span) continue;
      const callable = callables.has(kind);
      let path = parent;
      if (containers.has(kind) || callable) {
        const prefix = location ? containerName : parent;
        const label = callable && !name.endsWith(')') ? name + '()' : name;
        path = prefix ? prefix + '.' + label : label;
        if (path.length > 4096) continue;
        scopes.push({ range: span, path, depth: location && containerName ? 1 : depth });
      }
      if (children) visit(children, path, depth + 1);
    }
  }
  if (Array.isArray(response)) visit(response, '', 0);
  return scopes;
}

export function enclosingScope(scopes: Scope[], { line, character }: Target['range']['start']) {
  let best: Scope | undefined;
  let distance = Infinity;
  for (const scope of scopes) {
    const { start, end } = scope.range;
    // Include indentation and trailing whitespace, respecting exclusive end lines.
    if (line < start.line || line > end.line || (line === end.line && end.character === 0)) continue;
    const gap = Math.max(0,
      line === start.line ? start.character - character : 0,
      line === end.line ? character - end.character + 1 : 0,
    );
    if (!best || scope.depth > best.depth || (scope.depth === best.depth && gap < distance)) {
      best = scope;
      distance = gap;
    }
  }
  return best?.path;
}
