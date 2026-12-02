// Wave 2 writes, weekly slots: POST /api/schedule-slots and PUT /api/schedule-slots/{id}.
// Slot A (circle A, teacher T1, Monday 10:00-11:00) and slot B (circle B, teacher T2, Tuesday 11:00) are the ZZ fixture.
const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
const CIRCLE_B = 'b0000000-0000-4000-8000-00000000000b';
const SLOT_A = 'c0000000-0000-4000-8000-00000000000a';
const SLOT_B = 'c0000000-0000-4000-8000-00000000000b';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const TABLES = ['circle_schedule_slots', 'circles'];
const WRITERS = ['manager', 'scopedManager', 'editor', 'academic', 'finance', 'anonymous'];

const create = (circleId, dayOfWeek, startsAt, durationMinutes = 60) => ({ circleId, dayOfWeek, startsAt, durationMinutes });
const update = (dayOfWeek, startsAt, durationMinutes = 60, isActive = undefined) => ({ dayOfWeek, startsAt, durationMinutes, ...(isActive === undefined ? {} : { isActive }) });
const write = (id, method, path, body, roles = WRITERS, extra = {}) => ({ id, method, path, body, roles, writes: true, tables: TABLES, ...extra });
const STOP_B = { setupSql: `UPDATE circles SET is_active=FALSE WHERE id='${CIRCLE_B}';` };
const START_B = { setupSql: `UPDATE circles SET is_active=TRUE WHERE id='${CIRCLE_B}';` };

export const cases = [
  write('slot-create', 'POST', '/api/schedule-slots', create(CIRCLE_A, 3, '09:00')),
  write('slot-create-editor', 'POST', '/api/schedule-slots', create(CIRCLE_A, 5, '14:00'), ['editor']),
  write('slot-create-scoped', 'POST', '/api/schedule-slots', create(CIRCLE_A, 5, '16:00'), ['scopedManager']),
  write('slot-create-overlap', 'POST', '/api/schedule-slots', create(CIRCLE_A, 1, '10:30'), ['manager']),
  write('slot-create-consecutive', 'POST', '/api/schedule-slots', create(CIRCLE_A, 1, '11:00'), ['manager']),
  write('slot-create-duplicate', 'POST', '/api/schedule-slots', create(CIRCLE_A, 3, '09:00'), ['manager']),
  write('slot-create-other-scope', 'POST', '/api/schedule-slots', create(CIRCLE_B, 4, '09:00'), ['manager', 'scopedManager']),
  write('slot-create-missing-circle', 'POST', '/api/schedule-slots', create(MISSING, 4, '09:00'), ['manager', 'scopedManager']),
  write('slot-create-no-circle', 'POST', '/api/schedule-slots', create('00000000-0000-0000-0000-000000000000', 4, '09:00'), ['manager', 'scopedManager']),
  write('slot-create-bad-day', 'POST', '/api/schedule-slots', create(CIRCLE_A, 7, '09:00'), ['manager']),
  write('slot-create-bad-duration', 'POST', '/api/schedule-slots', create(CIRCLE_A, 4, '09:00', 400), ['manager']),
  write('slot-create-short-duration', 'POST', '/api/schedule-slots', create(CIRCLE_A, 4, '09:00', 14), ['manager']),
  write('slot-create-bad-time', 'POST', '/api/schedule-slots', create(CIRCLE_A, 4, '9:00'), ['manager']),
  write('slot-create-time-with-space', 'POST', '/api/schedule-slots', create(CIRCLE_A, 4, ' 09:00'), ['manager']),
  write('slot-create-no-body-time', 'POST', '/api/schedule-slots', { circleId: CIRCLE_A, dayOfWeek: 4, durationMinutes: 60 }, ['manager']),
  write('slot-create-stopped-circle', 'POST', '/api/schedule-slots', create(CIRCLE_B, 5, '09:00'), ['manager'], STOP_B),

  write('slot-update', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(4, '08:00')),
  write('slot-update-time-with-space', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(4, ' 08:30 '), ['manager']),
  write('slot-update-deactivate', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(4, '08:30', 60, false), ['manager']),
  write('slot-update-activate', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(4, '08:30', 60, true), ['manager']),
  write('slot-update-other-scope', 'PUT', `/api/schedule-slots/${SLOT_B}`, update(2, '11:00'), ['manager', 'scopedManager']),
  write('slot-update-missing', 'PUT', `/api/schedule-slots/${MISSING}`, update(2, '11:00'), ['manager', 'scopedManager']),
  write('slot-update-bad-day', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(-1, '11:00'), ['manager']),
  write('slot-update-bad-time', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(2, '25:00'), ['manager']),
  write('slot-update-duplicate', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(3, '09:00'), ['manager']),
  write('slot-update-overlap', 'PUT', `/api/schedule-slots/${SLOT_A}`, update(3, '09:30'), ['manager']),
  write('slot-update-activate-stopped-circle', 'PUT', `/api/schedule-slots/${SLOT_B}`, update(2, '11:00', 60, true), ['manager']),
  write('slot-create-after-reactivation', 'POST', '/api/schedule-slots', create(CIRCLE_B, 5, '09:00'), ['manager'], START_B)
];
