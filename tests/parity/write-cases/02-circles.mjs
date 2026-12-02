// Wave 2 writes, circles: POST/PUT /api/circles and the with-schedule variants. Every case goes to the legacy host
// (database A) and to the new host (database B); answers and the rows left behind (circles, slots, audit_log) must match.
// Circle A / teacher T1 (slot Monday 10:00) and circle B / teacher T2 (slot Tuesday 11:00) are the ZZ fixture;
// the scoped accounts see circle A only. Runs after 01-schedule-slots.mjs: slot A then sits on Thursday 08:30 and
// circle B has a Thursday 09:00 slot, which the overlap cases below rely on.
const T1 = 'a0000000-0000-4000-8000-000000000001';
const T2 = 'a0000000-0000-4000-8000-000000000002';
const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
const CIRCLE_B = 'b0000000-0000-4000-8000-00000000000b';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const TABLES = ['circles', 'circle_schedule_slots'];
const WRITERS = ['manager', 'scopedManager', 'editor', 'academic', 'finance', 'anonymous'];

const circle = (overrides = {}) => ({ name: 'ZZ Parity Circle', teacherId: T2, monthlyFee: 150, isActive: true, startsOn: '2026-02-01', circleType: 'group', isChildren: false, ...overrides });
const slot = (dayOfWeek, startsAt, durationMinutes = 60) => ({ dayOfWeek, startsAt, durationMinutes });
const write = (id, method, path, body, roles = WRITERS) => ({ id, method, path, body, roles, writes: true, tables: TABLES });

