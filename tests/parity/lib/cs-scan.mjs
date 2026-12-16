// Small source-reading helpers shared by the route catalog and the scope route matrix.
// Source only: no server, no database, no dependencies.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const BS = String.fromCharCode(92);
const SKIP_DIRS = new Set(['bin', 'obj', 'node_modules', '.git', 'dist']);

/** Every file under `dir` whose name ends with one of `extensions`, in stable order. */
export function walk(dir, extensions = ['.cs'], out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, extensions, out);
    else if (extensions.some((e) => name.endsWith(e))) out.push(path);
  }
  return out;
}

/** Forward-slash path of `file` relative to `root`. */
export function rel(root, file) {
  return relative(root, file).split(BS).join('/');
}

/** Reads every file once: [{ file, path, text }]. */
export function readSources(root, dirs, extensions = ['.cs']) {
  return dirs.flatMap((d) => walk(join(root, d), extensions))
    .map((file) => ({ file, path: rel(root, file), text: readFileSync(file, 'utf8') }));
}

// End of the statement that starts at `from`: first ';' outside brackets, strings and comments.
export function statementEnd(src, from) {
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

const bodyCache = new WeakMap();

// Text of the method `name` (signature to closing brace), searched in every source text. Cached per sources array.
export function methodBody(sources, name) {
  const cache = bodyCache.get(sources) ?? new Map();
  bodyCache.set(sources, cache);
  if (!cache.has(name)) cache.set(name, findMethodBody(sources, name));
  return cache.get(name);
}

function findMethodBody(sources, name) {
  const sig = new RegExp(String.raw`^\s*(?:(?:private|public|internal|static|async|sealed|partial)\s+)+[^=;{}]*\b` + name + String.raw`\s*[(<]`, 'm');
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
