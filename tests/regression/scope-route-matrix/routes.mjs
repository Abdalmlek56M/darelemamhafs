// Reads the legacy API source and lists every registered route with its permission list and
// whether a scope check is attached. Source-only: no server, no database.
import { readFileSync } from 'node:fs';
import { rel, statementEnd, walk, methodBody } from '../../parity/lib/cs-scan.mjs';

function permissionList(text) {
  const at = text.lastIndexOf('RequireAuthorization(');
  if (at < 0) return null;
  const args = text.slice(at + 'RequireAuthorization('.length, text.indexOf(')', at));
  return [...args.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

const GROUP = /var\s+(\w+)\s*=\s*app\.MapGroup\(\s*"([^"]+)"\s*\)([^;]*);/g;
const ROUTE = /(\w+)\.Map(Get|Post|Put|Delete|Patch)\(\s*"([^"]*)"/g;
const SCOPE_WORDS = /ScopeLoader|ScopedWriteGuard|AccessScope|LegacyScope/;
// Names that several unrelated types and local functions define (a stream or file ReadAsync, the reset-candidate reader's local ReadAsync):
// following one by name would pick whichever definition is read first, so the answer would change when an unrelated file moves.
const AMBIGUOUS_CALLS = new Set(['ReadAsync']);

function reachesScope(sources, body, seen = new Set()) {
  if (SCOPE_WORDS.test(body)) return true;
  for (const call of body.matchAll(/\b([A-Z]\w+)\s*\(/g)) {
    if (seen.has(call[1]) || AMBIGUOUS_CALLS.has(call[1])) continue;
    seen.add(call[1]);
    const def = methodBody(sources, call[1]);
    if (def && reachesScope(sources, def, seen)) return true;
  }
  return false;
}

/** Every Map{Get,Post,...} registration under `apiRoot`, with group prefixes and group-level permissions. */
export function legacyRoutes(apiRoot) {
  const routes = [];
  const files = walk(apiRoot);
  const sources = files.map((f) => readFileSync(f, 'utf8'));
  for (const [index, file] of files.entries()) {
    const src = sources[index];
    const groups = new Map();
    for (const g of src.matchAll(GROUP)) groups.set(g[1], { prefix: g[2], permissions: permissionList(g[3]) });
    for (const m of src.matchAll(ROUTE)) {
      const body = src.slice(m.index, statementEnd(src, m.index));
      const group = groups.get(m[1]);
      const permissions = permissionList(body) ?? group?.permissions
        ?? (/AllowAnonymous/.test(body) ? ['(anonymous)'] : ['(none)']);
      routes.push({
        key: `${m[2].toUpperCase()} ${(group?.prefix ?? '') + m[3]}`,
        file: rel(apiRoot, file),
        line: src.slice(0, m.index).split('\n').length,
        permissions,
        filter: body.includes('ScopedAccessEndpointFilter'),
        inline: reachesScope(sources, body),
        body,
      });
    }
  }
  return routes;
}
