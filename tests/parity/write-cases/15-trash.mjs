// Wave 6 writes, trash and audit actions: POST /api/admin/trash, /{id}/restore, DELETE /{id} (needs trash.manage AND users.manage),
// /purge-expired, POST /api/admin/audit-log/{id}/restore-before and POST /api/admin/audit-events. Records have FIXED ids (fixture), trash and
// audit ids come from the `{trash:<record id>}` and `{audit:<record id>}` placeholders. `trashClerk` holds trash.manage and audit.restore but
// no delete or money right; `scopedManager` is limited to circle A.
import { AUDIT_SETUP, ATTEND_FULL, CHARGE_FULL, CIRCLE_A, C_THREE, C_TWO, MISSING, NOTE_STUDENT, NOTE_TEACHER, OVERLAP_OFF, OVERLAP_ON, PAYMENT_FULL,
  SLOT_TWO, S_AUDIT, S_FREE, S_FULL, S_SCOPED, TRASH_SETUP, TRASH_TABLES, T_FREE, T_OWNER, T_THREE } from '../fixtures/trash-write-setup.mjs';

const REFUSED = ['finance', 'editor', 'anonymous'];
const call = (id, method, path, body, roles = ['owner'], extra = {}) => ({ id, method, path, body, roles, writes: true, tables: TRASH_TABLES, ...extra });
const move = (id, entityType, entityId, roles, extra) => call(id, 'POST', '/api/admin/trash', { entityType, entityId }, roles, extra);
const restore = (id, of, roles, extra) => call(id, 'POST', `/api/admin/trash/{trash:${of}}/restore`, undefined, roles, extra);
const purge = (id, of, roles, extra) => call(id, 'DELETE', `/api/admin/trash/{trash:${of}}`, undefined, roles, extra);
const before = (id, of, roles, extra) => call(id, 'POST', `/api/admin/audit-log/{audit:${of}}/restore-before`, undefined, roles, { tables: [...TRASH_TABLES, 'audit_log'], ...extra });
const event = (id, body, roles, extra) => call(id, 'POST', '/api/admin/audit-events', body, roles, extra);
const expireNow = (...ids) => `UPDATE trash_items SET expires_at=now()-interval '1 day' WHERE entity_id IN (${ids.map((i) => `'${i}'`).join(',')});`;

