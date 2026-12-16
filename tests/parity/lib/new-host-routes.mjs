// Reads the new host (src/**) and lists every route with its resolved prefix and authorization.
// Endpoints are registered through extension methods that receive a group, so the prefix is
// found by following each method back to the place that calls it (Program.cs and *Module.cs).
import { statementEnd } from './cs-scan.mjs';

const ROOTS = new Set(['app', 'endpoints', 'builder', 'routes']);
const EXT = /(?:public|internal) static [\w<>]+ (Map\w+)\(\s*this (?:IEndpointRouteBuilder|RouteGroupBuilder|WebApplication) (\w+)/g;
const GROUP_DECL = /(?:var|RouteGroupBuilder)\s+(\w+)\s*=\s*(\w+)\.(?:MapGroup\(\s*"([^"]*)"\s*\)|(Map\w+)\(\s*\))/g;
const ROUTE = /(\w+)\.Map(Get|Post|Put|Delete|Patch)\(\s*"([^"]*)"/g;
const FACTORY_TAIL = /^\s*\)\s*=>\s*\w+\.MapGroup\(\s*"([^"]*)"\s*\)/;

/** Text between the parentheses of every `name(` call in `text`. */
export function callArguments(text, name) {
  const found = [];
  for (let at = text.indexOf(name + '('); at >= 0; at = text.indexOf(name + '(', at + 1)) {
    let depth = 0;
    for (let i = at + name.length; i < text.length; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')' && --depth === 0) { found.push(text.slice(at + name.length + 1, i)); break; }
    }
  }
  return found;
}

/** Authorization facts read from one chained statement (`...RequireAuthorization("x").AddEndpointFilter<Y>()`). */
export function authorizationOf(chain, constants) {
  const permissions = [];
  let authenticated = false;
  for (const args of callArguments(chain, 'RequireAuthorization')) {
    const names = [...args.matchAll(/"([^"]+)"|\b[A-Za-z_][\w.]*\b/g)];
    if (!names.length) authenticated = true;
    for (const n of names) permissions.push(n[1] ?? constants.get(n[0].split('.').pop()) ?? n[0]);
  }
  return {
    anonymous: /\.AllowAnonymous\(\)/.test(chain),
    authenticated,
    permissions,
    filters: [...chain.matchAll(/AddEndpointFilter<(\w+)>/g)].map((m) => m[1]),
    rateLimit: callArguments(chain, 'RequireRateLimiting')[0] ?? null,
  };
}

function mergeAuthorization(parts) {
  return {
    anonymous: parts.some((p) => p.anonymous),
    authenticated: parts.some((p) => p.authenticated),
    permissions: [...new Set(parts.flatMap((p) => p.permissions))],
    filters: [...new Set(parts.flatMap((p) => p.filters))],
    rateLimit: parts.map((p) => p.rateLimit).find(Boolean) ?? null,
  };
}

/** Resolves "which prefix and which group-level authorization applies to receiver `name` at `index` of a file". */
class GroupResolver {
  constructor(sources, constants) {
    this.sources = sources;
    this.constants = constants;
    this.extensions = [];
    this.factories = new Map();
    for (const source of sources) this.#indexSource(source);
    this.groupsByFile = new Map(sources.map((s) => [s.path, this.#groupDeclarations(s)]));
  }

  #indexSource(source) {
    for (const m of source.text.matchAll(EXT)) {
      const tail = source.text.slice(m.index + m[0].length, m.index + m[0].length + 400);
      const shaped = FACTORY_TAIL.exec(tail);
      if (shaped) this.factories.set(m[1], { prefix: shaped[1], chain: source.text.slice(m.index, statementEnd(source.text, m.index)) });
      else this.extensions.push({ name: m[1], receiver: m[2], path: source.path, index: m.index });
    }
  }

  #groupDeclarations(source) {
    return [...source.text.matchAll(GROUP_DECL)].map((m) => ({
      variable: m[1], receiver: m[2], index: m.index,
      prefix: m[3] ?? this.factories.get(m[4])?.prefix ?? '',
      chain: m[3] !== undefined ? source.text.slice(m.index, statementEnd(source.text, m.index))
        : (this.factories.get(m[4])?.chain ?? ''),
    }));
  }

  #latest(list, index) {
    return list.filter((x) => x.index < index).at(-1);
  }

  /** { prefix, parts[] } for the receiver variable used at `index` in `source`. */
  resolve(source, name, index, seen = new Set()) {
    const group = this.#latest((this.groupsByFile.get(source.path) ?? []).filter((g) => g.variable === name), index);
    if (group) {
      const parent = this.resolve(source, group.receiver, group.index, seen);
      return { prefix: parent.prefix + group.prefix, parts: [...parent.parts, authorizationOf(group.chain, this.constants)] };
    }
    const owner = this.#latest(this.extensions.filter((e) => e.path === source.path), index);
    if (owner && owner.receiver === name && !seen.has(owner.name)) return this.#fromCallSite(owner, seen);
    return { prefix: '', parts: [] };
  }

  #fromCallSite(extension, seen) {
    const call = new RegExp(String.raw`(\w+)\.` + extension.name + String.raw`\(\s*\)`, 'g');
    for (const source of this.sources) {
      const m = call.exec(source.text);
      if (m) return this.resolve(source, m[1], m.index, new Set([...seen, extension.name]));
    }
    return { prefix: '', parts: [] };
  }
}

/** `const string Name = "value"` across the sources, last segment of the name only. */
export function stringConstants(sources) {
  const map = new Map();
  for (const s of sources) for (const m of s.text.matchAll(/const string (\w+)\s*=\s*"([^"]*)"/g)) map.set(m[1], m[2]);
  return map;
}

/** Routes registered anywhere in `sources`, plus `unparsed` registrations the reader could not understand. */
export function newHostRoutes(sources) {
  const constants = stringConstants(sources);
  const resolver = new GroupResolver(sources, constants);
  const routes = [];
  let textual = 0;
  for (const source of sources) {
    textual += [...source.text.matchAll(/\.Map(?:Get|Post|Put|Delete|Patch|Methods)\(/g)].length;
    for (const m of source.text.matchAll(ROUTE)) {
      const where = resolver.resolve(source, m[1], m.index);
      const body = source.text.slice(m.index, statementEnd(source.text, m.index));
      routes.push({
        host: 'new', method: m[2].toUpperCase(), path: where.prefix + m[3], file: source.path, body,
        auth: mergeAuthorization([...where.parts, authorizationOf(body, constants)]),
      });
    }
  }
  return { routes, unparsed: textual - routes.length };
}
