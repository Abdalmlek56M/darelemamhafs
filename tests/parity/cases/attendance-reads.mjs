// Wave 4 reads: payroll lock state, student attendance (list, roster, session summary), teacher attendance and the
// admin requests list. The ZZ seed has January 2026 teacher and student attendance in circle A (slot A, Monday 10:00)
// and circle B (slot B, Tuesday 11:00); the scoped accounts see circle A only.
const READERS = ['manager', 'scopedManager', 'academic', 'attendance', 'finance', 'anonymous'];
const SLOT_A = 'c0000000-0000-4000-8000-00000000000a';
const SLOT_B = 'c0000000-0000-4000-8000-00000000000b';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const VIEWERS = ['manager', 'scopedManager'];

export const cases = [
  // Payroll lock state (finance.read). No month has been locked in the seed, so every month answers isLocked false.
  { id: 'payroll-lock-month', method: 'GET', path: '/api/admin/payroll/lock?month=2026-01', roles: ['owner', 'manager', 'scopedManager', 'finance', 'academic', 'anonymous'] },
  { id: 'payroll-lock-month-spaces', method: 'GET', path: '/api/admin/payroll/lock?month=%202026-01%20', roles: ['manager'] },
  { id: 'payroll-lock-no-month', method: 'GET', path: '/api/admin/payroll/lock', roles: ['manager'] },
  { id: 'payroll-lock-bad-month', method: 'GET', path: '/api/admin/payroll/lock?month=2026-13', roles: ['manager'] },
  { id: 'payroll-lock-long-month', method: 'GET', path: '/api/admin/payroll/lock?month=2026-01-15', roles: ['manager'] },

  // Student attendance of a month (attendance.access): saved marks, scoped to the account's circles.
  { id: 'student-attendance-month', method: 'GET', path: '/api/student-attendance?month=2026-01', roles: READERS },
  { id: 'student-attendance-empty-month', method: 'GET', path: '/api/student-attendance?month=2030-01', roles: ['manager'] },
  { id: 'student-attendance-paged', method: 'GET', path: '/api/student-attendance?month=2026-01&page=1&pageSize=1', roles: VIEWERS },
  { id: 'student-attendance-page-past-end', method: 'GET', path: '/api/student-attendance?month=2026-01&page=9&pageSize=1', roles: ['manager'] },
  { id: 'student-attendance-no-month', method: 'GET', path: '/api/student-attendance', roles: ['manager'] },
  { id: 'student-attendance-bad-month', method: 'GET', path: '/api/student-attendance?month=2026-13', roles: ['manager'] },

  // Roster of a slot on a date: the slot of another circle is refused for the scoped account; an unknown slot is refused too.
  { id: 'student-roster', method: 'GET', path: `/api/student-attendance/roster?scheduleSlotId=${SLOT_A}&date=2026-01-05`, roles: READERS },
  { id: 'student-roster-slot-b', method: 'GET', path: `/api/student-attendance/roster?scheduleSlotId=${SLOT_B}&date=2026-01-06`, roles: VIEWERS },
  { id: 'student-roster-paged', method: 'GET', path: `/api/student-attendance/roster?scheduleSlotId=${SLOT_A}&date=2026-01-05&page=2&pageSize=1`, roles: ['manager'] },
  { id: 'student-roster-before-enrollment', method: 'GET', path: `/api/student-attendance/roster?scheduleSlotId=${SLOT_A}&date=2025-12-29`, roles: ['manager'] },
  { id: 'student-roster-missing-slot', method: 'GET', path: `/api/student-attendance/roster?scheduleSlotId=${MISSING}&date=2026-01-05`, roles: VIEWERS },
  { id: 'student-roster-no-date', method: 'GET', path: `/api/student-attendance/roster?scheduleSlotId=${SLOT_A}`, roles: ['manager'] },
  { id: 'student-roster-bad-slot', method: 'GET', path: '/api/student-attendance/roster?scheduleSlotId=nope&date=2026-01-05', roles: ['manager'] },

  // Session summary of a month: students counted and present per session.
  { id: 'student-session-summary', method: 'GET', path: '/api/student-attendance/session-summary?month=2026-01', roles: READERS },
  { id: 'student-session-summary-paged', method: 'GET', path: '/api/student-attendance/session-summary?month=2026-01&page=2&pageSize=2', roles: VIEWERS },
  { id: 'student-session-summary-page-past-end', method: 'GET', path: '/api/student-attendance/session-summary?month=2026-01&page=40&pageSize=5', roles: ['manager'] },
  { id: 'student-session-summary-no-month', method: 'GET', path: '/api/student-attendance/session-summary', roles: ['manager'] },

  // Teacher attendance of a month: the rate and the pay appear only for accounts with finance.read (manager yes, academic and attendance no).
  { id: 'teacher-attendance-month', method: 'GET', path: '/api/teacher-attendance?month=2026-01', roles: [...READERS, 'attendanceEditor'] },
  { id: 'teacher-attendance-empty-month', method: 'GET', path: '/api/teacher-attendance?month=2030-01', roles: ['manager'] },
  { id: 'teacher-attendance-paged', method: 'GET', path: '/api/teacher-attendance?month=2026-01&page=2&pageSize=1', roles: VIEWERS },
  { id: 'teacher-attendance-page-past-end', method: 'GET', path: '/api/teacher-attendance?month=2026-01&page=9&pageSize=1', roles: ['manager'] },
  { id: 'teacher-attendance-no-month', method: 'GET', path: '/api/teacher-attendance', roles: ['manager'] },
  { id: 'teacher-attendance-bad-month', method: 'GET', path: '/api/teacher-attendance?month=Jan', roles: ['manager'] },

  // Admin requests list (attendance.edit, whole school: a restricted account is refused). The seed has no requests, so the
  // lists are empty; the write cases cover the rows. Unknown statuses are refused, the status is trimmed and lower-cased.
  { id: 'admin-requests-default', method: 'GET', path: '/api/admin/requests', roles: [...READERS, 'attendanceEditor', 'owner'] },
  { id: 'admin-requests-all', method: 'GET', path: '/api/admin/requests?status=all', roles: VIEWERS },
  { id: 'admin-requests-approved-upper', method: 'GET', path: '/api/admin/requests?status=%20APPROVED%20', roles: ['manager'] },
  { id: 'admin-requests-cancelled', method: 'GET', path: '/api/admin/requests?status=cancelled', roles: ['manager'] },
  { id: 'admin-requests-blank-status', method: 'GET', path: '/api/admin/requests?status=%20', roles: ['manager'] },
  { id: 'admin-requests-bad-status', method: 'GET', path: '/api/admin/requests?status=done', roles: ['manager', 'scopedManager'] },
  { id: 'admin-requests-paged', method: 'GET', path: '/api/admin/requests?status=all&page=1&pageSize=2', roles: ['manager'] },
  { id: 'admin-requests-page-past-end', method: 'GET', path: '/api/admin/requests?status=all&page=9&pageSize=2', roles: ['manager'] },
];
