// Wave 5 writes, charges: POST /api/charges, PUT /api/charges/{id}, POST /api/charges/{id}/void. Fixture: fixtures/finance-write-setup.mjs
// (inserted by the first case). Roles: manager (every right but users.manage), scopedManager (the same, circle A only), finance (read and
// create, no edit or void), scoped (read and create, circle A only), editor (no money rights), anonymous.
// ENROLL(6) (circle A, live all year) takes the new charges; ENROLL(2) is in circle B (outside the scoped accounts).
import { CHARGE, EMPTY, ENROLL, FINANCE_SETUP, MISSING, MONEY_TABLES } from '../fixtures/finance-write-setup.mjs';

const WRITERS = ['manager', 'scopedManager', 'finance', 'scoped', 'editor', 'anonymous'];
const create = (id, body, roles = ['manager'], extra = {}) =>
  ({ id, method: 'POST', path: '/api/charges', body, roles, writes: true, tables: MONEY_TABLES, ...extra });
const update = (id, chargeId, body, roles = ['manager']) =>
  ({ id, method: 'PUT', path: `/api/charges/${chargeId}`, body, roles, writes: true, tables: MONEY_TABLES });
const voidIt = (id, chargeId, body, roles = ['manager']) =>
  ({ id, method: 'POST', path: `/api/charges/${chargeId}/void`, body, roles, writes: true, tables: MONEY_TABLES });
const charge = (enrollment, month, amountDue, note = null) => ({ enrollmentId: enrollment, billingMonth: month, amountDue, note });
const key = (value) => ({ 'Idempotency-Key': value });

export const cases = [
  // Create: the plain case, a note that needs trimming, a zero fee, rounding to two decimals, a duplicate month.
  create('charge-create', charge(ENROLL(6), '2026-03', 150), ['manager'], { setupSql: FINANCE_SETUP }),
  create('charge-create-duplicate-month', charge(ENROLL(6), '2026-03', 150)),
  create('charge-create-note-trimmed', charge(ENROLL(6), '2026-11', 99.5, '  ZZ note  ')),
  create('charge-create-zero-fee', charge(ENROLL(6), '2026-12', 0)),
  create('charge-create-rounds-three-decimals', charge(ENROLL(6), '2027-01', 100.005)),
  create('charge-create-big-fee', charge(ENROLL(6), '2027-02', 9999999999.99)),
  // Idempotency: the same key twice answers the first charge again; a new key on a taken month is a conflict.
  create('charge-create-keyed', charge(ENROLL(6), '2027-03', 77), ['manager'], { headers: key('zz-charge-key-1') }),
  create('charge-create-keyed-replay', charge(ENROLL(6), '2027-03', 77), ['manager'], { headers: key('zz-charge-key-1') }),
  create('charge-create-keyed-replay-other-body', charge(ENROLL(6), '2027-04', 5), ['manager'], { headers: key('zz-charge-key-1') }),
  create('charge-create-other-key-same-month', charge(ENROLL(6), '2027-03', 77), ['manager'], { headers: key('zz-charge-key-2') }),
  create('charge-create-blank-key-is-no-key', charge(ENROLL(6), '2027-05', 12), ['manager'], { headers: key('   ') }),
  create('charge-create-long-key-is-no-key', charge(ENROLL(6), '2027-06', 13), ['manager'], { headers: key('k'.repeat(129)) }),
  // Refusals.
  create('charge-create-empty-enrollment', charge(EMPTY, '2026-03', 10)),
  create('charge-create-bad-month', charge(ENROLL(6), '2026-13', 10)),
  create('charge-create-month-with-day', charge(ENROLL(6), '2026-03-01', 10)),
  create('charge-create-negative', charge(ENROLL(6), '2027-07', -1)),
  create('charge-create-too-big', charge(ENROLL(6), '2027-07', 10000000000)),
  create('charge-create-unknown-enrollment', charge(MISSING, '2027-07', 10)),
  create('charge-create-trashed-enrollment', charge(ENROLL(3), '2027-07', 10)),
  create('charge-create-ended-enrollment', charge(ENROLL(4), '2027-07', 10)),
  create('charge-create-not-started-enrollment', charge(ENROLL(5), '2026-03', 10)),
  // Who may create: scope and permissions.
  create('charge-create-scope', charge(ENROLL(6), '2027-08', 10), WRITERS),
  create('charge-create-other-circle', charge(ENROLL(2), '2027-08', 10), WRITERS),
  create('charge-create-other-circle-unknown', charge(MISSING, '2027-08', 10), ['scopedManager', 'scoped']),
  // Update: lower the fee, change the note, refuse to go below what was paid, equal to the paid amount.
  update('charge-update', CHARGE(1), { amountDue: 120.5, note: '  ZZ changed  ' }),
  update('charge-update-clear-note', CHARGE(1), { amountDue: 120.5, note: null }),
  update('charge-update-below-paid', CHARGE(2), { amountDue: 49.99, note: null }),
  update('charge-update-equal-to-paid', CHARGE(2), { amountDue: 50, note: 'ZZ' }),
  update('charge-update-negative', CHARGE(1), { amountDue: -5, note: null }),
  update('charge-update-too-big', CHARGE(1), { amountDue: 10000000000, note: null }),
  update('charge-update-unknown', MISSING, { amountDue: 10, note: null }),
  update('charge-update-void-charge', CHARGE(4), { amountDue: 10, note: null }),
  update('charge-update-scope', CHARGE(1), { amountDue: 130, note: null }, WRITERS),
  update('charge-update-other-circle', CHARGE(3), { amountDue: 90, note: null }, ['manager', 'scopedManager']),
  // Void: needs a reason, no live payments, once only.
  voidIt('charge-void-short-reason', CHARGE(5), { reason: 'ab' }),
  voidIt('charge-void-no-reason', CHARGE(5), {}),
  voidIt('charge-void-with-payments', CHARGE(2), { reason: 'ZZ has a payment' }),
  voidIt('charge-void-scope', CHARGE(5), { reason: '  ZZ void by scope check  ' }, WRITERS),
  voidIt('charge-void-again', CHARGE(5), { reason: 'ZZ void again' }),
  voidIt('charge-void-unknown', MISSING, { reason: 'ZZ unknown' }),
  voidIt('charge-void-other-circle', CHARGE(3), { reason: 'ZZ other circle' }, ['manager', 'scopedManager']),
  voidIt('charge-void-long-reason', CHARGE(1), { reason: 'r'.repeat(501) }),
];
