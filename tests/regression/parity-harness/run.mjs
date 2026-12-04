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
import { isAcceptedDefect, problemsOfDefect } from '../../parity/lib/legacy-defect.mjs';
import { checkOffline } from '../../parity/lib/offline-check.mjs';
import { ParityRun, report } from '../../parity/lib/parity-run.mjs';
import { dumpSql } from '../../parity/lib/table-dump.mjs';
import { RowNormalizer, compareTables, uuidsIn } from '../../parity/lib/row-normalizer.mjs';
import { WriteParityRun, rowChanges, writeReport } from '../../parity/lib/write-parity.mjs';
import { normalizeInitialLockout } from '../../parity/auth/host.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

const lockout = (seconds) => ({ message: `تم إيقاف محاولات الدخول مؤقتًا. أعد المحاولة بعد ${seconds} ثانية.` });
const thirty = normalizeInitialLockout(lockout(30), 429, '30');
const twentyNine = normalizeInitialLockout(lockout(29), 429, '29');
expect(thirty.message === twentyNine.message, 'an initial countdown second changed parity');
expect(normalizeInitialLockout(lockout(29), 429, '30').message === lockout(29).message, 'lockout text disagrees with Retry-After');
expect(normalizeInitialLockout(lockout(31), 429, '31').message === lockout(31).message, 'lockout beyond its initial duration was hidden');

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
expect(dumpSql('students').includes('FROM students t'), 'table dump does not read the table');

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

// Row normaliser: ids the write created are numbered in order, known ids and seed rows stay, times and codes and audit ids go.
{
  const known = new Set([a]);
  const fresh1 = '33333333-3333-4333-8333-333333333333';
  const fresh2 = '44444444-4444-4444-8444-444444444444';
  const dump = {
    audit_log: [{ id: 7, entity_id: fresh1, occurred_at: 'x', details: { path: `/api/circles/${fresh1}`, at: '2026-12-02T10:11:12.123456+00:00' } }],
    circles: [{ id: fresh2, circle_code: 'CIR-20261202101112123-42', teacher_id: a, created_at: 'y' }, { id: fresh1, circle_code: 'ZZ', teacher_id: a, created_at: 'y' }],
  };
  const rows = new RowNormalizer(known).tables(dump);
  const text = JSON.stringify(rows);
  expect(!text.includes(fresh1) && !text.includes(fresh2), 'a new id stayed in the dump');
  expect(text.includes(a) && text.includes('<time>') && text.includes('<code>'), 'known id, time or code not handled');
  expect(!text.includes('occurred_at') && !text.includes('created_at') && !/"id":7/.test(text), 'a volatile column or the audit id stayed');
  expect(rows.audit_log[0].includes('<new#1>') && rows.circles.some((line) => line.includes('<new#2>')), 'new ids are not numbered by first appearance');
  const x1 = '55555555-5555-4555-8555-555555555555';
  const y1 = '66666666-6666-4666-8666-666666666666';
  const other = new RowNormalizer(known).tables({
    audit_log: [{ id: 9, entity_id: x1, details: { path: `/api/circles/${x1}`, at: '2027-01-01T00:00:00Z' } }],
    circles: [{ id: x1, circle_code: 'ZZ', teacher_id: a }, { id: y1, circle_code: 'CIR-20260101000000000-11', teacher_id: a }],
  });
  expect(JSON.stringify(other) === JSON.stringify(rows), 'the same rows with other new ids do not normalise equal');
  // Two rows that differ only by their random ids, returned in a different order by each database, still pair the same way.
  const twin = (ids, students) => ({ circle_enrollments: ids.map((id, i) => ({ id, student_id: students[i], status: 'active' })), students: students.map((id, i) => ({ id, full_name: 'S' + (id === students[0] ? 'one' : 'two'), n: i * 0 })) });
  const e1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', e2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  const s1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', s2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  const f1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', f2 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  const g1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', g2 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
  const one = new RowNormalizer(known); const two = new RowNormalizer(known);
  const left = twin([e1, e2], [s1, s2]);
  const right = { circle_enrollments: [{ id: f1, student_id: g2, status: 'active' }, { id: f2, student_id: g1, status: 'active' }], students: [{ id: g2, full_name: 'Stwo', n: 0 }, { id: g1, full_name: 'Sone', n: 0 }] };
  expect(JSON.stringify(one.tables(left, one.numbering(left))) === JSON.stringify(two.tables(right, two.numbering(right))), 'rows that differ only by new ids pair differently on two databases');
  expect(uuidsIn({ x: [{ id: a.toUpperCase() }] }).has(a), 'uuidsIn is not case-insensitive');
  expect(compareTables({ t: ['a'] }, { t: ['a'] }).length === 0 && compareTables({ t: ['a'] }, { t: ['b'] })[0]?.path === 'rows:t', 'compareTables does not report a changed table');
}

