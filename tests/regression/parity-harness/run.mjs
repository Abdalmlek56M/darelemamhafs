// Parity harness unit suite: normalising, comparing, recording and replaying with fake hosts.
// No server, no database. The live runs happen on the server (tests/parity/README.md).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareResponses } from '../../parity/lib/compare.mjs';
import { validateCase, loadCases } from '../../parity/lib/cases.mjs';
import { GoldenStore } from '../../parity/lib/golden.mjs';
import { Normalizer, normalizeResponse } from '../../parity/lib/normalize.mjs';
import { ROLES } from '../../parity/lib/roles.mjs';
import { checkOffline } from '../../parity/lib/offline-check.mjs';
import { ParityRun, report } from '../../parity/lib/parity-run.mjs';
import { dumpSql } from '../../parity/lib/table-dump.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// Normalizer: uuids by order of appearance, times, volatile keys, ignored paths.
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const n1 = new Normalizer({ ignorePaths: ['$.noise'] }).value({ x: a, y: [b, a], at: '2026-01-02T03:04:05Z', createdAt: 'whenever', noise: 5, name: 'علي' });
expect(n1.x === '<uuid#1>' && n1.y[0] === '<uuid#2>' && n1.y[1] === '<uuid#1>', 'uuids are not numbered by first appearance');
expect(n1.at === '<time>' && n1.createdAt === '<volatile>' && n1.noise === '<ignored>' && n1.name === 'علي', 'time, volatile key, ignored path or text changed');
const other = new Normalizer().value({ x: b, y: [a, b] });
expect(JSON.stringify(other).includes('<uuid#1>'), 'ids from another database do not normalise to the same placeholders');

// Compare: status, value, type, missing, extra keys, array length; shapeOnly ignores values.
const base = { status: 200, headers: { 'content-type': 'application/json' }, body: { rows: [{ id: 1, name: 'a' }], total: 1 } };
expect(compareResponses(base, structuredClone(base)).length === 0, 'identical responses differ');
const changed = { status: 200, headers: {}, body: { rows: [{ id: 1, name: 'b', extra: true }], total: '1' } };
const kinds = compareResponses(base, changed).map((d) => `${d.path}:${d.kind}`).sort();
expect(kinds.join() === 'body.rows[0].extra:extra,body.rows[0].name:value,body.total:type,header:content-type:value', `unexpected diffs: ${kinds.join()}`);
expect(compareResponses({ ...base, status: 403 }, base)[0]?.path === 'status', 'status change not reported');
const shaped = compareResponses(base, { ...base, body: { rows: [{ id: 9, name: 'z' }, { id: 8, name: 'y' }], total: 2 } }, { shapeOnly: true });
expect(shaped.length === 0, 'shapeOnly should ignore values and array length');

// Cases: validation rules.
expect(throws(() => validateCase({ id: 'x', method: 'POST', path: '/api/x' })), 'a POST without writes:true must be refused');
expect(throws(() => validateCase({ id: 'x', method: 'POST', path: '/api/x', writes: true })), 'a writing case without tables must be refused');
expect(throws(() => validateCase({ id: 'x', method: 'GET', path: 'api/x' })), 'a relative path must be refused');
expect(throws(() => validateCase({ id: 'x', method: 'GET', path: '/api/x', roles: ['nobody'] })), 'an unknown role must be refused');
expect(throws(() => dumpSql('students; DROP TABLE students')), 'table dump accepted a bad table name');
expect(dumpSql('students').includes("- 'created_at'"), 'table dump keeps volatile columns');

// Record, replay and compare against fake hosts; the write guard.
class FakeTarget {
  constructor(answer, name = 'legacy') { this.answer = answer; this.name = name; }
  async send(role, c) { return this.answer(role, c); }
}
const answerFrom = (money) => (role) => (role === 'anonymous'
  ? { status: 401, headers: {}, json: null, text: '' }
  : { status: 200, headers: {}, json: { billed: money, rows: [{ id: a, createdAt: 'now' }] } });
