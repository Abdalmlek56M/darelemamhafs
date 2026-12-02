// Wave 4 reads: payroll lock state, student attendance (list, roster, session summary), teacher attendance and the
// admin requests list. The ZZ seed has January 2026 teacher and student attendance in circle A (slot A, Monday 10:00)
// and circle B (slot B, Tuesday 11:00); the scoped accounts see circle A only.
const READERS = ['manager', 'scopedManager', 'academic', 'finance', 'anonymous'];

export const cases = [
  // Payroll lock state (finance.read). No month has been locked in the seed, so every month answers isLocked false.
  { id: 'payroll-lock-month', method: 'GET', path: '/api/admin/payroll/lock?month=2026-01', roles: ['owner', 'manager', 'scopedManager', 'finance', 'academic', 'anonymous'] },
  { id: 'payroll-lock-month-spaces', method: 'GET', path: '/api/admin/payroll/lock?month=%202026-01%20', roles: ['manager'] },
  { id: 'payroll-lock-no-month', method: 'GET', path: '/api/admin/payroll/lock', roles: ['manager'] },
  { id: 'payroll-lock-bad-month', method: 'GET', path: '/api/admin/payroll/lock?month=2026-13', roles: ['manager'] },
  { id: 'payroll-lock-long-month', method: 'GET', path: '/api/admin/payroll/lock?month=2026-01-15', roles: ['manager'] },
];
