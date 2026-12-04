// Wave 7 extra checks on BOTH hosts, on disposable dar_reg_parity_* databases (rate limit raised by the harness):
//  1. timing: an unknown user and a known user with a wrong password cost the same (median within 35 percent of each other), so the
//     answer time does not reveal which usernames exist;
//  2. concurrency: 30 parallel correct logins all succeed with usable cookies; 30 parallel wrong passwords never answer 5xx, never
//     unlock a locked account and leave one consistent lock row.
// Environment as run-auth.mjs. Nothing is stored: cookies live in memory only.
import { psql, assertSafeTargets } from '../lib/index.mjs';
import assert from 'node:assert/strict';
import { AuthHost } from './auth/host.mjs';
import { PASSWORD, seed } from './auth/fixture.mjs';

const env = (name) => process.env[name] ?? (console.error(`set ${name}`), process.exit(2));
const hosts = [['legacy', 'DAR_PARITY_LEGACY_URL', 'DAR_PARITY_DB_LEGACY'], ['new', 'DAR_PARITY_NEW_URL', 'DAR_PARITY_DB_NEW']].map(([name, u, d]) => {
  const [base, db] = [env(u), env(d)];
  assertSafeTargets({ label: 'AUTH-TIMING', db, urls: [base], requireDb: true, requireUrls: true, allowDbPatterns: ['dar_reg_parity_*'] });
  return new AuthHost({ name, base, db });
});
const failures = [];
const check = (ok, message) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`); if (!ok) failures.push(message); };
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
};
const login = (h, username, password) => fetch(`${h.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
const timed = async (h, username) => {
  const t = process.hrtime.bigint();
  const response = await login(h, username, 'definitely-wrong');
  await response.text();
  assert.equal(response.status, 401, `${h.name}: timed request must reach password verification`);
  return Number(process.hrtime.bigint() - t) / 1e6;
};

async function timingPair(h, index) {
  // Clear previous failures and reverse the order on every pair to balance connection and DB warm-up.
  psql(h.db, "DELETE FROM login_attempts WHERE username LIKE 'zz_w7_%'");
  const unknown = `zz_w7_nobody_${index}`;
  if (index % 2 === 0) return [await timed(h, unknown), await timed(h, 'zz_w7_plain')];
  const knownMs = await timed(h, 'zz_w7_plain');
  return [await timed(h, unknown), knownMs];
}

for (const h of hosts) {
  seed(h.db);
  for (let i = 0; i < 4; i++) await timingPair(h, i);
  const unknown = [], known = [], differences = [];
  for (let i = 0; i < 24; i++) {
    const [unknownMs, knownMs] = await timingPair(h, i);
    unknown.push(unknownMs);
    known.push(knownMs);
    differences.push((unknownMs - knownMs) / Math.max(unknownMs, knownMs));
  }
  const [mu, mk] = [median(unknown), median(known)];
  const medianDifference = median(differences);
  check(Math.abs(medianDifference) < 0.35, `${h.name}: unknown user ${mu.toFixed(0)} ms vs wrong password ${mk.toFixed(0)} ms (24 pairs; median pair difference ${(medianDifference * 100).toFixed(1)}%)`);

  psql(h.db, `DELETE FROM login_attempts WHERE username LIKE 'zz_w7_%'`);
  const good = await Promise.all(Array.from({ length: 30 }, () => login(h, 'zz_w7_second', PASSWORD)));
  check(good.every((r) => r.status === 200 && r.headers.getSetCookie().length === 1), `${h.name}: 30 parallel correct logins all 200 with one cookie`);
  const cookie = good[0].headers.getSetCookie()[0].split(';')[0];
  check((await h.call('GET', '/api/auth/me', { cookie })).status === 200, `${h.name}: a cookie of the parallel logins is valid`);

  const bad = await Promise.all(Array.from({ length: 30 }, () => login(h, 'zz_w7_lock', 'definitely-wrong')));
  const codes = new Set(bad.map((r) => r.status));
  check([...codes].every((c) => c === 401 || c === 429), `${h.name}: 30 parallel wrong passwords answer only 401 or 429 (saw ${[...codes].join(',')})`);
  const row = JSON.parse(psql(h.db, `SELECT coalesce(json_agg(t), '[]') FROM (SELECT failed_attempts, locked_until IS NOT NULL AS locked FROM login_attempts WHERE username='zz_w7_lock') t`));
  check(row.length === 1 && row[0].locked && row[0].failed_attempts >= 5 && row[0].failed_attempts <= 20, `${h.name}: one lock row after the burst ${JSON.stringify(row)}`);
  const during = await login(h, 'zz_w7_lock', PASSWORD);
  check(during.status === 429 && during.headers.has('retry-after'), `${h.name}: the right password is refused while the account is locked`);
  psql(h.db, `DELETE FROM login_attempts WHERE username LIKE 'zz_w7_%'`);
}
console.log(failures.length ? `AUTH-TIMING FAIL (${failures.length})` : 'AUTH-TIMING PASS');
process.exit(failures.length ? 1 : 0);
