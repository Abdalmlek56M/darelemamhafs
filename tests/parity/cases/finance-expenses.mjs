// Wave 5 reads: the expense lists (operating and advertising). Same ZZ fixture as finance.mjs: January 2026 holds two operating
// expenses (one linked to circle B, one school-wide) and one advertising run in circle A (10 to 14 January). The scoped role sees
// circle A only, so it gets the advertising row and no operating row (the school-wide one has no circle).
const MONTH = '2026-01';
const ROLES = ['owner', 'finance', 'scoped', 'attendance', 'supervisor', 'anonymous'];

const list = (kind) => [
  { id: `${kind}-expenses`, method: 'GET', path: `/api/${kind}-expenses?month=${MONTH}`, roles: ROLES },
  { id: `${kind}-expenses-paged`, method: 'GET', path: `/api/${kind}-expenses?month=${MONTH}&page=1&pageSize=1`, roles: ['owner', 'scoped'] },
  { id: `${kind}-expenses-page-past-end`, method: 'GET', path: `/api/${kind}-expenses?month=${MONTH}&page=9&pageSize=2`, roles: ['owner'] },
  { id: `${kind}-expenses-empty-month`, method: 'GET', path: `/api/${kind}-expenses?month=2030-06`, roles: ['owner'] },
  { id: `${kind}-expenses-bad-month`, method: 'GET', path: `/api/${kind}-expenses?month=2026-1`, roles: ['owner'] },
  { id: `${kind}-expenses-no-month`, method: 'GET', path: `/api/${kind}-expenses`, roles: ['owner'] },
];

export const cases = [...list('operating'), ...list('advertising')];
