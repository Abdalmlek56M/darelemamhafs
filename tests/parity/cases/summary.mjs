// Wave 0 first route (profit) and the Wave 1 summaries. The ZZ fixture puts January 2026 money in the
// database, so every number below is a real figure. `scoped` sees circle A only; `attendance` has no finance.
const MONTH = '2026-01';
const FINANCE_ROLES = ['owner', 'finance', 'scoped', 'attendance', 'supervisor', 'anonymous'];

export const cases = [
  { id: 'summary-profit', method: 'GET', path: `/api/summary/profit?month=${MONTH}`, roles: ['owner', 'finance', 'scoped', 'supervisor', 'anonymous'] },
  { id: 'summary-profit-bad-month', method: 'GET', path: '/api/summary/profit?month=not-a-month', roles: ['owner'] },
  { id: 'summary-collections', method: 'GET', path: `/api/summary/collections?month=${MONTH}`, roles: FINANCE_ROLES },
  { id: 'summary-collections-bad-month', method: 'GET', path: '/api/summary/collections', roles: ['owner'] },
  { id: 'summary-finance-entry-options', method: 'GET', path: `/api/summary/finance-entry-options?month=${MONTH}`, roles: FINANCE_ROLES },
  { id: 'summary-finance-entry-options-bad-month', method: 'GET', path: '/api/summary/finance-entry-options?month=2026-13', roles: ['owner'] },
  { id: 'summary-teacher-attendance', method: 'GET', path: `/api/summary/teacher-attendance?month=${MONTH}`, roles: FINANCE_ROLES },
  { id: 'summary-teacher-attendance-bad-month', method: 'GET', path: '/api/summary/teacher-attendance?month=x', roles: ['owner'] },
];
