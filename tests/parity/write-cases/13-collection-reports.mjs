// Wave 5 writes, saved collection reports: POST /api/collection-reports freezes the collection sheet of a month (rows and totals).
// A restricted account is refused (a report covers the whole school). The ZZ seed has January 2026 charges and payments; the
// finance write cases before this file change other months, so the snapshots differ from the seed and still must match.
const post = (id, body, roles = ['manager']) =>
  ({ id, method: 'POST', path: '/api/collection-reports', body, roles, writes: true, tables: ['collection_reports'] });
const WRITERS = ['manager', 'finance', 'scoped', 'scopedManager', 'attendance', 'editor', 'anonymous'];

export const cases = [
  post('report-create-january', { billingMonth: '2026-01', title: '  ZZ January sheet  ' }, WRITERS),
  post('report-create-default-title', { billingMonth: '2026-02', title: null }),
  post('report-create-blank-title', { billingMonth: '2026-04', title: '   ' }),
  post('report-create-month-after-writes', { billingMonth: '2026-08', title: 'ZZ after payments' }),
  post('report-create-empty-month', { billingMonth: '2030-06', title: null }),
  post('report-create-same-month-twice', { billingMonth: '2026-01', title: 'ZZ second January' }),
  post('report-create-bad-month', { billingMonth: '2026-13', title: null }),
  post('report-create-no-month', { billingMonth: '', title: null }),
  post('report-create-month-with-day', { billingMonth: '2026-01-15', title: null }),
];
