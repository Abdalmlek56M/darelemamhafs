// Wave 4 writes, student attendance: POST /api/student-attendance (attendance.edit, scoped to the account's circles).
// Slot A (circle A, teacher T1, Monday) and slot B (circle B, Tuesday) are the ZZ fixture; enrollments E1/E2 are circle A,
// E3 is circle B. Extra fixture rows come from SETUP (same ids on both databases). Dates are fixed and in the past.
const SLOT_A = 'c0000000-0000-4000-8000-00000000000a';
const SLOT_B = 'c0000000-0000-4000-8000-00000000000b';
const A = 'b0000000-0000-4000-8000-00000000000a';
const E = (n) => `e0000000-0000-4000-8000-00000000000${n}`;
const X = (n) => `e4000000-0000-4000-8000-00000000000${n}`; // extra enrollments of this file
const S = (n) => `d4000000-0000-4000-8000-00000000000${n}`; // extra students of this file
const SLOT_GONE = 'c4000000-0000-4000-8000-0000000000dd';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const EMPTY = '00000000-0000-0000-0000-000000000000';
const TABLES = ['student_attendance'];
const WRITERS = ['manager', 'scopedManager', 'academic', 'attendance', 'finance', 'anonymous'];

const student = (n, status = 'active') =>
  ` ('${S(n)}','ZZ-ATT-${n}','ZZ-TEST Attendance ${n}','0100000006${n}','ZZ Guardian','0100000007${n}','2026-01-01','${status}',now(),now(),9,FALSE)`;
const enrollment = (n, studentNo, startsOn, endsOn, status) =>
  ` ('${X(n)}','${S(studentNo)}','${A}','${startsOn}',${endsOn ? `'${endsOn}'` : 'NULL'},100.00,'${status}',now(),FALSE)`;

const SETUP = `
INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, joined_on, status, created_at, updated_at, age_years, is_trashed) VALUES
${[student(1), student(2), student(3), student(4)].join(',\n')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, ends_on, agreed_monthly_fee, status, created_at, is_trashed) VALUES
${[
  enrollment(1, 1, '2026-01-19', null, 'active'),
  enrollment(2, 2, '2026-01-01', '2026-01-10', 'ended'),
  enrollment(3, 3, '2026-01-01', null, 'paused'),
  enrollment(4, 4, '2026-01-01', null, 'active')
].join(',\n')}
ON CONFLICT (id) DO NOTHING;
UPDATE circle_enrollments SET is_trashed=TRUE WHERE id='${X(4)}';
INSERT INTO circle_schedule_slots (id, circle_id, day_of_week, starts_at, duration_minutes, is_active, created_at, is_trashed) VALUES
 ('${SLOT_GONE}', '${A}', 3, '08:00', 60, TRUE, now(), TRUE)
ON CONFLICT (id) DO NOTHING;`;

const mark = (slot, enrollmentId, sessionDate, status, extra = {}) => ({ scheduleSlotId: slot, enrollmentId, sessionDate, status, ...extra });
const write = (id, body, roles = ['manager'], extra = {}) =>
  ({ id, method: 'POST', path: '/api/student-attendance', body, roles, writes: true, tables: TABLES, ...extra });

export const cases = [
  // A new mark, then the same student and lesson again: the mark changes, no second row appears.
  write('att-student-create', mark(SLOT_A, E(1), '2026-01-12', 'present', { note: '  ZZ first  ' }), ['manager'], { setupSql: SETUP }),
  write('att-student-update', mark(SLOT_A, E(1), '2026-01-12', 'absent', { note: null }), ['manager']),
  write('att-student-repeat-same', mark(SLOT_A, E(1), '2026-01-12', 'absent', { note: null }), ['manager']),
  write('att-student-excused-blank-note', mark(SLOT_A, E(2), '2026-01-12', 'excused', { note: '   ' }), ['manager']),
  write('att-student-existing-seed-row', mark(SLOT_A, E(1), '2026-01-05', 'absent', { note: 'ZZ changed seed row' }), ['manager']),
  write('att-student-other-weekday', mark(SLOT_A, E(2), '2026-01-13', 'present'), ['manager']),

  // Permissions and scope.
  write('att-student-no-permission', mark(SLOT_A, E(2), '2026-01-19', 'present'), ['academic', 'attendance', 'finance', 'anonymous']),
  write('att-student-scoped-own', mark(SLOT_A, E(2), '2026-01-19', 'present'), ['scopedManager']),
  write('att-student-scoped-other-circle', mark(SLOT_B, E(3), '2026-01-13', 'present'), ['scopedManager', 'manager']),
  write('att-student-scoped-missing-enrollment', mark(SLOT_A, MISSING, '2026-01-19', 'present'), ['scopedManager', 'manager']),
  write('att-student-scoped-empty-enrollment', mark(SLOT_A, EMPTY, '2026-01-19', 'present'), ['scopedManager', 'manager']),

  // Validation.
  write('att-student-empty-slot', mark(EMPTY, E(1), '2026-01-19', 'present')),
  write('att-student-no-date', { scheduleSlotId: SLOT_A, enrollmentId: E(1), status: 'present' }),
  write('att-student-future-date', mark(SLOT_A, E(1), '2099-01-05', 'present')),
  write('att-student-bad-status', mark(SLOT_A, E(1), '2026-01-19', 'late')),
  write('att-student-status-case', mark(SLOT_A, E(1), '2026-01-19', 'Present')),
  write('att-student-no-status', { scheduleSlotId: SLOT_A, enrollmentId: E(1), sessionDate: '2026-01-19' }),
  write('att-student-missing-slot', mark(MISSING, E(1), '2026-01-19', 'present')),
  write('att-student-trashed-slot', mark(SLOT_GONE, E(1), '2026-01-14', 'present')),
  write('att-student-slot-of-other-circle', mark(SLOT_B, E(1), '2026-01-13', 'present')),

  // Enrollment period and lifecycle on the date.
  write('att-student-before-circle-start', mark(SLOT_A, E(1), '2025-12-29', 'present')),
  write('att-student-before-enrollment-start', mark(SLOT_A, X(1), '2026-01-12', 'present')),
  write('att-student-historical-entry', mark(SLOT_A, X(1), '2026-01-12', 'present', { allowHistoricalEntry: true })),
  write('att-student-after-enrollment-end', mark(SLOT_A, X(2), '2026-01-12', 'present')),
  write('att-student-inside-ended-enrollment', mark(SLOT_A, X(2), '2026-01-05', 'present')),
  write('att-student-paused-enrollment', mark(SLOT_A, X(3), '2026-01-12', 'present')),
  write('att-student-trashed-enrollment', mark(SLOT_A, X(4), '2026-01-12', 'present')),
  write('att-student-missing-enrollment', mark(SLOT_A, MISSING, '2026-01-12', 'present')),
];
