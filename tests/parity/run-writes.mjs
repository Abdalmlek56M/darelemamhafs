// Write parity: sends every case of tests/parity/write-cases to the legacy host (database A) and to the new host
// (database B, a clone of A taken after seeding) and compares the answers, the rows left behind and the audit rows.
//   DAR_PARITY_LEGACY_URL / DAR_PARITY_NEW_URL   the two hosts (loopback)
//   DAR_PARITY_DB_LEGACY / DAR_PARITY_DB_NEW     their databases, both named dar_reg_parity_*
//   DAR_PARITY_PASSWORD                           password of the seeded role accounts
// Anything else is refused before a request is sent (tests/lib guard).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeTargets, psqlStdin } from '../lib/index.mjs';
import { ParityTarget } from './lib/client.mjs';
import { loadCases } from './lib/cases.mjs';
import { WriteParityRun, writeReport } from './lib/write-parity.mjs';

const env = (name) => process.env[name] ?? (console.error(`set ${name}`), process.exit(2));
const [legacyUrl, newUrl, password, dbA, dbB] = ['DAR_PARITY_LEGACY_URL', 'DAR_PARITY_NEW_URL', 'DAR_PARITY_PASSWORD', 'DAR_PARITY_DB_LEGACY', 'DAR_PARITY_DB_NEW'].map(env);

for (const db of [dbA, dbB]) assertSafeTargets({ label: 'PARITY-WRITES', db, urls: [legacyUrl, newUrl], requireDb: true, requireUrls: true, allowDbPatterns: ['dar_reg_parity_*'] });
if (dbA === dbB) { console.error('PARITY-WRITES refusing: both hosts point at the same database'); process.exit(2); }

const cases = await loadCases(join(dirname(fileURLToPath(import.meta.url)), 'write-cases'));
const legacy = new ParityTarget({ name: 'legacy', base: legacyUrl, password });
const modern = new ParityTarget({ name: 'new', base: newUrl, loginBase: legacyUrl, password });
modern.cookies = legacy.cookies; // one login per role, on the legacy host: the new host accepts that cookie (ADR-0006)

// Sign every role in first, so sign-in rows are written before the first row dump.
for (const role of new Set(cases.flatMap((c) => c.roles))) await legacy.cookieFor(role);

const run = new WriteParityRun({ cases, legacy, modern, dbA, dbB, prepare: (db, sql) => psqlStdin(db, sql) });
const { text, ok } = writeReport(await run.run());
console.log(text);
process.exit(ok ? 0 : 1);
