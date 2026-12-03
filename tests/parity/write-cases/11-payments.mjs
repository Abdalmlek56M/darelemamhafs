// Wave 5 writes, payments: POST /api/payments and POST /api/payments/{id}/void (the receipt upload stays on the legacy host).
// Fixture: fixtures/finance-write-setup.mjs (inserted by the first charge case, which runs before this file). CH5 (100, circle A) takes
// the new payments; CH6 is in circle B (outside the scoped accounts); CH4 is void; PAY2 is live, PAY3 void, PAY4 belongs to an enrollment
// that ended in 2025 (its void is refused), PAY5 is in circle B.
import { CHARGE, EMPTY, MISSING, MONEY_TABLES, PAYMENT } from '../fixtures/finance-write-setup.mjs';

const WRITERS = ['manager', 'scopedManager', 'finance', 'scoped', 'editor', 'anonymous'];
const pay = (id, body, roles = ['manager'], extra = {}) =>
  ({ id, method: 'POST', path: '/api/payments', body, roles, writes: true, tables: MONEY_TABLES, ...extra });
const voidIt = (id, paymentId, body, roles = ['manager']) =>
  ({ id, method: 'POST', path: `/api/payments/${paymentId}/void`, body, roles, writes: true, tables: MONEY_TABLES });
const payment = (charge, amount, extra = {}) => ({ monthlyChargeId: charge, amount, method: 'cash', reference: 'ZZ-REF', note: 'ZZ', ...extra });
const key = (value) => ({ 'Idempotency-Key': value });

export const cases = [
  // Recording: part of the balance, the exact rest, one cent too much, rounding, text trimmed, the browser's date ignored.
  pay('payment-create-partial', payment(CHARGE(5), 30)),
  pay('payment-create-rounds-three-decimals', payment(CHARGE(5), 10.005)),
  pay('payment-create-client-date-ignored', payment(CHARGE(5), 9.99, { paidAt: '2020-01-01T00:00:00Z', method: '  bank  ', note: null })),
  pay('payment-create-one-cent-too-much', payment(CHARGE(5), 50)),
  pay('payment-create-exact-rest', payment(CHARGE(5), 49.99)),
  pay('payment-create-after-full', payment(CHARGE(5), 0.01)),
  // Idempotency: the same key answers the first payment again, also with another body; a new key records a new payment.
  pay('payment-create-keyed', payment(CHARGE(7), 10, { reference: 'ZZ-K1' }), ['manager'], { headers: key('zz-pay-key-1') }),
  pay('payment-create-keyed-replay', payment(CHARGE(7), 10, { reference: 'ZZ-K1' }), ['manager'], { headers: key('zz-pay-key-1') }),
  pay('payment-create-keyed-replay-other-amount', payment(CHARGE(7), 25), ['manager'], { headers: key('zz-pay-key-1') }),
  pay('payment-create-other-key', payment(CHARGE(7), 10, { reference: 'ZZ-K2' }), ['manager'], { headers: key('zz-pay-key-2') }),
  pay('payment-create-key-on-exhausted-charge', payment(CHARGE(7), 50), ['manager'], { headers: key('zz-pay-key-3') }),
  // Refusals.
  pay('payment-create-zero', payment(CHARGE(7), 0)),
  pay('payment-create-negative', payment(CHARGE(7), -5)),
  pay('payment-create-sub-cent', payment(CHARGE(7), 0.004)),
  pay('payment-create-too-big', payment(CHARGE(7), 10000000000)),
  pay('payment-create-empty-charge', payment(EMPTY, 5)),
  pay('payment-create-unknown-charge', payment(MISSING, 5)),
  pay('payment-create-void-charge', payment(CHARGE(4), 5)),
  // Who may record: scope and permissions (CH6 is in circle B).
  pay('payment-create-scope', payment(CHARGE(6), 5), WRITERS),
  pay('payment-create-other-circle', payment(CHARGE(1), 5), WRITERS),
  // Void: the row stays and is marked void; once only; needs a reason; the enrollment period must still be open.
  voidIt('payment-void-short-reason', PAYMENT(2), { reason: 'x' }),
  voidIt('payment-void-no-body-reason', PAYMENT(2), {}),
  voidIt('payment-void', PAYMENT(2), { reason: '  ZZ wrong amount  ' }),
  voidIt('payment-void-again', PAYMENT(2), { reason: 'ZZ again' }),
  voidIt('payment-void-already-void-fixture', PAYMENT(3), { reason: 'ZZ again' }),
  voidIt('payment-void-unknown', MISSING, { reason: 'ZZ unknown' }),
  voidIt('payment-void-enrollment-over', PAYMENT(4), { reason: 'ZZ period over' }),
  voidIt('payment-void-long-reason', PAYMENT(1), { reason: 'r'.repeat(501) }),
  voidIt('payment-void-scope', PAYMENT(1), { reason: 'ZZ scope check' }, WRITERS),
  voidIt('payment-void-other-circle', PAYMENT(5), { reason: 'ZZ other circle' }, ['manager', 'scopedManager']),
  // After a void the charge has room again: a new payment fits, and the charge can be voided once its payments are void.
  pay('payment-create-after-void', payment(CHARGE(7), 40)),
];
