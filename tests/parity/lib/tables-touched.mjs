// Which database tables a route reads and writes, found by reading its handler and the
// methods it calls (up to four levels). Detectable cases only: SQL kept in string literals.
import { statementEnd } from './cs-scan.mjs';

const SIGNATURE = /^[ \t]*(?:(?:public|private|internal|protected|static|async|override|sealed|partial|virtual)\s+)+[\w<>\[\]?,.() ]+?\s+(\w+)\s*(?:<[^>]*>)?\(/gm;
const SQL_TABLE = /\b(from|join|into|update|delete\s+from)\s+(?:only\s+)?"?([a-z_][a-z0-9_]*)"?/gi;
const WRITE_WORDS = /^(into|update|delete)/i;
const MAX_DEPTH = 4;

/** Table names created by the numbered migrations. */
export function knownTables(migrationSources) {
  const names = new Set();
  for (const s of migrationSources) {
    for (const m of s.text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?/gi)) names.add(m[1].toLowerCase());
  }
  return names;
}

function closingParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

function bodyAfterSignature(text, paramsEnd) {
  const rest = text.slice(paramsEnd + 1, paramsEnd + 400);
  const arrow = rest.indexOf('=>');
  const brace = rest.indexOf('{');
  if (arrow >= 0 && (brace < 0 || arrow < brace)) return text.slice(paramsEnd, statementEnd(text, paramsEnd + 1 + arrow));
  if (brace < 0) return '';
  let depth = 0;
  for (let i = paramsEnd + 1 + brace; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(paramsEnd, i + 1);
  }
  return '';
}

// `Type name` pairs of a file (fields, parameters, locals), used to find which class `name.Call()` goes to.
export function typeMap(text) {
  const map = new Map();
  for (const m of text.matchAll(/\b([A-Z]\w*)(?:<[^>]*>)?\s+([a-z_]\w*)\b/g)) map.set(m[2], m[1]);
  return map;
}

/** Every method of the given sources by name: [{ cls, path, body, types }]. */
export class MethodIndex {
  constructor(sources) {
    this.byName = new Map();
    this.sqlFields = new Map();
    this.implementers = new Map();
    for (const s of sources) this.#addSource(s);
  }

  #addSource(source) {
    this.#addFields(source.text);
    this.#addImplementers(source.text);
    const types = typeMap(source.text);
    for (const m of source.text.matchAll(SIGNATURE)) {
      const open = m.index + m[0].length - 1;
      const close = closingParen(source.text, open);
      if (close < 0) continue;
      const body = bodyAfterSignature(source.text, close);
      if (!body) continue;
      const cls = [...source.text.slice(0, m.index).matchAll(/\b(?:class|record|struct)\s+(\w+)/g)].at(-1)?.[1] ?? '';
      const list = this.byName.get(m[1]) ?? [];
      list.push({ cls, path: source.path, body: source.text.slice(open, close + 1) + body, types });
      this.byName.set(m[1], list);
    }
  }

  // SQL kept in `const` / `static readonly string` fields next to the methods that use it.
  #addFields(text) {
    for (const m of text.matchAll(/(?:const|static readonly)\s+string\s+(\w+)\s*=/g)) {
      const list = this.sqlFields.get(m[1]) ?? [];
      list.push(text.slice(m.index, statementEnd(text, m.index)));
      this.sqlFields.set(m[1], list);
    }
  }

  // `class A : IB` makes A an implementation of IB, so a call through IB reaches A's methods.
  #addImplementers(text) {
    for (const m of text.matchAll(/\bclass\s+(\w+)[^{;=]*?:\s*([^{;]+)/g)) {
      for (const base of m[2].split(',').map((b) => b.trim().replace(/<.*$/, ''))) {
        this.implementers.set(base, [...(this.implementers.get(base) ?? []), m[1]]);
      }
    }
  }

  fieldsIn(text) {
    return [...new Set(text.match(/\b[A-Z]\w+\b/g) ?? [])].flatMap((id) => this.sqlFields.get(id) ?? []);
  }

  find(qualifier, name, types) {
    const candidates = this.byName.get(name) ?? [];
    if (!candidates.length) return [];
    const cls = types.get(qualifier) ?? qualifier;
    const classes = new Set([cls, ...(this.implementers.get(cls) ?? [])]);
    const exact = cls ? candidates.filter((c) => classes.has(c.cls)) : [];
    if (exact.length) return exact;
    return candidates.length === 1 ? candidates : [];
  }
}

function sqlTables(text, tables) {
  const read = new Set();
  const written = new Set();
  for (const m of text.matchAll(SQL_TABLE)) {
    const name = m[2].toLowerCase();
    if (tables.has(name)) (WRITE_WORDS.test(m[1]) ? written : read).add(name);
  }
  return { read, written };
}

const CALL = new RegExp(String.raw`\b(?:([A-Za-z_]\w*)\.)?([A-Z]\w*)\s*[(<,)]`, 'g');

/** Finds the tables of a route handler; per-method results are cached so a whole catalog stays fast. */
export class TableReader {
  constructor(index, tables) {
    this.index = index;
    this.tables = tables;
    this.cache = new Map();
  }

  // Tables named in the text itself and the methods it calls, for one method or one route body.
  #inspect(text, types) {
    const sql = [text, ...this.index.fieldsIn(text)].join(String.fromCharCode(10));
    const callees = new Set();
    for (const call of text.matchAll(CALL)) this.index.find(call[1], call[2], types).forEach((m) => callees.add(m));
    return { ...sqlTables(sql, this.tables), callees: [...callees] };
  }

  #ofMethod(method) {
    if (!this.cache.has(method)) this.cache.set(method, this.#inspect(method.body, method.types));
    return this.cache.get(method);
  }

  /** { read: [], written: [] } for a route whose handler text is `body`; `types` are the variable types of its file. */
  tablesOf(body, types = new Map()) {
    const first = this.#inspect(body, types);
    const read = new Set(first.read);
    const written = new Set(first.written);
    const seen = new Set();
    let level = first.callees;
    for (let depth = 0; depth < MAX_DEPTH && level.length; depth++) {
      const next = [];
      for (const method of level.filter((m) => !seen.has(m))) {
        seen.add(method);
        const found = this.#ofMethod(method);
        found.read.forEach((t) => read.add(t));
        found.written.forEach((t) => written.add(t));
        next.push(...found.callees);
      }
      level = next;
    }
    for (const t of written) read.delete(t);
    return { read: [...read].sort(), written: [...written].sort() };
  }
}
