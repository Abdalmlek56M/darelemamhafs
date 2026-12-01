// Reads the legacy API source and lists every registered route with its permission list and
// whether a scope check is attached. Source-only: no server, no database.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const BS = String.fromCharCode(92);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'bin' || name === 'obj') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith('.cs')) out.push(path);
  }
  return out;
}

// End of the statement that starts at `from`: first ';' outside brackets, strings and comments.
function statementEnd(src, from) {
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '"') {
      if (src.startsWith('"""', i)) { i = src.indexOf('"""', i + 3) + 2; continue; }
      i++;
      while (i < src.length && src[i] !== '"') { if (src[i] === BS) i++; i++; }
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if ('({['.includes(c)) depth++;
    else if (')}]'.includes(c)) depth--;
    else if (c === ';' && depth <= 0) return i;
  }
  return src.length;
}

function permissionList(text) {
  const at = text.lastIndexOf('RequireAuthorization(');
  if (at < 0) return null;
  const args = text.slice(at + 'RequireAuthorization('.length, text.indexOf(')', at));
  return [...args.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

const GROUP = /var\s+(\w+)\s*=\s*app\.MapGroup\(\s*"([^"]+)"\s*\)([^;]*);/g;
const ROUTE = /(\w+)\.Map(Get|Post|Put|Delete|Patch)\(\s*"([^"]*)"/g;
const SCOPE_WORDS = /ScopeLoader|ScopedWriteGuard|AccessScope|LegacyScope/;

// Text of the method `name` (signature to closing brace), searched in every source file.
function methodBody(sources, name) {
  const sig = new RegExp(String.raw`^\s*(?:(?:private|public|internal|static|async|sealed|partial)\s+)+[^=;()]*\b` + name + String.raw`\s*[(<]`, 'm');
  for (const src of sources) {
    const m = sig.exec(src);
    if (!m) continue;
    const open = src.indexOf('{', m.index);
    if (open < 0) continue;
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return src.slice(m.index, i + 1);
    }
  }
  return '';
}

function reachesScope(sources, body, seen = new Set()) {
  if (SCOPE_WORDS.test(body)) return true;
  for (const call of body.matchAll(/\b([A-Z]\w+)\s*\(/g)) {
    if (seen.has(call[1])) continue;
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
        file: relative(apiRoot, file).split(BS).join('/'),
        line: src.slice(0, m.index).split('\n').length,
        permissions,
        filter: body.includes('ScopedAccessEndpointFilter'),
        inline: reachesScope(sources, body),
      });
    }
  }
  return routes;
}