export const cases = [
  write('circle-create', 'POST', '/api/circles', circle()),
  write('circle-create-no-fee', 'POST', '/api/circles', circle({ name: 'ZZ Parity No Fee', monthlyFee: null }), ['manager', 'editor']),
  write('circle-create-bad-name', 'POST', '/api/circles', circle({ name: '   ' }), ['manager', 'editor']),
  write('circle-create-bad-type', 'POST', '/api/circles', circle({ circleType: 'weekly' }), ['manager']),
  write('circle-create-negative-fee', 'POST', '/api/circles', circle({ monthlyFee: -5 }), ['manager']),
  write('circle-create-fee-precision', 'POST', '/api/circles', circle({ monthlyFee: 10.005 }), ['manager']),
  write('circle-create-missing-start', 'POST', '/api/circles', { name: 'ZZ Parity No Start', monthlyFee: 10, isActive: true }, ['manager']),
  write('circle-create-unknown-teacher', 'POST', '/api/circles', circle({ teacherId: MISSING }), ['manager']),
  write('circle-create-duplicate-code', 'POST', '/api/circles', circle({ circleCode: 'ZZ-PAR-CA' }), ['manager']),
  write('circle-create-without-teacher', 'POST', '/api/circles', circle({ name: 'ZZ Parity Orphan', teacherId: null }), ['manager', 'scopedManager']),
  write('circle-create-in-scope-teacher', 'POST', '/api/circles', circle({ name: 'ZZ Parity T1 Circle', teacherId: T1, monthlyFee: 90 }), ['scopedManager']),

  write('circle-update', 'PUT', `/api/circles/${CIRCLE_A}`, circle({ name: 'ZZ-TEST Circle A renamed', teacherId: T1, monthlyFee: 210, circleCode: 'ZZ-PAR-CA' }), WRITERS),
  write('circle-update-keep-fee', 'PUT', `/api/circles/${CIRCLE_A}`, circle({ name: 'ZZ-TEST Circle A again', teacherId: T1, monthlyFee: null }), ['manager', 'editor']),
  write('circle-update-editor-sends-fee', 'PUT', `/api/circles/${CIRCLE_A}`, circle({ teacherId: T1, monthlyFee: 5 }), ['editor']),
  write('circle-update-other-scope', 'PUT', `/api/circles/${CIRCLE_B}`, circle({ teacherId: T2 }), ['manager', 'scopedManager']),
  write('circle-update-missing', 'PUT', `/api/circles/${MISSING}`, circle(), ['manager', 'scopedManager']),
  write('circle-update-duplicate-code', 'PUT', `/api/circles/${CIRCLE_A}`, circle({ teacherId: T1, circleCode: 'ZZ-PAR-CB' }), ['manager']),
  write('circle-update-overlap-teacher', 'PUT', `/api/circles/${CIRCLE_B}`, circle({ name: 'ZZ-TEST Circle B moved', teacherId: T1 }), ['manager']),
  write('circle-update-deactivate', 'PUT', `/api/circles/${CIRCLE_B}`, circle({ name: 'ZZ-TEST Circle B', teacherId: T2, monthlyFee: 300, isActive: false }), ['manager']),

  write('circle-with-schedule-create', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Scheduled', teacherId: T2 }), slots: [slot(3, '09:00'), slot(5, '17:30', 45)] }, WRITERS),
  write('circle-with-schedule-no-slots', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Scheduled Empty' }), slots: [] }, ['manager', 'editor']),
  write('circle-with-schedule-overlap', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Overlap', teacherId: T1 }), slots: [slot(4, '09:00')] }, ['manager']),
  write('circle-with-schedule-duplicate-slots', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Dup' }), slots: [slot(2, '08:00'), slot(2, '08:00')] }, ['manager']),
  write('circle-with-schedule-bad-slot', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Bad Slot' }), slots: [slot(9, '08:00')] }, ['manager']),
  write('circle-with-schedule-bad-time', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Bad Time' }), slots: [slot(2, '8am')] }, ['manager']),
  write('circle-with-schedule-short', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Short' }), slots: [slot(2, '08:00', 10)] }, ['manager']),
  write('circle-with-schedule-no-teacher', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity No Teacher', teacherId: null }), slots: [slot(2, '08:00')] }, ['manager']),
  write('circle-with-schedule-inactive', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Inactive', isActive: false }), slots: [slot(2, '08:00')] }, ['manager']),
  write('circle-with-schedule-too-many', 'POST', '/api/circles/with-schedule', { ...circle({ name: 'ZZ Parity Many' }), slots: Array.from({ length: 21 }, (_, i) => slot(i % 7, `${String(6 + (i % 7)).padStart(2, '0')}:${i < 7 ? '00' : i < 14 ? '10' : '20'}`, 15)) }, ['manager']),
  write('circle-with-schedule-duplicate-code', 'POST', '/api/circles/with-schedule', { ...circle({ circleCode: 'ZZ-PAR-CB', teacherId: T2 }), slots: [slot(4, '08:00')] }, ['manager']),

  write('circle-with-schedule-update-overlap', 'PUT', `/api/circles/${CIRCLE_B}/with-schedule`, { ...circle({ teacherId: T1 }), slots: [slot(3, '09:30')] }, ['manager']),
  write('circle-with-schedule-update', 'PUT', `/api/circles/${CIRCLE_A}/with-schedule`, { ...circle({ name: 'ZZ-TEST Circle A replanned', teacherId: T1, monthlyFee: 200 }), slots: [slot(6, '11:00'), slot(0, '15:00')] }, WRITERS),
  write('circle-with-schedule-update-keep-slots', 'PUT', `/api/circles/${CIRCLE_A}/with-schedule`, { ...circle({ name: 'ZZ-TEST Circle A keeps', teacherId: T1, monthlyFee: 200 }), slots: [] }, ['manager']),
  write('circle-with-schedule-update-other-scope', 'PUT', `/api/circles/${CIRCLE_B}/with-schedule`, { ...circle({ teacherId: T2 }), slots: [slot(3, '12:00')] }, ['manager', 'scopedManager']),
  write('circle-with-schedule-update-missing', 'PUT', `/api/circles/${MISSING}/with-schedule`, { ...circle(), slots: [] }, ['manager', 'scopedManager']),
  write('circle-with-schedule-update-duplicate-code', 'PUT', `/api/circles/${CIRCLE_A}/with-schedule`, { ...circle({ teacherId: T1, circleCode: 'ZZ-PAR-CB' }), slots: [] }, ['manager'])
];
