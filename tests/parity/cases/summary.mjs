// The first read-only route that is green end to end (Wave 0). Wave 1 adds the other summaries.
export const cases = [
  {
    id: 'summary-profit',
    method: 'GET',
    path: '/api/summary/profit?month=2026-01',
    roles: ['owner', 'finance', 'supervisor', 'anonymous'],
  },
  {
    id: 'summary-profit-bad-month',
    method: 'GET',
    path: '/api/summary/profit?month=not-a-month',
    roles: ['owner'],
  },
];
