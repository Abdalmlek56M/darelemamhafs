// Wave 4 writes, teacher attendance: POST /api/teacher-attendance (mark a teacher present, absent or cancelled for a slot and
// date, or a substitute) and PUT /api/teacher-attendance/{id}/duration. Slot A (circle A, teacher T1 at 50/h, Monday) and slot B
// (circle B, teacher T2 at 60/h, Tuesday) are the ZZ fixture; the rows of 5 and 12 Jan and the absence of 6 Jan are seeded.
// SETUP adds: teacher T3 (active, 70/h), T4 (inactive), T5 (rate 9,999,999,999.99), a 360-minute slot SL for the overflow check,
// a circle without a teacher (slot SN), a locked February 2026, and attendance rows to correct. Dates are fixed and in the past.
const A = 'b0000000-0000-4000-8000-00000000000a';
const SLOT_A = 'c0000000-0000-4000-8000-00000000000a';
const SLOT_B = 'c0000000-0000-4000-8000-00000000000b';
const T = (n) => `a0000000-0000-4000-8000-00000000000${n}`;
const SLOT_SL = 'c5000000-0000-4000-8000-0000000000a1';
const SLOT_SN = 'c5000000-0000-4000-8000-0000000000a2';
const SLOT_GONE = 'c4000000-0000-4000-8000-0000000000dd';
const CIRCLE_N = 'b5000000-0000-4000-8000-0000000000a2';
const ROW = (n) => `94000000-0000-4000-8000-00000000000${n}`;
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const EMPTY = '00000000-0000-0000-0000-000000000000';
const TABLES = ['teacher_attendance'];
const MARKERS = ['manager', 'scopedManager', 'attendanceEditor', 'academic', 'attendance', 'finance', 'anonymous'];

const teacher = (n, status, rate) =>
  ` ('${T(n)}','ZZ-ATT-T${n}','ZZ-TEST Teacher ${n}','010000001${n}','${status}',${rate},now(),now(),FALSE)`;
const row = (n, slot, circle, teacherNo, date, status, rate, minutes) =>
  ` ('${ROW(n)}','${slot}','${circle}','${T(teacherNo)}','${date}','10:00',${minutes},'${status}',${rate},${status === 'present' ? (rate * minutes / 60).toFixed(2) : '0.00'},'ZZ-ATT',NULL,now(),FALSE)`;

const SETUP = `
INSERT INTO teachers (id, teacher_code, full_name, phone, status, hourly_rate, created_at, updated_at, is_trashed) VALUES
${[teacher(3, 'active', '70.00'), teacher(4, 'inactive', '40.00'), teacher(5, 'active', '9999999999.99')].join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO circles (id, circle_code, name, teacher_id, monthly_fee, schedule_text, is_active, created_at, updated_at, is_trashed, starts_on) VALUES
 ('${CIRCLE_N}','ZZ-ATT-CN','ZZ-TEST Circle Without Teacher',NULL,100.00,'none',TRUE,now(),now(),FALSE,'2026-01-01')
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_schedule_slots (id, circle_id, day_of_week, starts_at, duration_minutes, is_active, created_at, is_trashed) VALUES
 ('${SLOT_SL}','${A}',3,'12:00',360,TRUE,now(),FALSE),
 ('${SLOT_SN}','${CIRCLE_N}',4,'09:00',60,TRUE,now(),FALSE),
 ('${SLOT_GONE}','${A}',3,'08:00',60,TRUE,now(),TRUE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO teacher_attendance (id, schedule_slot_id, circle_id, teacher_id, session_date, scheduled_start, duration_minutes, status, hourly_rate_snapshot, payable_amount, note, marked_by, marked_at, is_trashed) VALUES
${[
  row(4, SLOT_B, 'b0000000-0000-4000-8000-00000000000b', 2, '2026-01-20', 'present', '60.00', 60),
  row(5, SLOT_SL, A, 5, '2026-01-21', 'present', '9999999999.99', 60),
  row(6, SLOT_A, A, 1, '2026-02-02', 'present', '50.00', 60)
].join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO payroll_locks (billing_month, is_locked, note) VALUES ('2026-02-01', TRUE, 'ZZ-ATT locked February')
ON CONFLICT (billing_month) DO UPDATE SET is_locked=TRUE;`;

const body = (slot, sessionDate, status, extra = {}) => ({ scheduleSlotId: slot, sessionDate, status, ...extra });
const mark = (id, payload, roles = ['manager'], extra = {}) =>
  ({ id, method: 'POST', path: '/api/teacher-attendance', body: payload, roles, writes: true, tables: TABLES, ...extra });
const duration = (id, rowId, minutes, roles = ['manager'], pathId = null) =>
  ({ id, method: 'PUT', path: `/api/teacher-attendance/${pathId ?? rowId}/duration`, body: { durationMinutes: minutes }, roles, writes: true, tables: TABLES });

