// Wave 1: the read-only finance lists. Same ZZ fixture as summary.mjs (January 2026).
const MONTH = '2026-01';
const FINANCE_ROLES = ['owner', 'finance', 'scoped', 'attendance', 'supervisor', 'anonymous'];
const REPORT_ID = '95000000-0000-4000-8000-000000000001';
const MISSING_ID = '00000000-0000-4000-8000-0000000000ff';

export const cases = [
  { id: 'collections', method: 'GET', path: `/api/collections?month=${MONTH}`, roles: FINANCE_ROLES },
  { id: 'collections-paged', method: 'GET', path: `/api/collections?month=${MONTH}&page=1&pageSize=2`, roles: ['owner', 'scoped'] },
  { id: 'collections-page-past-end', method: 'GET', path: `/api/collections?month=${MONTH}&page=9&pageSize=2`, roles: ['owner'] },
  { id: 'collections-bad-month', method: 'GET', path: '/api/collections?month=2026-1', roles: ['owner'] },
  { id: 'finance-entry-options', method: 'GET', path: `/api/finance-entry-options?month=${MONTH}`, roles: FINANCE_ROLES },
  { id: 'finance-entry-options-paged', method: 'GET', path: `/api/finance-entry-options?month=${MONTH}&page=1&pageSize=1`, roles: ['owner', 'scoped'] },
  { id: 'finance-entry-options-bad-month', method: 'GET', path: '/api/finance-entry-options', roles: ['owner'] },
  { id: 'collection-reports', method: 'GET', path: '/api/collection-reports', roles: FINANCE_ROLES },
  { id: 'collection-reports-month', method: 'GET', path: `/api/collection-reports?month=${MONTH}&page=1&pageSize=5`, roles: ['owner'] },
  { id: 'collection-reports-other-month', method: 'GET', path: '/api/collection-reports?month=2026-02', roles: ['owner'] },
  { id: 'collection-reports-bad-month', method: 'GET', path: '/api/collection-reports?month=nope', roles: ['owner'] },
  { id: 'collection-report', method: 'GET', path: `/api/collection-reports/${REPORT_ID}`, roles: FINANCE_ROLES },
  { id: 'collection-report-missing', method: 'GET', path: `/api/collection-reports/${MISSING_ID}`, roles: ['owner'] },
];