// Write parity run with fake hosts and fake databases: same answer and rows pass, a different row or status fails.
{
  const db = (rows) => ({ rows });
  const makeRun = (cases, answerB, rowsB) => {
    const dumps = new Map([['A', { circles: [] }], ['B', { circles: [] }]]);
    const hostA = { name: 'legacy', async send() { dumps.get('A').circles.push({ id: '77777777-7777-4777-8777-777777777777', name: 'x' }); return { status: 201, headers: {}, json: { id: '77777777-7777-4777-8777-777777777777' } }; } };
    const hostB = { name: 'new', async send() { dumps.get('B').circles.push(rowsB); return answerB; } };
    return new WriteParityRun({ cases, legacy: hostA, modern: hostB, dbA: 'A', dbB: 'B', dump: (name) => structuredClone({ ...dumps.get(name), audit_log: [] }) });
  };
  const writeCase = validateCase({ id: 'w', method: 'POST', path: '/api/circles', writes: true, tables: ['circles'], body: {}, roles: ['owner'] });
  const same = await makeRun([writeCase], { status: 201, headers: {}, json: { id: '88888888-8888-4888-8888-888888888888' } }, { id: '88888888-8888-4888-8888-888888888888', name: 'x' }).run();
  expect(writeReport(same).ok && same[0].changed, 'identical write results reported a diff or no change');
  const badRow = await makeRun([writeCase], { status: 201, headers: {}, json: { id: '88888888-8888-4888-8888-888888888888' } }, { id: '88888888-8888-4888-8888-888888888888', name: 'y' }).run();
  expect(!writeReport(badRow).ok && writeReport(badRow).text.includes('rows:circles+'), 'a different row was not reported');
  const badStatus = await makeRun([writeCase], { status: 403, headers: {}, json: null }, { id: '88888888-8888-4888-8888-888888888888', name: 'x' }).run();
  expect(!writeReport(badStatus).ok && badStatus[0].diffs.some((d) => d.path === 'status'), 'a different status was not reported');
  expect(Object.keys(rowChanges({ t: [] }, { t: [{ id: a }] })).join() === 't+,t-' && db, 'rowChanges has the wrong keys');
  // An id keeps its number between the dump before and after, and the status history counters are not compared.
  const first = '99999999-9999-4999-8999-999999999999';
  const second = '11111111-1111-4111-8111-111111111111';
  const before = { a_first: [{ ref: first }], enrollment_status_history: [{ id: 1, source_audit_id: 5, enrollment_id: first }] };
  const after = { a_first: [{ ref: first }, { ref: second }], enrollment_status_history: [{ id: 1, source_audit_id: 5, enrollment_id: first }, { id: 2, source_audit_id: 9, enrollment_id: second }] };
  const delta = rowChanges(before, after, new Set());
  expect(delta['a_first+'].length === 1 && delta['a_first-'].length === 0 && delta['enrollment_status_history-'].length === 0, 'a new row shifted the numbering of an unchanged one');
  const other = rowChanges({ ...before, enrollment_status_history: [{ id: 7, source_audit_id: 44, enrollment_id: first }] }, { ...after, enrollment_status_history: [{ id: 7, source_audit_id: 44, enrollment_id: first }, { id: 8, source_audit_id: 51, enrollment_id: second }] }, new Set());
  expect(JSON.stringify(other) === JSON.stringify(delta), 'history counters made two equal databases look different');

  // A row only one database holds (a background job added it) and that the write did not touch must not move the numbers.
  const nOne = '33333333-3333-4333-8333-333333333333', nTwo = '44444444-4444-4444-8444-444444444444', stray = '22222222-2222-4222-8222-222222222222';
  const noise = (extra) => ({ notes: [{ id: nOne, text: 'old' }, ...extra] });
  const withStray = rowChanges(noise([{ id: stray, text: 'c' }]), { notes: [{ id: nOne, text: 'old' }, { id: stray, text: 'c' }, { id: nTwo, text: 'new' }] }, new Set());
  const withoutStray = rowChanges(noise([]), { notes: [{ id: nOne, text: 'old' }, { id: nTwo, text: 'new' }] }, new Set());
  expect(JSON.stringify(withStray) === JSON.stringify(withoutStray), 'an untouched row held by one database only moved the id numbers of the changed rows');

  // Ids a case's setup SQL wrote with the same literal value in both databases join the shared fixture (kept as they are).
  const setupId = '55555555-5555-4555-8555-555555555555';
  const setupDumps = new Map([['A', { circles: [] }], ['B', { circles: [] }]]);
  const quiet = { name: 'host', async send() { return { status: 403, headers: {}, json: null }; } };
  const setupRun = new WriteParityRun({
    cases: [validateCase({ id: 'setup-ids', method: 'POST', path: '/api/circles', writes: true, tables: ['circles'], body: {}, roles: ['owner'], setupSql: 'x' })],
    legacy: quiet, modern: quiet, dbA: 'A', dbB: 'B',
    prepare: (name) => setupDumps.get(name).circles.push({ id: setupId, name: 'seeded by setup' }),
    dump: (name) => structuredClone({ ...setupDumps.get(name), audit_log: [] }),
  });
  await setupRun.run();
  expect(setupRun.seedIds.has(setupId), 'an id written by the setup SQL in both databases did not become a shared id');

  const exportCase = validateCase({ id: 'export-circles', method: 'GET', path: '/api/admin/export', writes: true, tables: ['circles'], compareExportSections: true });
  const exported = (circles) => ({ async send() { return { status: 200, headers: {}, json: { sections: { circles } } }; } });
  const alpha = { id: nOne, name: 'Alpha' };
  const beta = { id: nTwo, name: 'Beta' };
  const checkExport = (circles) => new WriteParityRun({
    cases: [exportCase], legacy: exported([alpha, beta]), modern: exported(circles), dbA: 'A', dbB: 'B',
    dump: (_db, tables) => Object.fromEntries(tables.map((table) => [table, []])),
  }).run();
  expect(writeReport(await checkExport([{ ...beta, id: stray }, { ...alpha, id: setupId }])).ok, 'export rows sorted by generated IDs did not match');
  expect(!writeReport(await checkExport([{ ...beta, id: stray }, { ...alpha, id: setupId, name: 'Changed' }])).ok, 'export parity missed a changed field');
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

// Every runner script must at least load: a syntax slip in run-writes.mjs once reached the server unnoticed.
for (const script of ['run-parity.mjs', 'run-live.mjs', 'run-writes.mjs']) {
  const check = spawnSync(process.execPath, ['--check', join(root, 'tests', 'parity', script)], { encoding: 'utf8' });
  expect(check.status === 0, `tests/parity/${script} does not parse: ${check.stderr.split(String.fromCharCode(10))[0]}`);
}

// A documented legacy defect passes only for exactly the two named statuses.
const defectCase = { legacyDefect: { legacyStatus: 500, newStatus: 404, why: 'legacy throws on a missing row' } };
expect(isAcceptedDefect(defectCase, { status: 500 }, { status: 404 }), 'the documented defect was not accepted');
expect(!isAcceptedDefect(defectCase, { status: 500 }, { status: 400 }) && !isAcceptedDefect(defectCase, { status: 200 }, { status: 404 }) && !isAcceptedDefect({}, { status: 500 }, { status: 404 }), 'a different status pair was accepted as the defect');
expect(problemsOfDefect({ legacyStatus: 500, newStatus: 500, why: 'same status twice' }).length === 1 && problemsOfDefect({ legacyStatus: 500, newStatus: 404, why: 'short' }).length === 1, 'an incomplete defect description was accepted');

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('parity-harness PASS');
