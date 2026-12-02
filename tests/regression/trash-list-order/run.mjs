// The trash list orders a parent item before the children that were moved with it in the same transaction
// (they share one deleted_at, so a random id tie-break used to push the parent off the first page).
// Source only: no server, no database. The running behaviour is exercised on staging by server-scripts/j-admin.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', '..', '..', 'backend', 'DarEltahfeez.Api', 'SystemAdminEndpoints.AuditTrash.cs'), 'utf8');
if (!/FROM trash_items WHERE[^"]*ORDER BY deleted_at DESC,\(parent_trash_id IS NOT NULL\),id DESC/.test(src)) {
  console.error('FAIL the trash list must order deleted_at DESC, then parents before children, then id');
  process.exit(1);
}
console.log(JSON.stringify({ suite: 'trash-list-order', ok: true }));
