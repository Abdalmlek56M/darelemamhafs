// Write parity: sends every case of tests/parity/write-cases to the legacy host (database A) and to the new host
// (database B, a clone of A taken after seeding) and compares the answers, the rows left behind and the audit rows.
//   DAR_PARITY_LEGACY_URL / DAR_PARITY_NEW_URL   the two hosts (loopback)
//   DAR_PARITY_DB_LEGACY / DAR_PARITY_DB_NEW     their databases, both named dar_reg_parity_*
//   DAR_PARITY_PASSWORD                           password of the seeded role accounts
// Anything else is refused before a request is sent (tests/lib guard).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeTargets, psql, psqlStdin } from '../lib/index.mjs';
import { ParityTarget } from './lib/client.mjs';
import { loadCases } from './lib/cases.mjs';
import { WriteParityRun, writeReport } from './lib/write-parity.mjs';
import { describeDiff } from './lib/compare.mjs';
import { readSnapshot } from '../finance/lib/snapshot.mjs';

const env = (name) => process.env[name] ?? (console.error(`set ${name}`), process.exit(2));
const [legacyUrl, newUrl, password, dbA, dbB] = ['DAR_PARITY_LEGACY_URL', 'DAR_PARITY_NEW_URL', 'DAR_PARITY_PASSWORD', 'DAR_PARITY_DB_LEGACY', 'DAR_PARITY_DB_NEW'].map(env);

for (const db of [dbA, dbB]) assertSafeTargets({ label: 'PARITY-WRITES', db, urls: [legacyUrl, newUrl], requireDb: true, requireUrls: true, allowDbPatterns: ['dar_reg_parity_*'] });
if (dbA === dbB) { console.error('PARITY-WRITES refusing: both hosts point at the same database'); process.exit(2); }

const cases = await loadCases(join(dirname(fileURLToPath(import.meta.url)), 'write-cases'), (process.env.DAR_PARITY_FILES ?? '').split(',').filter(Boolean));
const legacy = new ParityTarget({ name: 'legacy', base: legacyUrl, password });
const modern = new ParityTarget({ name: 'new', base: newUrl, loginBase: legacyUrl, password });
modern.cookies = legacy.cookies; // one login per role, on the legacy host: the new host accepts that cookie (ADR-0006)

// Sign every role in first, so sign-in rows are written before the first row dump.
for (const role of new Set(cases.flatMap((c) => c.roles))) await legacy.cookieFor(role);

// The audit id counter is not data: a transaction that rolls back (a unique violation, say) burns an id on the host that tried it. Before
// every case both counters are set to the higher one, so the ids a case writes (and quotes in its answer) are the same on both sides.
const SEQUENCE = `pg_get_serial_sequence('audit_log','id')`;
const align = (a, b) => {
  const last = (db) => Number(psql(db, `SELECT coalesce((SELECT last_value FROM pg_sequences WHERE sequencename = split_part(${SEQUENCE}, '.', 2)), 0)`));
  const top = Math.max(last(a), last(b), 1);
  for (const db of [a, b]) psql(db, `SELECT setval(${SEQUENCE}, ${top})`);
};
const run = new WriteParityRun({ cases, legacy, modern, dbA, dbB, prepare: (db, sql) => psqlStdin(db, sql), snapshot: readSnapshot, align });
const { text, ok } = writeReport(await run.run());
console.log(text);
// The end state: every money row and the audit trail hashed table by table, and the money sums of the two databases, must be identical.
const state = run.finalState();
console.log(['', 'final state (every money row and the audit trail, hashed):', ...state.lines, ...state.diffs.map((d) => `  ${describeDiff(d)}`)].join(String.fromCharCode(10)));
process.exit(ok && state.diffs.length === 0 ? 0 : 1);
