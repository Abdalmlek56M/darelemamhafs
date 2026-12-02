// The signed-in write flow of Waves 2 and 3 with ZZ-TEST data: student, teacher, circle, slot, enrollment (create, pause,
// resume, end, bulk). Used on staging; it creates rows (the caller cleans them), so production runs it only on request.
// `call(method, path, body)` answers { status, route, body } as the runner defines it; `step(ok, name, detail)` records.
const today = () => new Date().toISOString().slice(0, 10);

export async function runWriteFlow({ call, step, tag, expectNew }) {
  const route = (r) => (expectNew ? r.route === 'new' : true);
  const student = await call('POST', '/api/students', { fullName: `${tag} student`, ageYears: 10, joinedOn: today(), status: 'active', gender: 'male' });
  step(student.status === 201 && route(student), 'POST /api/students 201', `${student.status} ${student.route}`);
  const teacher = await call('POST', '/api/teachers', { fullName: `${tag} teacher`, hourlyRate: 50, status: 'active', gender: 'female' });
  step(teacher.status === 201 && route(teacher), 'POST /api/teachers 201', `${teacher.status} ${teacher.route}`);
  const circle = await call('POST', '/api/circles', { name: `${tag} circle`, teacherId: teacher.body?.id, monthlyFee: 100, isActive: true, startsOn: today(), circleType: 'group' });
  step(circle.status === 201 && route(circle), 'POST /api/circles 201', `${circle.status} ${circle.route}`);
  const slot = await call('POST', '/api/schedule-slots', { circleId: circle.body?.id, dayOfWeek: 3, startsAt: '09:00', durationMinutes: 45 });
  step(slot.status === 201 && route(slot), 'POST /api/schedule-slots 201', `${slot.status} ${slot.route}`);

  const enrolled = await call('POST', '/api/enrollments', { studentId: student.body?.id, circleId: circle.body?.id, startsOn: today(), agreedMonthlyFee: 90 });
  step(enrolled.status === 201 && route(enrolled) && enrolled.body?.status === 'active', 'POST /api/enrollments 201 active', `${enrolled.status} ${enrolled.route}`);
  const id = enrolled.body?.id;
  step((await call('POST', '/api/enrollments', { studentId: student.body?.id, circleId: circle.body?.id, startsOn: today(), agreedMonthlyFee: 90 })).status === 409, 'the same enrollment again is 409');
  const paused = await call('PATCH', `/api/enrollments/${id}/pause`, { reason: 'ZZ' });
  step(paused.status === 200 && route(paused) && paused.body?.status === 'paused', 'PATCH pause 200 paused', `${paused.status} ${paused.route}`);
  step((await call('PATCH', `/api/enrollments/${id}/pause`, {})).status === 409, 'pausing twice is 409');
  const resumed = await call('PATCH', `/api/enrollments/${id}/resume`, {});
  step(resumed.status === 200 && route(resumed) && resumed.body?.status === 'active', 'PATCH resume 200 active', `${resumed.status} ${resumed.route}`);
  const ended = await call('PATCH', `/api/enrollments/${id}/end`, {});
  step(ended.status === 200 && route(ended) && ended.body?.status === 'ended', 'PATCH end 200 ended', `${ended.status} ${ended.route}`);
  step((await call('PATCH', `/api/enrollments/${id}/end`, {})).status === 409, 'ending twice is 409');

  const second = await call('POST', '/api/students', { fullName: `${tag} second`, joinedOn: today(), status: 'active' });
  const bulk = await call('POST', '/api/circle-enrollments/bulk', { circleId: circle.body?.id, startsOn: today(), studentIds: [second.body?.id, student.body?.id] });
  step(bulk.status === 200 && route(bulk) && bulk.body?.added === 2, 'POST bulk 200, two added', `${bulk.status} ${JSON.stringify(bulk.body)}`);
  const history = await call('GET', `/api/students/${student.body?.id}/history`);
  step(history.status === 200 && JSON.stringify(history.body).includes('enrollment'), 'the student history lists the enrollment');
  return { studentIds: [student.body?.id, second.body?.id], teacherId: teacher.body?.id, circleId: circle.body?.id, slotId: slot.body?.id };
}
