// Fixture of the Wave 5 finance write cases: students, enrollments, charges and payments with FIXED ids, inserted by the first
// finance case on both disposable databases (idempotent), so the paths of the later cases match on both hosts.
// Circle A is the scoped accounts' circle, circle B and everything in it is outside their scope. Today is far past 2026, so the
// enrollment EF4 (ended in 2025) is over for the "payment void: enrollment period over" rule.
export const A = 'b0000000-0000-4000-8000-00000000000a';
export const B = 'b0000000-0000-4000-8000-00000000000b';
export const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
export const EMPTY = '00000000-0000-0000-0000-000000000000';
const id = (prefix, n) => `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const STUDENT = (n) => id('d5', n);
export const ENROLL = (n) => id('e5', n);
export const CHARGE = (n) => id('f5', n);
export const PAYMENT = (n) => id('95', n);

// EF1/EF2 circle A and B, live. EF3 trashed. EF4 ended in 2025. EF5 starts in 2027. EF6 circle A for the March/April creates.
const ENROLLMENTS = [
  [1, A, '2026-01-01', null, 'FALSE'], [2, B, '2026-01-01', null, 'FALSE'], [3, A, '2026-01-01', null, 'TRUE'],
  [4, A, '2025-06-01', '2025-07-31', 'FALSE'], [5, A, '2027-01-01', null, 'FALSE'], [6, A, '2026-01-01', null, 'FALSE'],
];
// Charges: [n, enrollment, month, amount, voided]. CH1 open, CH2 has a payment, CH3 circle B, CH4 void, CH5 open for payments,
// CH6 circle B for payments, CH7 payment target, CH8 ended enrollment (its payment cannot be voided).
const CHARGES = [
  [1, 1, '2026-04-01', '100.00', false], [2, 1, '2026-05-01', '100.00', false], [3, 2, '2026-04-01', '80.00', false],
  [4, 1, '2026-06-01', '100.00', true], [5, 1, '2026-08-01', '100.00', false], [6, 2, '2026-09-01', '100.00', false],
  [7, 1, '2026-10-01', '100.00', false], [8, 4, '2025-07-01', '100.00', false],
];
// Payments: [n, charge, amount, voided]. PAY1 on CH2, PAY2 on CH7 (live), PAY3 on CH7 (void), PAY4 on CH8, PAY5 on CH3 (circle B).
const PAYMENTS = [[1, 2, '50.00', false], [2, 7, '40.00', false], [3, 7, '10.00', true], [4, 8, '100.00', false], [5, 3, '30.00', false]];

const OWNER = "(SELECT id FROM app_users WHERE username='zz_parity_owner')";
const voidColumns = (voided) => (voided ? `now(),${OWNER},'ZZ fixture void'` : 'NULL,NULL,NULL');

export const FINANCE_SETUP = `
INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, joined_on, status, created_at, updated_at, age_years, is_trashed) VALUES
${ENROLLMENTS.map(([n]) => ` ('${STUDENT(n)}','ZZ-FIN-${n}','ZZ-TEST Finance ${n}','0100000006${n}','ZZ Guardian','0100000007${n}','2026-01-01','active',now(),now(),9,FALSE)`).join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, ends_on, agreed_monthly_fee, status, created_at, is_trashed) VALUES
${ENROLLMENTS.map(([n, circle, from, to, trashed]) => ` ('${ENROLL(n)}','${STUDENT(n)}','${circle}','${from}',${to ? `'${to}'` : 'NULL'},100.00,'active',now(),${trashed})`).join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due, note, created_at, is_trashed, voided_at, voided_by, void_reason) VALUES
${CHARGES.map(([n, e, month, amount, voided]) => ` ('${CHARGE(n)}','${ENROLL(e)}','${month}',${amount},'ZZ-FIN charge ${n}',now(),FALSE,${voidColumns(voided)})`).join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO payments (id, monthly_charge_id, amount, paid_at, method, reference, note, recorded_by, created_at, is_trashed, voided_at, voided_by, void_reason) VALUES
${PAYMENTS.map(([n, c, amount, voided]) => ` ('${PAYMENT(n)}','${CHARGE(c)}',${amount},'2026-01-15 09:00+02','cash','ZZ-FIN-P${n}','ZZ-FIN payment ${n}',${OWNER},now(),FALSE,${voidColumns(voided)})`).join(',\n')}
ON CONFLICT (id) DO NOTHING;`;

/** Tables the money cases compare (rows added or removed, and the audit rows). */
export const MONEY_TABLES = ['monthly_charges', 'payments'];