const dir = mkdtempSync(join(tmpdir(), 'dar-parity-'));
try {
  const store = new GoldenStore(dir);
  const cases = [validateCase({ id: 'demo', method: 'GET', path: '/api/summary/profit', roles: ['owner', 'anonymous'] })];
  const run = new ParityRun({ store, cases });
  expect(await run.record(new FakeTarget(answerFrom(100))) === 2 && store.ids().join() === 'demo.anonymous,demo.owner', 'record did not write one golden per role');
  expect(report(await run.replay(new FakeTarget(answerFrom(100), 'new'))).ok, 'replay of an identical host reports a diff');
  const wrong = report(await run.replay(new FakeTarget(answerFrom(101), 'new')));
  expect(!wrong.ok && wrong.text.includes('body.billed [value]'), 'replay missed a changed number');
  expect(report(await run.compare(new FakeTarget(answerFrom(5)), new FakeTarget(answerFrom(5), 'new'))).ok, 'live compare of equal hosts reports a diff');
  const writing = new ParityRun({ store, cases: [validateCase({ id: 'w', method: 'POST', path: '/api/x', writes: true, tables: ['students'] })] });
  let refused = false;
  try { await writing.record(new FakeTarget(answerFrom(1))); } catch { refused = true; }
  expect(refused, 'a writing case ran without --allow-writes');

  // Offline consistency: a golden without a case, and a case that is not a legacy route.
  const catalog = { routes: [{ host: 'legacy', method: 'GET', path: '/api/summary/profit' }, { host: 'new', method: 'GET', path: '/api/summary/profit' }] };
  expect(checkOffline({ cases, catalog, goldenIds: ['demo.owner'] }).length === 0, 'offline check rejects a consistent set');
  expect(checkOffline({ cases, catalog, goldenIds: ['old.owner'] }).length === 1, 'offline check missed a golden without a case');
  expect(checkOffline({ cases: [validateCase({ id: 'z', method: 'GET', path: '/api/nope' })], catalog, goldenIds: [] }).length === 2, 'offline check missed an unknown route');

  // A case only the new host answers: recorded from it, replayed only against it, never against legacy.
  const newOnly = [validateCase({ id: 'v1', method: 'GET', path: '/api/summary/profit', roles: ['owner'], hosts: ['new'] })];
  const newRun = new ParityRun({ store, cases: newOnly });
  expect(await newRun.record(new FakeTarget(answerFrom(7))) === 0, 'a new-only case was recorded from legacy');
  expect(await newRun.record(new FakeTarget(answerFrom(7), 'new')) === 1, 'a new-only case was not recorded from the new host');
  expect((await newRun.replay(new FakeTarget(answerFrom(7)))).length === 0, 'a new-only case was replayed against legacy');
  expect(report(await newRun.replay(new FakeTarget(answerFrom(7), 'new'))).ok, 'a new-only case does not replay against the new host');
  expect(throws(() => validateCase({ id: 'x', method: 'GET', path: '/api/x', hosts: ['mars'] })), 'an unknown host must be refused');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// The shipped cases and goldens agree with the catalog (the `check` mode of the runner).
const loaded = await loadCases(join(root, 'tests', 'parity', 'cases'));
expect(loaded.length > 0, 'no parity cases shipped');
const check = spawnSync(process.execPath, [join(root, 'tests', 'parity', 'run-parity.mjs'), 'check'], { encoding: 'utf8' });
expect(check.status === 0, `run-parity check failed: ${check.stderr.trim()}`);
const refusedProduction = spawnSync(process.execPath, [join(root, 'tests', 'parity', 'run-parity.mjs'), 'record'], {
  encoding: 'utf8',
  env: { ...process.env, DAR_TEST_DATABASE: 'Host=127.0.0.1;Database=dar_prod;Username=x;Password=y', DAR_PARITY_LEGACY_URL: 'http://127.0.0.1:1', DAR_PARITY_PASSWORD: 'x' },
});
expect(refusedProduction.status === 2 && /refusing/.test(refusedProduction.stderr), 'record ran against a database that is not dar_reg_parity_*');

// A case may drop headers that move with the data (a live total) before the comparison.
const dropped = normalizeResponse({ status: 200, headers: { 'x-total-count': '9', 'x-page': '1' }, json: [] }, { dropHeaders: ['X-Total-Count'] });
expect(!('x-total-count' in dropped.headers) && dropped.headers['x-page'] === '1', 'ignoreHeaders did not drop exactly the named header');

// The ZZ fixture: only ZZ rows, a scope row for the restricted role, and every role has an account name.
const zzSeed = readFileSync(join(root, 'tests', 'parity', 'fixtures', 'zz-seed.sql'), 'utf8');
expect(/zz_parity_scoped/.test(zzSeed) && /INSERT INTO app_user_scopes/.test(zzSeed), 'the fixture has no scope row for the restricted role');
expect(!/(DELETE|UPDATE|TRUNCATE|DROP)\s/i.test(zzSeed.replace(/ON CONFLICT[^;]*/gi, '')), 'the fixture may only insert');
expect(Object.entries(ROLES).every(([role, spec]) => role === 'anonymous' || /^zz_parity_/.test(spec.username)), 'a parity role does not use a zz_parity_ account');

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('parity-harness PASS');
