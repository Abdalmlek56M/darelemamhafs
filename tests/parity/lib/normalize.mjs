// Turns a response into a stable value: volatile data (ids, times, counters) is replaced by
// placeholders so two runs on different databases can be compared structurally.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const GENERATED_CODE = /^(?:CIR|STU|TCH)-\d{17}-\d{2}$/;
const DEFAULT_VOLATILE_KEYS = ['createdAt', 'updatedAt', 'generatedAt', 'serverTime', 'lastLoginAt', 'expiresAt', 'requestId', 'traceId'];
export const DEFAULT_HEADERS = ['content-type', 'cache-control', 'x-total-count', 'x-page', 'x-page-size', 'x-has-more'];
const COOKIE_FLAGS = ['httponly', 'secure', 'samesite', 'path'];

/** Replaces uuids by `<uuid#n>` (n = order of first appearance), timestamps by `<time>`, generated record codes by `<code>`, volatile keys by `<volatile>`. */
export class Normalizer {
  constructor({ volatileKeys = [], ignorePaths = [] } = {}) {
    this.volatileKeys = new Set([...DEFAULT_VOLATILE_KEYS, ...volatileKeys]);
    this.ignorePaths = new Set(ignorePaths);
    this.uuids = new Map();
  }

  value(input, path = '$') {
    if (this.ignorePaths.has(path)) return '<ignored>';
    if (Array.isArray(input)) return input.map((item) => this.value(item, `${path}[]`));
    if (input && typeof input === 'object') return this.#object(input, path);
    return this.#scalar(input);
  }

  #object(input, path) {
    const out = {};
    for (const key of Object.keys(input).sort()) {
      out[key] = this.volatileKeys.has(key) && input[key] !== null ? '<volatile>' : this.value(input[key], `${path}.${key}`);
    }
    return out;
  }

  #scalar(input) {
    if (typeof input !== 'string') return input;
    if (UUID.test(input)) {
      const id = input.toLowerCase();
      if (!this.uuids.has(id)) this.uuids.set(id, this.uuids.size + 1);
      return `<uuid#${this.uuids.get(id)}>`;
    }
    if (GENERATED_CODE.test(input)) return '<code>';
    return TIMESTAMP.test(input) ? '<time>' : input;
  }
}

function cookieShape(cookie) {
  const [pair, ...flags] = cookie.split(';').map((part) => part.trim());
  const kept = flags.map((f) => f.split('=')[0].toLowerCase()).filter((f) => COOKIE_FLAGS.includes(f));
  return `${pair.split('=')[0]}; ${kept.sort().join('; ')}`;
}

/** Header names and values kept for comparison; cookies keep their name and flags but never the value. */
export function pickHeaders(headers, names = DEFAULT_HEADERS) {
  const out = {};
  for (const name of names) {
    const value = headers.get(name);
    if (value !== null) out[name] = value;
  }
  const cookies = headers.getSetCookie ? headers.getSetCookie() : [];
  if (cookies.length) out['set-cookie'] = cookies.map(cookieShape).sort();
  return out;
}

/** The response without the named headers (a golden recorded before a case dropped them still compares). */
export function withoutHeaders(response, names = []) {
  const drop = new Set(names.map((name) => name.toLowerCase()));
  return { ...response, headers: Object.fromEntries(Object.entries(response.headers ?? {}).filter(([name]) => !drop.has(name))) };
}

/**
 * A list whose rows share one timestamp has no defined order (the tie breaks on a random id): a case may name the keys to order its
 * rows by ("sortBy", before the ids are numbered), the same on both hosts, so only the content is compared. Anything but a list is returned unchanged.
 */
function sorted(body, keys) {
  if (!Array.isArray(body) || !keys?.length) return body;
  const masked = (row) => JSON.stringify(row).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>');
  const key = (row) => JSON.stringify([...keys.map((name) => row?.[name] ?? null), masked(row)]);
  return [...body].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** Normalized { status, headers, body } of a raw { status, headers, json, text } response. */
export function normalizeResponse(raw, options = {}) {
  const normalizer = new Normalizer(options);
  const body = raw.json !== undefined && raw.json !== null ? normalizer.value(sorted(raw.json, options.sortBy)) : raw.text ?? null; // sorted first: the id numbers follow the order
  return withoutHeaders({ status: raw.status, headers: raw.headers ?? {}, body }, options.dropHeaders);
}
