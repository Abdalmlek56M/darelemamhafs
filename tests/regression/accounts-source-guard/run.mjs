// Source guard for wave 2 account and session rules. Reads the code only: no server, no database.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('N-SEC-08 legacy logout revokes the session on the server', () => {
  const auth = read('backend/DarEltahfeez.Api/AuthEndpoints.cs');
  const start = auth.indexOf('"/api/auth/logout"');
  assert.ok(start > 0, 'logout route not found');
  const body = auth.slice(start, auth.indexOf('MapAdminUsers(app)', start));
  assert.match(body, /RevokeSessionsAsync\(db, GetActorId\(principal\), ct\)/);
  assert.match(read('backend/DarEltahfeez.Api/AuthEndpoints.Session.cs'), /SET session_version=session_version\+1 WHERE id=@id/);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`PASS: ${name}`); }
  catch (error) { failed++; console.error(`FAIL: ${name}: ${String(error.message).split('\n')[0]}`); }
}
console.log(failed === 0 ? 'DAR_TEST_RESULT=PASS' : 'DAR_TEST_RESULT=FAIL');
process.exit(failed === 0 ? 0 : 1);
