// The ZZ data the parity run needs on top of the role accounts: a small school with money in
// January 2026 (tests/parity/fixtures/zz-seed.sql). Applied only to a guarded dar_reg_parity_* database.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlFile } from '../../lib/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const ZZ_SEED_FILE = join(here, '..', 'fixtures', 'zz-seed.sql');

/** Runs the fixture on the database named by `connectionString` (the caller has already guarded it). */
export function applyZzFixture(connectionString) {
  psqlFile(connectionString, ZZ_SEED_FILE);
}
