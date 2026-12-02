// Wave 4 writes, payroll lock: POST /api/admin/payroll/lock (finance.edit) and /unlock (users.manage).
// Only months of 2025 are used, so the lock cases never touch the January 2026 attendance of the later cases.
// `manager` holds every code but users.manage (cannot unlock); `owner` holds all; both are unrestricted.
const TABLES = ['payroll_locks'];
const LOCKERS = ['manager', 'scopedManager', 'finance', 'academic', 'anonymous'];
const write = (id, path, body, roles, extra = {}) => ({ id, method: 'POST', path, body, roles, writes: true, tables: TABLES, ...extra });
const lock = (id, body, roles = ['manager'], extra = {}) => write(id, '/api/admin/payroll/lock', body, roles, extra);
const unlock = (id, body, roles = ['owner'], extra = {}) => write(id, '/api/admin/payroll/unlock', body, roles, extra);

export const cases = [
  lock('payroll-lock', { month: '2025-03', note: '  ZZ close March  ' }, LOCKERS),
  lock('payroll-lock-again-new-note', { month: '2025-03', note: 'ZZ second note' }),
  lock('payroll-lock-spaced-month', { month: ' 2025-04 ', note: 'ZZ spaced' }),
  lock('payroll-lock-owner', { month: '2025-05', note: 'ZZ owner' }, ['owner']),
  lock('payroll-lock-no-month', { note: 'ZZ' }, ['manager', 'scopedManager']),
  lock('payroll-lock-bad-month', { month: '2025-13', note: 'ZZ' }),
  lock('payroll-lock-long-month', { month: '2025-03-15', note: 'ZZ' }),
  lock('payroll-lock-no-note', { month: '2025-06' }),
  lock('payroll-lock-blank-note', { month: '2025-06', note: '    ' }),
  lock('payroll-lock-bad-month-and-note', {}),

  unlock('payroll-unlock-needs-users-manage', { month: '2025-03', note: 'ZZ' }, ['manager', 'scopedManager', 'finance', 'academic', 'anonymous']),
  unlock('payroll-unlock', { month: '2025-03', note: '  ZZ reopen  ' }),
  unlock('payroll-unlock-twice', { month: '2025-03', note: 'ZZ reopen again' }),
  unlock('payroll-unlock-never-locked', { month: '2025-07', note: 'ZZ' }),
  unlock('payroll-unlock-no-note', { month: '2025-04' }),
  unlock('payroll-unlock-blank-note', { month: '2025-04', note: '   ' }),
  unlock('payroll-unlock-bad-month', { month: 'march', note: 'ZZ' }),
  unlock('payroll-unlock-no-month', { note: 'ZZ' }),
  lock('payroll-relock-after-unlock', { month: '2025-03', note: 'ZZ lock again' }),
  unlock('payroll-unlock-spaced-month', { month: ' 2025-03 ', note: 'ZZ' }),
];