export const cases = [
  // Marking: new row, the same again, a change of status, an existing seeded row.
  mark('att-teacher-present', body(SLOT_A, '2026-01-19', 'present', { note: '  ZZ note  ' }), ['manager'], { setupSql: SETUP }),
  mark('att-teacher-present-again', body(SLOT_A, '2026-01-19', 'present', { note: '  ZZ note  ' })),
  mark('att-teacher-absent-after-present', body(SLOT_A, '2026-01-19', 'absent', { note: null })),
  mark('att-teacher-cancelled', body(SLOT_B, '2026-01-13', 'cancelled')),
  mark('att-teacher-seed-row', body(SLOT_A, '2026-01-12', 'present')),
  mark('att-teacher-own-id-explicit', body(SLOT_A, '2026-01-26', 'present', { teacherId: T(1) })),
  mark('att-teacher-visible-rates', body(SLOT_B, '2026-01-27', 'present'), ['attendanceEditor', 'owner']),

  // Substitutes.
  mark('att-teacher-substitute', body(SLOT_A, '2026-02-09', 'present', { teacherId: T(2), note: 'ZZ sub' })),
  mark('att-teacher-substitute-replaces', body(SLOT_A, '2026-01-19', 'present', { teacherId: T(3) })),
  mark('att-teacher-substitute-blank-note', body(SLOT_B, '2026-01-06', 'present', { teacherId: T(3), note: '   ' })),
  mark('att-teacher-inactive-teacher', body(SLOT_A, '2026-02-16', 'present', { teacherId: T(4) })),
  mark('att-teacher-unknown-teacher', body(SLOT_A, '2026-02-16', 'present', { teacherId: MISSING })),
  mark('att-teacher-empty-teacher', body(SLOT_A, '2026-02-16', 'present', { teacherId: EMPTY })),
  mark('att-teacher-circle-without-teacher', body(SLOT_SN, '2026-01-15', 'present')),
  mark('att-teacher-circle-without-teacher-named', body(SLOT_SN, '2026-01-15', 'present', { teacherId: T(3) })),

  // The slot, the date and the payroll month.
  mark('att-teacher-wrong-weekday', body(SLOT_A, '2026-01-13', 'present')),
  mark('att-teacher-future-date', body(SLOT_A, '2099-01-05', 'present')),
  mark('att-teacher-locked-month', body(SLOT_A, '2026-02-23', 'present')),
  mark('att-teacher-missing-slot', body(MISSING, '2026-01-19', 'present'), ['manager', 'scopedManager']),
  mark('att-teacher-trashed-slot', body(SLOT_GONE, '2026-01-14', 'present')),
  mark('att-teacher-empty-slot', body(EMPTY, '2026-01-19', 'present')),
  mark('att-teacher-no-date', { scheduleSlotId: SLOT_A, status: 'present' }),
  mark('att-teacher-bad-status', body(SLOT_A, '2026-01-19', 'excused')),
  mark('att-teacher-pay-over-limit', body(SLOT_SL, '2026-01-28', 'present', { teacherId: T(5) })),
  mark('att-teacher-absent-no-pay-check', body(SLOT_SL, '2026-01-28', 'absent', { teacherId: T(5) })),

  // Permissions and scope: circle A is the scoped account's own; circle B and teacher T2 are outside it.
  mark('att-teacher-no-permission', body(SLOT_A, '2026-02-09', 'present'), ['academic', 'attendance', 'finance', 'anonymous']),
  mark('att-teacher-scoped-own', body(SLOT_A, '2026-02-23', 'absent'), ['scopedManager']),
  mark('att-teacher-scoped-other-circle', body(SLOT_B, '2026-01-27', 'present'), ['scopedManager']),
  mark('att-teacher-scoped-other-teacher', body(SLOT_A, '2026-01-26', 'present', { teacherId: T(2) }), ['scopedManager']),

  // Duration: row 1 (present, circle A), row 3 (absent), row 4 (present, circle B), row 5 (huge rate), row 6 (locked February).
  duration('att-duration', ROW(1), 90),
  duration('att-duration-again', ROW(1), 90),
  duration('att-duration-min', ROW(1), 15),
  duration('att-duration-max', ROW(1), 360),
  duration('att-duration-too-short', ROW(1), 14),
  duration('att-duration-too-long', ROW(1), 361),
  duration('att-duration-zero', ROW(1), 0),
  duration('att-duration-absent-row', ROW(3), 60),
  duration('att-duration-missing-row', MISSING, 60, ['manager', 'scopedManager']),
  duration('att-duration-locked-month', ROW(6), 45),
  duration('att-duration-pay-over-limit', ROW(5), 360),
  duration('att-duration-visible-rates', ROW(2), 50, ['attendanceEditor', 'owner']),
  duration('att-duration-scoped-own', ROW(2), 40, ['scopedManager']),
  duration('att-duration-scoped-other-circle', ROW(4), 40, ['scopedManager']),
  duration('att-duration-no-permission', ROW(2), 40, ['academic', 'attendance', 'finance', 'anonymous']),
];
