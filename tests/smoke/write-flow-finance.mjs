// The signed-in write flow of Wave 5 (money) with ZZ-TEST data, run after write-flow.mjs (it needs the circle that flow created):
// a fresh student and enrollment, a charge (with an Idempotency-Key, repeated, then a duplicate month), an edit, a payment, an
// overpayment, a void of the payment and of the charge, both kinds of expense and a saved collection report. Money rows are VOIDED,
// never deleted (expenses and the saved report have no void route and stay: the caller lists what stays).
// `call` and `step` are the runner's (`call` takes headers as its fifth argument).
const today = () => new Date().toISOString().slice(0, 10);

export async function runFinanceFlow({ call, step, tag, expectNew, circleId }) {
  const route = (r) => (expectNew ? r.route === 'new' : true);
  const month = today().slice(0, 7);
  const key = `zz-smoke-${Date.now().toString(36)}`;
  const student = await call('POST', '/api/students', { fullName: `${tag} money student`, ageYears: 11, joinedOn: today(), status: 'active', gender: 'male' });
  const enrolled = await call('POST', '/api/enrollments', { studentId: student.body?.id, circleId, startsOn: today(), agreedMonthlyFee: 80 });
  step(student.status === 201 && enrolled.status === 201, `${tag}: a fresh student and enrollment for the money flow`, `${student.status} ${enrolled.status}`);

  const charge = await call('POST', '/api/charges', { enrollmentId: enrolled.body?.id, billingMonth: month, amountDue: 80, note: 'ZZ-TEST' }, true, { 'Idempotency-Key': key });
  step(charge.status === 201 && route(charge) && Number(charge.body?.amountDue) === 80, 'POST charge 201', `${charge.status} ${charge.route}`);
  const replay = await call('POST', '/api/charges', { enrollmentId: enrolled.body?.id, billingMonth: month, amountDue: 80 }, true, { 'Idempotency-Key': key });
  step(replay.status === 200 && replay.body?.id === charge.body?.id, 'the same key again is 200 with the same charge');
  step((await call('POST', '/api/charges', { enrollmentId: enrolled.body?.id, billingMonth: month, amountDue: 80 })).status === 409, 'a second charge for the month is 409');
  const edited = await call('PUT', `/api/charges/${charge.body?.id}`, { amountDue: 90, note: 'ZZ-TEST edit' });
  step(edited.status === 200 && route(edited), 'PUT charge 200', `${edited.status} ${edited.route}`);

  const payment = await call('POST', '/api/payments', { monthlyChargeId: charge.body?.id, amount: 30, method: 'cash' });
  step(payment.status === 201 && route(payment) && Number(payment.body?.amount) === 30, 'POST payment 201', `${payment.status} ${payment.route}`);
  step((await call('POST', '/api/payments', { monthlyChargeId: charge.body?.id, amount: 61 })).status === 409, 'paying more than is left is 409');
  step((await call('POST', `/api/payments/${payment.body?.id}/void`, { reason: 'x' })).status === 400, 'a void reason under 3 characters is 400');
  const voidedPayment = await call('POST', `/api/payments/${payment.body?.id}/void`, { reason: 'ZZ-TEST smoke' });
  step(voidedPayment.status === 200 && route(voidedPayment), 'POST payment void 200', `${voidedPayment.status} ${voidedPayment.route}`);
  step((await call('POST', `/api/payments/${payment.body?.id}/void`, { reason: 'ZZ-TEST smoke' })).status === 409, 'voiding it again is 409');
  const voidedCharge = await call('POST', `/api/charges/${charge.body?.id}/void`, { reason: 'ZZ-TEST smoke' });
  step(voidedCharge.status === 200 && route(voidedCharge), 'POST charge void 200', `${voidedCharge.status} ${voidedCharge.route}`);

  const operating = await call('POST', '/api/operating-expenses', { expenseDate: today(), category: 'ZZ-TEST', description: `${tag} operating`, amount: 12.5, circleId });
  step(operating.status === 201 && route(operating), 'POST operating expense 201', `${operating.status} ${operating.route}`);
  const operatingEdit = await call('PUT', `/api/operating-expenses/${operating.body?.id}`, { expenseDate: today(), category: 'ZZ-TEST', description: `${tag} operating`, amount: 13, circleId });
  step(operatingEdit.status === 200 && route(operatingEdit), 'PUT operating expense 200', `${operatingEdit.status}`);
  const advertising = await call('POST', '/api/advertising-expenses', { circleId, platform: 'ZZ-TEST', startDate: today(), daysCount: 3, dailyCost: 5 });
  step(advertising.status === 201 && route(advertising), 'POST advertising expense 201', `${advertising.status} ${advertising.route}`);
  const listed = await call('GET', `/api/operating-expenses?month=${month}`);
  step(listed.status === 200 && route(listed) && JSON.stringify(listed.body).includes(operating.body?.id), 'the month list shows the new operating expense');

  const report = await call('POST', '/api/collection-reports', { billingMonth: month, title: `${tag} report` });
  step(report.status === 201 && route(report), 'POST collection report 201', `${report.status} ${report.route}`);
  return { chargeId: charge.body?.id, paymentId: payment.body?.id, operatingExpenseId: operating.body?.id, advertisingExpenseId: advertising.body?.id, collectionReportId: report.body?.id, studentId: student.body?.id, enrollmentId: enrolled.body?.id };
}
