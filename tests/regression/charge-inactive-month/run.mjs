// A charge on a live enrollment that has no active day in the month must say so (409), not claim the record is missing (404).
// Source only: no server, no database. The running behaviour is exercised on staging by server-scripts/j-admin.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', '..', '..', 'backend', 'DarEltahfeez.Api', 'Financial', 'ChargeCreateEndpoint.cs'), 'utf8');
const failures = [];
if (!/FROM circle_enrollments WHERE id=@id AND is_trashed=FALSE/.test(src)) failures.push('the empty-insert branch no longer checks that the enrollment is live');
if (!/Results\.Conflict\(new \{ message = "الطالب ليس له أي يوم نشط/.test(src)) failures.push('an enrollment with no active day in the month must answer 409 with its own message');
if (failures.length) { for (const f of failures) console.error('FAIL ' + f); process.exit(1); }
console.log(JSON.stringify({ suite: 'charge-inactive-month', ok: true }));
