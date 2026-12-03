// Money reconciliation tools (tests/finance) and their use in the write parity harness. No database, no server.
// Includes a mutation-style check: a host that stores one cent too much must be caught by the harness, in the rows and in the sums.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromCents, sumCents, toCents } from '../../finance/lib/cents.mjs';
import { describeChange, diffSnapshots } from '../../finance/lib/diff.mjs';
import { invariantViolations } from '../../finance/lib/invariants.mjs';
import { OTHER_DATABASE, mustAddUp, mustBeIdentical, report } from '../../finance/lib/reconcile.mjs';
import { validateCase } from '../../parity/lib/cases.mjs';
import { WriteParityRun, writeReport } from '../../parity/lib/write-parity.mjs';
import { compareStates, stateHashes } from '../../parity/lib/state-hash.mjs';

const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Cents: exact, never through floating point. Seeded random amounts round-trip and add up like integers.
let seed = 12345;
const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
for (let i = 0; i < 2000; i++) {
  const cents = BigInt(next()) * 1000n + BigInt(next() % 1000) - 500000n;
  expect(toCents(fromCents(cents)) === cents, `cents ${cents} did not round-trip`);
}
expect(toCents('999999999999.99') === 99999999999999n && toCents('0') === 0n && toCents('7.5') === 750n, 'cents of edge amounts are wrong');
expect(sumCents(['0.10', '0.20']) === 30n, 'the classic 0.1 + 0.2 sum is not exact');
expect(fromCents(sumCents(['1000000000000.01', '0.99'])) === '1000000000001.00', 'a sum past 15 digits lost a cent');
let threw = false;
try { toCents('12.345'); } catch { threw = true; }
expect(threw, 'an amount with three decimals was accepted');

// A snapshot like the one the SQL returns: two students, two months, one teacher.
const snapshot = () => structuredClone({
  totals: {
    chargesLive: { count: 2, sum: '300.00' }, chargesVoid: { count: 0, sum: '0' }, chargesTrashed: { count: 0, sum: '0' },
    paymentsLive: { count: 2, sum: '170.00' }, paymentsVoid: { count: 0, sum: '0' }, paymentsTrashed: { count: 0, sum: '0' },
    operating: { count: 1, sum: '40.00' }, advertising: { count: 0, sum: '0' }, teacherPayable: { count: 1, sum: '50.00' }, collectionReports: { count: 0, sum: '0.00' },
  },
  perStudent: { S1: { due: '200.00', paid: '120.00', balance: '80.00', charges: 1 }, S2: { due: '100.00', paid: '50.00', balance: '50.00', charges: 1 } },
  perMonth: { '2026-01': { due: '200.00', paid: '120.00', operating: '40.00', advertising: '0', teacher: '50.00' }, '2026-02': { due: '100.00', paid: '50.00', operating: '0', advertising: '0', teacher: '0' } },
  perTeacher: { T1: { '2026-01': '50.00' } },
  audit: { 'payment.create': 2 },
  anomalies: { overpaidCharges: 0, livePaymentsOnDeadCharges: 0, negativeAmounts: 0, duplicateLiveCharges: 0, duplicateClientKeys: 0 },
  digests: { payments: 'aaa' },
});
expect(invariantViolations(snapshot()).length === 0, 'a consistent snapshot reported violations');

// Mutations of a consistent snapshot: every one must be caught by name.
const mutate = (change) => { const s = snapshot(); change(s); return invariantViolations(s).join(' | '); };
expect(/payments per student/.test(mutate((s) => { s.perStudent.S1.paid = '120.01'; })), 'one cent more paid for a student was not caught');
expect(/balance of S2/.test(mutate((s) => { s.perStudent.S2.balance = '50.01'; })), 'a wrong balance was not caught');
expect(/charges per month/.test(mutate((s) => { s.perMonth['2026-02'].due = '99.99'; })), 'one cent less due in a month was not caught');
expect(/teacher pay per teacher against the total/.test(mutate((s) => { s.totals.teacherPayable.sum = '50.01'; })), 'a teacher pay total off by a cent was not caught');
expect(/anomaly overpaidCharges/.test(mutate((s) => { s.anomalies.overpaidCharges = 1; })), 'an overpaid charge was not caught');
expect(/anomaly duplicateClientKeys/.test(mutate((s) => { s.anomalies.duplicateClientKeys = 2; })), 'a repeated idempotency key was not caught');

