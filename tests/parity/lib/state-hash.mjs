// After all write cases: every row of every money table and the whole audit trail, hashed table by table, for the legacy database and
// the new one. Ids the cases created are numbered by what they contain, so two databases with the same rows give the same hash.
import { createHash } from 'node:crypto';
import { RowNormalizer, uuidsIn } from './row-normalizer.mjs';

export const STATE_TABLES = ['monthly_charges', 'payments', 'operating_expenses', 'advertising_expenses', 'collection_reports', 'teacher_attendance', 'audit_log'];
const sha = (lines) => createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);

/** { table: { rows, hash } } for a dump; `seedIds` are the ids both databases share (the fixture), the rest are numbered. */
export function stateHashes(rawDump, seedIds) {
  // Sign-ins happen on the legacy host only (the new host accepts that cookie), so their audit rows are not part of the money trail.
  const dump = { ...rawDump, audit_log: (rawDump.audit_log ?? []).filter((row) => !String(row.action_code ?? '').startsWith('auth.')) };
  const normalizer = new RowNormalizer(seedIds);
  const lines = normalizer.tables(dump, normalizer.numbering(dump));
  return Object.fromEntries(Object.entries(lines).map(([table, rows]) => [table, { rows: rows.length, hash: sha(rows) }]));
}

/** Differences between the legacy and the new hashes, one per table that does not match. */
export function compareStates(legacy, modern) {
  return Object.keys(legacy).filter((table) => JSON.stringify(legacy[table]) !== JSON.stringify(modern[table]))
    .map((table) => ({ path: `state:${table}`, kind: 'state', expected: legacy[table], actual: modern[table] }));
}

export const stateReport = (legacy, modern) =>
  Object.keys(legacy).map((table) => `${legacy[table].hash === modern[table]?.hash ? 'ok  ' : 'DIFF'} ${table.padEnd(20)} legacy ${legacy[table].rows} rows ${legacy[table].hash}  new ${modern[table]?.rows} rows ${modern[table]?.hash}`);

export { uuidsIn };
