// Rules every snapshot must satisfy by itself: the per-student and per-month sums add up to the totals and the database holds no
// anomaly (an overpaid charge, a live payment on a void charge, a duplicate open charge, a repeated idempotency key, a negative amount).
import { sumCents, toCents } from './cents.mjs';

const values = (object) => Object.values(object ?? {});
const cents = (text) => toCents(text ?? '0');

/** The broken rules of one snapshot, as text; an empty list means the money adds up. */
export function invariantViolations(snapshot) {
  const out = [];
  const { totals, perStudent, perMonth, anomalies } = snapshot;
  for (const [name, count] of Object.entries(anomalies ?? {})) if (Number(count) !== 0) out.push(`anomaly ${name}: ${count}`);
  const check = (label, left, right) => { if (left !== right) out.push(`${label}: ${left} cents against ${right} cents`); };
  check('charges per student against live charges', sumCents(values(perStudent).map((s) => s.due)), cents(totals.chargesLive.sum));
  check('charges per month against live charges', sumCents(values(perMonth).map((m) => m.due)), cents(totals.chargesLive.sum));
  check('payments per student against live payments', sumCents(values(perStudent).map((s) => s.paid)), cents(totals.paymentsLive.sum));
  check('payments per month against live payments', sumCents(values(perMonth).map((m) => m.paid)), cents(totals.paymentsLive.sum));
  for (const [code, student] of Object.entries(perStudent ?? {})) {
    check(`balance of ${code}`, cents(student.balance), cents(student.due) - cents(student.paid));
  }
  const teacherByTeacher = sumCents(values(snapshot.perTeacher).flatMap(values));
  check('teacher pay per teacher against per month', teacherByTeacher, sumCents(values(perMonth).map((m) => m.teacher)));
  check('teacher pay per teacher against the total', teacherByTeacher, cents(totals.teacherPayable.sum));
  return out;
}
