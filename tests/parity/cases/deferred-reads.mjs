// Wave 1 reads that waited for Wave 2 data: charge audit, teacher notes, audit log, reset candidates.
// The ZZ fixture has February charges that differ from the agreed fee, notes on attendance rows, three
// audit rows in December 2025 and one restricted account per family (scoped, scopedManager: circle A only).
const FINANCE_ROLES = ['owner', 'finance', 'scoped', 'attendance', 'supervisor', 'anonymous'];
const ADMIN_ROLES = ['manager', 'scopedManager', 'academic', 'finance', 'anonymous'];
const TEACHER_ONE = 'a0000000-0000-4000-8000-000000000001';

export const cases = [
  { id: 'charge-audit', method: 'GET', path: '/api/admin/charge-audit?month=2026-02', roles: FINANCE_ROLES },
  { id: 'charge-audit-paged', method: 'GET', path: '/api/admin/charge-audit?month=2026-02&page=1&pageSize=1', roles: ['owner', 'scoped'] },
  { id: 'charge-audit-page-past-end', method: 'GET', path: '/api/admin/charge-audit?month=2026-02&page=5&pageSize=1', roles: ['owner'] },
  { id: 'charge-audit-empty-month', method: 'GET', path: '/api/admin/charge-audit?month=2026-01', roles: ['owner'] },
  { id: 'charge-audit-no-month', method: 'GET', path: '/api/admin/charge-audit', roles: ['owner'] },
  { id: 'charge-audit-far-future', method: 'GET', path: '/api/admin/charge-audit?month=2099-01', roles: ['owner'] },

  { id: 'teacher-notes', method: 'GET', path: '/api/admin/teacher-notes', roles: ADMIN_ROLES },
  { id: 'teacher-notes-session', method: 'GET', path: '/api/admin/teacher-notes?kind=session', roles: ['manager'] },
  { id: 'teacher-notes-student', method: 'GET', path: '/api/admin/teacher-notes?kind=student', roles: ['manager', 'scopedManager'] },
  { id: 'teacher-notes-teacher', method: 'GET', path: `/api/admin/teacher-notes?teacherId=${TEACHER_ONE}`, roles: ['manager'] },
  { id: 'teacher-notes-paged', method: 'GET', path: '/api/admin/teacher-notes?page=1&pageSize=1', roles: ['manager'] },
  { id: 'teacher-notes-page-past-end', method: 'GET', path: '/api/admin/teacher-notes?page=9&pageSize=1', roles: ['manager'] },
  { id: 'teacher-notes-bad-kind', method: 'GET', path: '/api/admin/teacher-notes?kind=other', roles: ['manager'] },

  { id: 'audit-log-december', method: 'GET', path: '/api/admin/audit-log?month=2025-12', roles: ADMIN_ROLES },
  { id: 'audit-log-paged', method: 'GET', path: '/api/admin/audit-log?month=2025-12&page=2&pageSize=1', roles: ['manager'] },
  { id: 'audit-log-empty-month', method: 'GET', path: '/api/admin/audit-log?month=2020-01', roles: ['manager'] },
  { id: 'audit-log-bad-month', method: 'GET', path: '/api/admin/audit-log?month=2025-13', roles: ['manager'] },
  // No month: the newest rows move with every login, so only the shape and the counts of keys are compared.
  { id: 'audit-log-recent', method: 'GET', path: '/api/admin/audit-log?limit=3', roles: ['manager'], shapeOnly: true, ignoreHeaders: ['x-total-count'], ignorePaths: ['$[].details', '$[].beforeData', '$[].afterData'] },

  { id: 'reset-candidates', method: 'GET', path: '/api/admin/reset-candidates', roles: ['owner', 'manager', 'scopedManager', 'academic', 'finance', 'anonymous'] },
  { id: 'reset-candidates-payments', method: 'GET', path: '/api/admin/reset-candidates/payments', roles: ['owner', 'scopedManager', 'academic', 'anonymous'] },
  { id: 'reset-candidates-paged', method: 'GET', path: '/api/admin/reset-candidates/student-attendance?page=1&pageSize=1', roles: ['owner', 'scopedManager'] },
  { id: 'reset-candidates-slots', method: 'GET', path: '/api/admin/reset-candidates/schedule-slots', roles: ['owner', 'scopedManager'] },
  { id: 'reset-candidates-school-wide', method: 'GET', path: '/api/admin/reset-candidates/collection-reports', roles: ['owner', 'scopedManager'] },
  { id: 'reset-candidates-unknown', method: 'GET', path: '/api/admin/reset-candidates/nope', roles: ['owner'] },
];
