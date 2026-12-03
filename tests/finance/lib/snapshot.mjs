// Reads the money snapshot (tests/finance/money-snapshot.sql) from a database through psql. The session is read only, so the
// tool cannot change a row even by mistake; it may be pointed at staging, a scratch restore or (later) production.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pgEnv } from '../../lib/index.mjs';

const SQL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'money-snapshot.sql'), 'utf8');

/** The snapshot of the database named by an Npgsql-style connection string, or by the PG* environment when it is empty. */
export function readSnapshot(connectionString) {
  const env = { ...(connectionString ? pgEnv(connectionString) : process.env), PGOPTIONS: '-c default_transaction_read_only=on' };
  const result = spawnSync('psql', ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { env, input: SQL, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.error) throw new Error(`psql could not run: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`psql failed: ${(result.stderr || '').trim().slice(0, 600)}`);
  return JSON.parse(result.stdout.trim());
}
