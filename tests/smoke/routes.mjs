// The signed-in smoke list: the routes of Waves 1-2 that a signed-in admin reads (docs/route-catalog.json, new host).
// `{month}` is the current month (yyyy-MM). A FOLLOW route needs the id of the first row of the list named in `from`;
// when that list is empty the route is reported as skipped, not failed. Reads only: the write flow is write-flow.mjs.
export const READS = [
  '/api/admin/permissions',
  '/api/collections?month={month}',
  '/api/finance-entry-options?month={month}',
  '/api/collection-reports?month={month}',
  '/api/operating-expenses?month={month}',
  '/api/advertising-expenses?month={month}',
  '/api/summary/collections?month={month}',
  '/api/summary/finance-entry-options?month={month}',
  '/api/summary/profit?month={month}',
  '/api/summary/teacher-attendance?month={month}',
  '/api/admin/charge-audit?month={month}',
  '/api/admin/teacher-notes',
  '/api/admin/audit-log?month={month}',
  '/api/admin/reset-candidates',
  '/api/students',
  '/api/teachers',
  '/api/circles',
  '/api/schedule-slots',
  // Wave 4 reads
  '/api/admin/payroll/lock?month={month}',
  '/api/student-attendance?month={month}',
  '/api/student-attendance/session-summary?month={month}',
  '/api/teacher-attendance?month={month}',
  '/api/admin/requests?status=all',
  // Wave 6 reads
  '/api/admin/users',
  '/api/admin/trash',
  '/api/admin/settings',
  '/api/admin/media/status',
];

export const FOLLOW = [
  { from: '/api/students', path: '/api/students/{id}' },
  { from: '/api/students', path: '/api/students/{id}/history' },
  { from: '/api/teachers', path: '/api/teachers/{id}/history' },
  { from: '/api/circles', path: '/api/circles/{id}/students' },
];

/** Answers without signing in: the shell and the health probe. */
export const PUBLIC = ['/health', '/'];

/** Every read that must come from the new host once the nginx switch is on (the header names the host that answered). */
export const SWITCHED_PREFIXES = ['/api/admin/', '/api/collections', '/api/finance-entry-options', '/api/collection-reports', '/api/operating-expenses', '/api/advertising-expenses', '/api/summary/', '/api/students', '/api/teachers', '/api/circles', '/api/schedule-slots', '/api/student-attendance', '/api/teacher-attendance'];
