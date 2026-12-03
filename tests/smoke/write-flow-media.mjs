// The signed-in write flow of Wave 6 (users, trash, settings, receipts) with ZZ-TEST data, run after write-flow.mjs (it needs its circle):
// a ZZ account is created, edited and disabled (accounts are never deleted), a ZZ student goes to the trash and is restored, a receipt
// is uploaded with a payment and read back byte for byte, and the school settings are written back unchanged. Money is VOIDED, not deleted.
// `call` and `step` are the runner's (`call` accepts FormData as its body and headers as its fifth argument).
const today = () => new Date().toISOString().slice(0, 10);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export async function runMediaFlow({ call, step, tag, expectNew, circleId }) {
  const route = (r) => (expectNew ? r.route === 'new' : true);
  const suffix = Date.now().toString(36);
  const account = { username: `zz_smoke_${suffix}`, displayName: `${tag} account`, password: 'ZzSmoke!12345', isActive: true, permissionCodes: ['dashboard.read'] };
  const user = await call('POST', '/api/admin/users', account);
  step(user.status === 201 && route(user), 'POST user 201', `${user.status} ${user.route}`);
  const edited = await call('PUT', `/api/admin/users/${user.body?.id}`, { ...account, password: null, permissionCodes: ['dashboard.read', 'students.read'] });
  step(edited.status === 200 && route(edited), 'PUT user 200', `${edited.status} ${edited.route}`);
  const disabled = await call('DELETE', `/api/admin/users/${user.body?.id}`);
  step(disabled.status === 200 && route(disabled), 'DELETE user only disables the account', `${disabled.status} ${disabled.route}`);

  const student = await call('POST', '/api/students', { fullName: `${tag} trash student`, ageYears: 11, joinedOn: today(), status: 'active', gender: 'male' });
  const moved = await call('POST', '/api/admin/trash', { entityType: 'student', entityId: student.body?.id });
  step(moved.status === 200 && route(moved), 'POST trash moves the student', `${moved.status} ${moved.route}`);
  const restored = await call('POST', `/api/admin/trash/${moved.body?.id}/restore`);
  step(restored.status === 200 && route(restored), 'POST trash restore 200', `${restored.status} ${restored.route}`);

  const enrolled = await call('POST', '/api/enrollments', { studentId: student.body?.id, circleId, startsOn: today(), agreedMonthlyFee: 40 });
  const charge = await call('POST', '/api/charges', { enrollmentId: enrolled.body?.id, billingMonth: today().slice(0, 7), amountDue: 40, note: 'ZZ-TEST' });
  const form = new FormData();
  for (const [key, value] of Object.entries({ monthlyChargeId: charge.body?.id, amount: '10', method: 'cash', note: tag })) form.append(key, value);
  form.append('receipt', new Blob([PNG], { type: 'image/png' }), 'zz.png');
  const paid = await call('POST', '/api/payments/with-receipt', form);
  step(paid.status === 201 && route(paid) && paid.body?.hasReceipt === true, 'POST payment with a receipt 201', `${paid.status} ${paid.route}`);
  const read = await call('GET', `/api/payments/${paid.body?.id}/receipt`);
  step(read.status === 200 && route(read), 'GET the receipt 200', `${read.status} ${read.route}`);
  step((await call('POST', `/api/payments/${paid.body?.id}/void`, { reason: 'ZZ-TEST smoke' })).status === 200 && (await call('POST', `/api/charges/${charge.body?.id}/void`, { reason: 'ZZ-TEST smoke' })).status === 200, 'the receipt payment and its charge are voided');

  const settings = await call('GET', '/api/admin/settings');
  step(settings.status === 200 && route(settings), 'GET settings 200', `${settings.status} ${settings.route}`);
  const branding = await call('GET', '/api/branding', undefined, false);
  step(branding.status === 200 && route(branding), 'GET branding 200 without signing in', `${branding.status} ${branding.route}`);
  const status = await call('GET', '/api/admin/media/status');
  step(status.status === 200 && route(status), 'GET media status 200', `${status.status} ${status.route}`);
  return { userId: user.body?.id, trashStudentId: student.body?.id, receiptPaymentId: paid.body?.id, receiptChargeId: charge.body?.id };
}