export const cases = [
  // Move to trash: a free record, children, repeat, bad input, money types, who may.
  move('trash-move-student', 'student', S_FREE, ['owner'], { setupSql: TRASH_SETUP }),
  move('trash-move-again', 'student', S_FREE),
  move('trash-move-student-with-children', 'student', S_FULL),
  move('trash-move-teacher-free', 'teacher', T_FREE),
  move('trash-move-teacher-with-circle', 'teacher', T_OWNER),
  move('trash-move-circle', 'circle', C_TWO),
  move('trash-move-student-note', 'student-note', NOTE_STUDENT),
  move('trash-move-teacher-note', 'teacher-note', NOTE_TEACHER),
  move('trash-move-unknown-type', 'student-x', S_AUDIT),
  move('trash-move-no-type', null, S_AUDIT),
  move('trash-move-missing-record', 'student', MISSING),
  move('trash-move-payment-refused', 'payment', PAYMENT_FULL),
  move('trash-move-charge-refused', 'monthly-charge', CHARGE_FULL),
  move('trash-move-attendance-refused', 'student-attendance', ATTEND_FULL),
  move('trash-move-slot', 'schedule-slot', SLOT_TWO),
  move('trash-move-refused-roles', 'student', S_AUDIT, REFUSED),
  move('trash-move-clerk-no-delete-right', 'student', S_AUDIT, ['trashClerk', 'academic']),
  move('trash-move-scoped-inside', 'student', S_SCOPED, ['scopedManager']),
  move('trash-move-scoped-outside', 'student', S_AUDIT, ['scopedManager']),
  move('trash-move-manager', 'student', S_AUDIT, ['manager']),

  // List: who sees what.
  // rows moved together share one deleted_at and then sort by their random id: compare the rows, not that arbitrary order
  call('trash-list', 'GET', '/api/admin/trash', undefined, ['owner', 'manager', 'scopedManager', 'trashClerk', 'academic', 'finance', 'anonymous'], { sortBy: ['entityType', 'displayName'] }),
  call('trash-list-paged', 'GET', '/api/admin/trash?page=1&pageSize=2', undefined, ['owner', 'scopedManager']),
  call('trash-list-bad-paging', 'GET', '/api/admin/trash?page=0&pageSize=1000', undefined, ['owner'], { sortBy: ['entityType', 'displayName'] }),

  // Restore.
  restore('trash-restore-student', S_FREE),
  restore('trash-restore-again', S_FREE),
  restore('trash-restore-teacher', T_FREE, ['manager']),
  restore('trash-restore-circle', C_TWO),
  restore('trash-restore-scoped-outside', S_FULL, ['scopedManager']),
  restore('trash-restore-refused-roles', S_FULL, REFUSED),
  restore('trash-restore-clerk-no-right', S_FULL, ['trashClerk']),
  call('trash-restore-unknown-id', 'POST', `/api/admin/trash/${MISSING}/restore`),
  call('trash-restore-bad-id', 'POST', '/api/admin/trash/not-a-guid/restore'),
  // Restoring a circle whose teacher got another class at the same time is refused (schedule overlap), then works once the clash is gone.
  move('trash-move-circle-three', 'circle', C_THREE, ['owner']),
  restore('trash-restore-circle-overlap', C_THREE, ['owner'], { setupSql: OVERLAP_ON }), // the clash is added while the circle's own slot is in the trash
  restore('trash-restore-circle-after-clash', C_THREE, ['owner'], { setupSql: OVERLAP_OFF }),
  move('trash-move-teacher-three', 'teacher', T_THREE),

  // Purge (trash.manage AND users.manage): only the owner. Records with dependants and money stay.
  purge('trash-purge-student-with-children', S_FULL),
  purge('trash-purge-again', S_FULL),
  purge('trash-purge-teacher', T_OWNER),
  purge('trash-purge-note', NOTE_STUDENT),
  purge('trash-purge-refused-roles', S_FULL, ['manager', 'trashClerk', 'finance', 'anonymous']),
  call('trash-purge-unknown-id', 'DELETE', `/api/admin/trash/${MISSING}`),
  call('trash-purge-bad-id', 'DELETE', '/api/admin/trash/not-a-guid'),

  // Purge expired: items whose retention ended; money types never.
  call('trash-purge-expired-nothing', 'POST', '/api/admin/trash/purge-expired', undefined, ['owner']),
  call('trash-purge-expired', 'POST', '/api/admin/trash/purge-expired', undefined, ['manager'], { setupSql: expireNow(T_OWNER, T_THREE, NOTE_TEACHER, C_TWO) }),
  call('trash-purge-expired-refused-roles', 'POST', '/api/admin/trash/purge-expired', undefined, ['finance', 'editor', 'anonymous']),

  // Restore the values before an audited change.
  before('audit-restore-before', S_AUDIT, ['owner'], { setupSql: AUDIT_SETUP }),
  before('audit-restore-before-again', S_AUDIT),
  before('audit-restore-before-scoped-inside', S_SCOPED, ['scopedManager']),
  before('audit-restore-before-money-snapshot-clerk', S_FREE, ['trashClerk']),
  before('audit-restore-before-money-snapshot-owner', S_FREE, ['owner']),
  before('audit-restore-before-refused-roles', S_AUDIT, ['academic', 'finance', 'anonymous']),
  call('audit-restore-before-unknown', 'POST', '/api/admin/audit-log/999999999/restore-before', undefined, ['owner'], { tables: [...TRASH_TABLES, 'audit_log'] }),
  call('audit-restore-before-bad-id', 'POST', '/api/admin/audit-log/abc/restore-before', undefined, ['owner'], { tables: ['audit_log'] }),

  // Browser audit events: four codes, six record types, cleaned details, one permission per code.
  event('event-report', { actionCode: 'report.create', entityType: 'report', entityId: null, details: { kind: 'monthly', month: '2026-03' } }, ['owner', 'finance', 'academic']),
  event('event-export-json', { actionCode: 'export.json', entityType: 'data-export', details: { scope: 'students' } }, ['owner', 'trashClerk', 'finance', 'academic', 'anonymous']),
  event('event-export-xml', { actionCode: 'export.xml', entityType: 'data-export', details: null }, ['owner', 'finance']),
  event('event-data-reset', { actionCode: 'data.reset', entityType: 'data-reset', details: { resetType: 'attendance', movedCount: 3 } }, ['owner', 'trashClerk', 'academic']),
  event('event-entity-id', { actionCode: 'report.create', entityType: 'student', entityId: S_AUDIT, details: {} }),
  event('event-unknown-code', { actionCode: 'user.delete', entityType: 'student', details: {} }),
  event('event-unknown-type', { actionCode: 'report.create', entityType: 'payment', details: {} }),
  event('event-bad-details', { actionCode: 'report.create', entityType: 'report', details: { secret: 'x' } }),
  event('event-long-detail', { actionCode: 'report.create', entityType: 'report', details: { kind: 'k'.repeat(400) } }),
  event('event-nested-details', { actionCode: 'report.create', entityType: 'report', details: { kind: { a: 1 } } }),
  event('event-too-many-fields', { actionCode: 'report.create', entityType: 'report', details: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`kind${i}`, 'x'])) }),
  event('event-no-code', { entityType: 'report', details: {} }),
  { id: 'event-circle-a-sanity', method: 'POST', path: '/api/admin/audit-events', body: { actionCode: 'report.create', entityType: 'circle', entityId: CIRCLE_A, details: { targetLabel: 'ZZ' } },
    roles: ['scopedManager'], writes: true, tables: ['audit_log'] },
];
