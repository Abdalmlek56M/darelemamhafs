// Wave 5 writes, expenses: POST and PUT /api/operating-expenses and /api/advertising-expenses. The ZZ seed holds operating expenses
// 93..01 (circle B) and 93..02 (school-wide), and the advertising run 92..01 (circle A, 10 to 14 January 2026). Circle A is the scoped
// accounts' circle. New rows are made by the POST cases; PUT cases use the seeded rows (fixed ids).
import { A, B, EMPTY, MISSING } from '../fixtures/finance-write-setup.mjs';

const OP_B = '93000000-0000-4000-8000-000000000001';
const OP_SCHOOL = '93000000-0000-4000-8000-000000000002';
const AD_A = '92000000-0000-4000-8000-000000000001';
const WRITERS = ['manager', 'scopedManager', 'finance', 'scoped', 'editor', 'anonymous'];
const op = (extra = {}) => ({ expenseDate: '2026-02-03', category: 'ZZ rent', description: 'ZZ office rent', amount: 250, circleId: null, note: null, ...extra });
const ad = (extra = {}) => ({ circleId: A, platform: 'ZZ platform', startDate: '2026-02-01', daysCount: 7, dailyCost: 12.5, note: null, ...extra });
const opCase = (id, method, path, body, roles = ['manager']) => ({ id, method, path, body, roles, writes: true, tables: ['operating_expenses'] });
const adCase = (id, method, path, body, roles = ['manager']) => ({ id, method, path, body, roles, writes: true, tables: ['advertising_expenses'] });
const opPost = (id, body, roles) => opCase(id, 'POST', '/api/operating-expenses', body, roles);
const opPut = (id, rowId, body, roles) => opCase(id, 'PUT', `/api/operating-expenses/${rowId}`, body, roles);
const adPost = (id, body, roles) => adCase(id, 'POST', '/api/advertising-expenses', body, roles);
const adPut = (id, rowId, body, roles) => adCase(id, 'PUT', `/api/advertising-expenses/${rowId}`, body, roles);

// The legacy update closes its transaction while a reader is still open, so a missing row or circle ends in a 500 instead of the 404 it meant to send.
const LEGACY_NOT_FOUND_500 = { legacyStatus: 500, newStatus: 404, why: 'legacy: rollback with an open reader throws, the new host answers the intended 404' };

export const cases = [
  // Operating expenses: create (school-wide, linked, trimmed, rounded), refusals, update, scope.
  opPost('op-create-school', op()),
  opPost('op-create-linked-trimmed', op({ category: '  ZZ supplies  ', description: '  ZZ pens  ', circleId: B, note: '  ZZ note  ', amount: 10.005 })),
  opPost('op-create-big', op({ amount: 999999999999.99 })),
  opPost('op-create-zero', op({ amount: 0 })),
  opPost('op-create-negative', op({ amount: -1 })),
  opPost('op-create-too-big', op({ amount: 1000000000000 })),
  opPost('op-create-blank-category', op({ category: '  ' })),
  opPost('op-create-long-description', op({ description: 'd'.repeat(241) })),
  opPost('op-create-long-note', op({ note: 'n'.repeat(5001) })),
  opPost('op-create-no-date', op({ expenseDate: '0001-01-01' })),
  opPost('op-create-unknown-circle', op({ circleId: MISSING })),
  opPost('op-create-empty-circle', op({ circleId: EMPTY })),
  opPost('op-create-scope-school', op(), WRITERS),
  opPost('op-create-scope-circle-a', op({ circleId: A }), WRITERS),
  opPost('op-create-scope-circle-b', op({ circleId: B }), ['manager', 'scopedManager']),
  opPut('op-update-school', OP_SCHOOL, op({ description: 'ZZ changed', amount: 41.25 })),
  opPut('op-update-move-to-circle', OP_SCHOOL, op({ circleId: A, note: 'ZZ moved' })),
  opPut('op-update-refused-amount', OP_B, op({ amount: 0 })),
  opPut('op-update-unknown', MISSING, op()),
  opPut('op-update-unknown-circle', OP_B, op({ circleId: MISSING })),
  opPut('op-update-scope', OP_B, op({ circleId: B, amount: 80 }), WRITERS),
  // Advertising: create, refusals (length, text, daily cost limits), update (circle change, trimmed text), scope.
  adPost('ad-create', ad()),
  adPost('ad-create-trimmed', ad({ platform: '  ZZ tiktok  ', note: '  ZZ note  ', dailyCost: 3.335, daysCount: 30 })),
  adPost('ad-create-free-run', ad({ dailyCost: 0 })),
  adPost('ad-create-one-day', ad({ daysCount: 1 })),
  adPost('ad-create-longest-run', ad({ daysCount: 3650, dailyCost: 100 })),
  adPost('ad-create-total-over-column', ad({ daysCount: 3650, dailyCost: 9999999999.99 })),
  adPost('ad-create-days-zero', ad({ daysCount: 0 })),
  adPost('ad-create-days-too-many', ad({ daysCount: 3651 })),
  adPost('ad-create-negative-cost', ad({ dailyCost: -1 })),
  adPost('ad-create-long-platform', ad({ platform: 'p'.repeat(121) })),
  adPost('ad-create-empty-circle', ad({ circleId: EMPTY })),
  adPost('ad-create-unknown-circle', ad({ circleId: MISSING }), ['manager']),
  adPost('ad-create-scope-circle-a', ad({ startDate: '2026-03-01' }), WRITERS),
  adPost('ad-create-scope-circle-b', ad({ circleId: B, startDate: '2026-03-01' }), ['manager', 'scopedManager']),
  adPut('ad-update', AD_A, ad({ platform: '  ZZ new  ', dailyCost: 11.1, daysCount: 6, note: ' ZZ ' })),
  adPut('ad-update-clear-text', AD_A, ad({ platform: '  ', note: null })),
  adPut('ad-update-move-circle', AD_A, ad({ circleId: B })),
  { ...adPut('ad-update-unknown', MISSING, ad()), legacyDefect: LEGACY_NOT_FOUND_500 },
  { ...adPut('ad-update-unknown-circle', AD_A, ad({ circleId: MISSING })), legacyDefect: LEGACY_NOT_FOUND_500 },
  adPut('ad-update-days-zero', AD_A, ad({ daysCount: 0 })),
  adPut('ad-update-scope', AD_A, ad({ circleId: A, dailyCost: 14 }), WRITERS),
];
