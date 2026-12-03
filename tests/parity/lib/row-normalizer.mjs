// Makes the rows of two databases comparable after the same write: columns that differ by nature are dropped,
// times and generated codes become placeholders, and ids the write created (not present before it) are numbered
// by order of appearance in the sorted dump, so "the new slot belongs to the new circle" is still checked.
import { numberNewIds } from './id-numbering.mjs';

const VOLATILE_COLUMNS = new Set(['created_at', 'updated_at', 'deleted_at', 'occurred_at', 'requested_at', 'trashed_at', 'restored_at', 'source_audit_id']);
// Counters the database hands out (the audit row id, the status history row id) differ between two databases by nature.
const COUNTER_TABLES = new Set(['audit_log', 'enrollment_status_history']);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const ONE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)?/g;
const GENERATED_CODE = /\b(?:CIR|STU|TCH)-\d{17}-\d{2}\b/g;
const NEW_ID = '<new>';

// A password hash carries a random salt, so two hosts never store the same text; only its format is compared.
const hashMarker = (value) => (typeof value === 'string' && value.startsWith('pbkdf2-sha256$') ? '<pbkdf2-hash>' : value);
const backupAuditMetadata = (value) => ({
  ...value,
  FileName: typeof value.FileName === 'string' && /^DarEltahfeez_.+\.backup$/.test(value.FileName) ? '<backup-file>' : value.FileName,
  SizeBytes: Number.isSafeInteger(value.SizeBytes) && value.SizeBytes > 0 ? '<backup-size>' : value.SizeBytes,
});

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
};

/** Every uuid that appears anywhere in the rows (lower-case). */
export function uuidsIn(rowsByTable) {
  return new Set([...JSON.stringify(rowsByTable).matchAll(UUID)].map((m) => m[0].toLowerCase()));
}

export class RowNormalizer {
  /** `known`: the uuids that existed before the write. */
  constructor(known) {
    this.known = known;
  }

  #stripped(table, row) {
    const out = {};
    for (const [key, value] of Object.entries(row)) {
      if (VOLATILE_COLUMNS.has(key) || (COUNTER_TABLES.has(table) && key === 'id')) continue;
      out[key] = key === 'password_hash' ? hashMarker(value) : value;
      if (table === 'audit_log' && row.action_code === 'backup.created' && key === 'after_data' && value) {
        out[key] = backupAuditMetadata(value);
      }
    }
    return canonical(out).replace(TIME, '<time>').replace(GENERATED_CODE, '<code>');
  }

  #anonymous(text) {
    return text.replace(UUID, (id) => (this.known.has(id.toLowerCase()) ? id.toLowerCase() : NEW_ID));
  }

  /** The rows of one table as sorted text lines. */
  rows(table, rows) {
    const items = rows.map((row) => this.#stripped(table, row)).map((raw) => ({ raw, anon: this.#anonymous(raw) }));
    return items.sort((x, y) => (x.anon < y.anon ? -1 : x.anon > y.anon ? 1 : 0)).map((item) => item.raw);
  }

  /** One numbering for the new ids of several dumps (earlier dumps win), independent of the order rows came back in. */
  numbering(...dumps) {
    const lines = [];
    for (const dump of dumps) {
      for (const table of Object.keys(dump).sort()) {
        for (const row of dump[table]) {
          const own = typeof row.id === 'string' && ONE_UUID.test(row.id) && !this.known.has(row.id.toLowerCase()) ? row.id.toLowerCase() : undefined;
          lines.push({ table, text: this.#stripped(table, row), own });
        }
      }
    }
    return numberNewIds(lines, this.known);
  }

  /** { table: lines[] } for a whole dump; ids created by the write are numbered across all tables in table order. */
  tables(dump, numbers = new Map()) {
    const out = {};
    for (const table of Object.keys(dump).sort()) {
      out[table] = this.rows(table, dump[table]).map((line) => line.replace(UUID, (id) => {
        const key = id.toLowerCase();
        if (this.known.has(key)) return key;
        if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
        return `<new#${numbers.get(key)}>`;
      })).sort();
    }
    return out;
  }
}

/** Differences between two normalised dumps: one entry per table that does not match, listing rows on only one side. */
export function compareTables(expected, actual) {
  const diffs = [];
  for (const table of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const left = expected[table] ?? [];
    const right = actual[table] ?? [];
    if (JSON.stringify(left) === JSON.stringify(right)) continue;
    const onlyLeft = left.filter((line) => !right.includes(line));
    const onlyRight = right.filter((line) => !left.includes(line));
    diffs.push({ path: `rows:${table}`, kind: 'rows', expected: onlyLeft.length ? onlyLeft : `${left.length} rows`, actual: onlyRight.length ? onlyRight : `${right.length} rows` });
  }
  return diffs;
}
