// The signed-in write flow of Wave 4 with ZZ-TEST data, run after write-flow.mjs (it needs the circle that flow created):
// a slot for today's weekday, the roster, a student mark and its change, a teacher mark, a duration edit, and the payroll
// lock of a far past month (2000-01, which holds no attendance). The admin requests are exercised only when the caller names a
// pending ZZ request in `requestId` (SMOKE_REQUEST_ID): there is no admin route that creates one.
// `call` and `step` are the runner's; the caller cleans the rows it prints.
const today = () => new Date().toISOString().slice(0, 10);

export async function runAttendanceFlow({ call, step, tag, expectNew, circleId, requestId }) {
  const route = (r) => (expectNew ? r.route === 'new' : true);
  const date = today();
  const slot = await call('POST', '/api/schedule-slots', { circleId, dayOfWeek: new Date().getUTCDay(), startsAt: '06:00', durationMinutes: 45 });
  step(slot.status === 201, `${tag}: slot for today's weekday 201`, `${slot.status}`);
  const slotId = slot.body?.id;

  const roster = await call('GET', `/api/student-attendance/roster?scheduleSlotId=${slotId}&date=${date}`);
  const enrollmentId = roster.body?.[0]?.enrollmentId;
  step(roster.status === 200 && route(roster) && !!enrollmentId, 'GET roster 200 with a student', `${roster.status} ${roster.route}`);

  const mark = await call('POST', '/api/student-attendance', { scheduleSlotId: slotId, enrollmentId, sessionDate: date, status: 'present', note: 'ZZ' });
  step(mark.status === 200 && route(mark) && mark.body?.status === 'present', 'POST student-attendance 200 present', `${mark.status} ${mark.route}`);
  const again = await call('POST', '/api/student-attendance', { scheduleSlotId: slotId, enrollmentId, sessionDate: date, status: 'absent' });
  step(again.status === 200 && again.body?.id === mark.body?.id && again.body?.status === 'absent', 'the same student mark again changes the row, no second row');
  const listed = await call('GET', `/api/student-attendance?month=${date.slice(0, 7)}`);
  step(listed.status === 200 && route(listed) && (listed.body ?? []).filter((r) => r.id === mark.body?.id).length === 1, 'the month list shows the mark once');
  step((await call('POST', '/api/student-attendance', { scheduleSlotId: slotId, enrollmentId, sessionDate: date, status: 'late' })).status === 400, 'a bad student status is 400');

  const teacher = await call('POST', '/api/teacher-attendance', { scheduleSlotId: slotId, sessionDate: date, status: 'present', note: 'ZZ' });
  step(teacher.status === 200 && route(teacher) && teacher.body?.status === 'present', 'POST teacher-attendance 200 present', `${teacher.status} ${teacher.route}`);
  const duration = await call('PUT', `/api/teacher-attendance/${teacher.body?.id}/duration`, { durationMinutes: 30 });
  step(duration.status === 200 && route(duration) && duration.body?.durationMinutes === 30, 'PUT duration 200, 30 minutes', `${duration.status} ${duration.route}`);
  step((await call('PUT', `/api/teacher-attendance/${teacher.body?.id}/duration`, { durationMinutes: 5 })).status === 400, 'a duration under 15 minutes is 400');

  await payrollRound({ call, step, route });
  if (requestId) await requestRound({ call, step, route, requestId });
  return { slotId, studentAttendanceId: mark.body?.id, teacherAttendanceId: teacher.body?.id };
}

async function payrollRound({ call, step, route }) {
  const locked = await call('POST', '/api/admin/payroll/lock', { month: '2000-01', note: 'ZZ-TEST smoke' });
  step(locked.status === 200 && route(locked) && locked.body?.isLocked === true, 'POST payroll lock 200 locked', `${locked.status} ${locked.route}`);
  const read = await call('GET', '/api/admin/payroll/lock?month=2000-01');
  step(read.status === 200 && read.body?.isLocked === true, 'GET payroll lock shows it locked');
  const unlocked = await call('POST', '/api/admin/payroll/unlock', { month: '2000-01', note: 'ZZ-TEST smoke' });
  step(unlocked.status === 200 && route(unlocked) && unlocked.body?.isLocked === false, 'POST payroll unlock 200 open', `${unlocked.status} ${unlocked.route}`);
}

async function requestRound({ call, step, route, requestId }) {
  const listed = await call('GET', '/api/admin/requests?status=pending');
  step(listed.status === 200 && route(listed) && (listed.body?.requests ?? []).some((r) => r.id === requestId), 'the named ZZ request is in the pending list');
  const edited = await call('PUT', `/api/admin/requests/${requestId}`, { reason: 'ZZ-TEST smoke edit' });
  step(edited.status === 200 && edited.body?.status === 'pending', 'PUT request 200 pending', `${edited.status}`);
  const reviewed = await call('POST', `/api/admin/requests/${requestId}/review`, { approve: false, note: 'ZZ-TEST smoke' });
  step(reviewed.status === 200 && route(reviewed) && reviewed.body?.status === 'rejected', 'POST review reject 200 rejected', `${reviewed.status} ${reviewed.route}`);
  step((await call('POST', `/api/admin/requests/${requestId}/review`, { approve: true })).status === 409, 'reviewing it again is 409');
  step((await call('POST', `/api/admin/requests/${requestId}/reopen`, {})).status === 409, 'a rejected request cannot be reopened (409)');
  const deleted = await call('POST', `/api/admin/requests/${requestId}/delete`, {});
  step(deleted.status === 200 && deleted.body?.deleted === true, 'POST delete 200 (the rejected request goes to the trash)', `${deleted.status}`);
}