// Diff: exact paths and the change in cents; digests are skipped between two databases and kept on one.
const moved = snapshot();
moved.perStudent.S1.paid = '150.50';
moved.digests.payments = 'bbb';
const changes = diffSnapshots(snapshot(), moved).map(describeChange);
expect(changes.some((c) => c === 'perStudent.S1.paid: "120.00" -> "150.50" (+30.50)'), `diff text wrong: ${changes.join(' | ')}`);
expect(changes.some((c) => c.startsWith('digests.payments')), 'a changed row digest was not reported on one database');
expect(diffSnapshots(snapshot(), moved, { skip: OTHER_DATABASE }).every((c) => !c.path.startsWith('digests')), 'digests were compared between two databases');
expect(mustBeIdentical(snapshot(), snapshot()).ok && !mustBeIdentical(snapshot(), moved).ok, 'identical / changed snapshots misjudged');
const checks = report([{ name: 'same', result: mustBeIdentical(snapshot(), snapshot()) }, { name: 'adds up', result: mustAddUp(moved, 'moved') }]);
expect(!checks.ok && /FAIL adds up/.test(checks.text), 'the report did not fail on a snapshot that does not add up');

// The harness with fake hosts: the same money on both sides passes, a host that stores one cent too much fails twice (rows and sums).
const PAYMENT = '77777777-7777-4777-8777-777777777777';
const makeRun = (centsOnNew) => {
  const dumps = new Map([['A', { payments: [], audit_log: [] }], ['B', { payments: [], audit_log: [] }]]);
  const sums = new Map([['A', 12000], ['B', 12000]]);
  const host = (name, db, extra) => ({ name, async send() {
    dumps.get(db).payments.push({ id: PAYMENT, amount: ((12000 + extra) / 100).toFixed(2) });
    sums.set(db, 12000 + extra);
    return { status: 201, headers: {}, json: { id: PAYMENT } };
  } });
  const snap = (db) => {
    const s = snapshot();
    const paid = BigInt(sums.get(db));
    s.perStudent.S1.paid = fromCents(paid);
    s.perStudent.S1.balance = fromCents(20000n - paid);
    s.perMonth['2026-01'].paid = fromCents(paid);
    s.totals.paymentsLive.sum = fromCents(paid + 5000n);
    return s;
  };
  const c = validateCase({ id: 'pay', method: 'POST', path: '/api/payments', writes: true, tables: ['payments'], body: {}, roles: ['owner'] });
  return new WriteParityRun({ cases: [c], legacy: host('legacy', 'A', 0), modern: host('new', 'B', centsOnNew), dbA: 'A', dbB: 'B', snapshot: snap,
    dump: (db) => structuredClone(dumps.get(db)) });
};
const good = await makeRun(0).run();
expect(writeReport(good).ok, `the same money on both hosts reported a diff: ${writeReport(good).text}`);
const wrong = await makeRun(1).run();
const text = writeReport(wrong).text;
expect(!writeReport(wrong).ok && /rows:payments\+/.test(text), 'a payment one cent too high was not reported in the rows');
expect(/money:moves/.test(text), 'a payment one cent too high was not reported in the money moves');
expect(wrong[0].diffs.some((d) => d.path === 'money:new' && d.kind === 'invariant') === false, 'the invariant fired on a consistent snapshot');

// End state hashes: equal for equal rows whatever the order and the new ids, different for one cent.
const seedIds = new Set();
const rowsOf = (ids, cents) => ({ payments: ids.map((id, i) => ({ id, monthly_charge_id: ids[0], amount: fromCents(BigInt(cents + i)) })), audit_log: [] });
const idsA = ['11111111-aaaa-4aaa-8aaa-000000000001', '11111111-aaaa-4aaa-8aaa-000000000002'];
const idsB = ['22222222-bbbb-4bbb-8bbb-000000000001', '22222222-bbbb-4bbb-8bbb-000000000002'];
expect(compareStates(stateHashes(rowsOf(idsA, 100), seedIds), stateHashes(rowsOf(idsB, 100), seedIds)).length === 0, 'equal rows with different ids hashed differently');
expect(compareStates(stateHashes(rowsOf(idsA, 100), seedIds), stateHashes(rowsOf(idsB, 101), seedIds)).length === 1, 'one cent more did not change the hash');
const withLogin = { ...rowsOf(idsA, 100), audit_log: [{ id: 1, action_code: 'auth.login', entity_type: 'user' }] };
expect(compareStates(stateHashes(withLogin, seedIds), stateHashes(rowsOf(idsB, 100), seedIds)).length === 0, 'a sign-in audit row counted as part of the money trail');

// The shipped SQL is read only and ends in one JSON document; the runner opens the session read only.
const sql = readFileSync(join(root, 'tests', 'finance', 'money-snapshot.sql'), 'utf8');
expect(!/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE)\b/i.test(sql.replace(/--.*$/gm, '')), 'the snapshot SQL changes data');
expect(/default_transaction_read_only=on/.test(readFileSync(join(root, 'tests', 'finance', 'lib', 'snapshot.mjs'), 'utf8')), 'the snapshot session is not read only');

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('money-reconcile PASS');
