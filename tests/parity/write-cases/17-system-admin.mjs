// Wave 7b: the last legacy-only routes. Admin notifications (list, read, read-all, resolve), the data export and the backups routes.
// Notifications have FIXED ids (fixture). Backup creation runs pg_dump on each host, so file names, sizes and times differ by nature:
// the answers are compared without them and the rows of the backup table are not part of the case (the regression suite
// new-backup-export checks what a created backup contains).
import { CIRCLE_A, MISSING, NOTIFICATION_SETUP, NOTIFICATION_TABLES, N_CIRCLE_A, N_CIRCLE_B, N_DONE, N_PAYMENT, N_RESOLVE, N_RESOLVE_SCOPED, N_SYSTEM } from '../fixtures/system-admin-setup.mjs';

const READERS = ['owner', 'manager', 'scopedManager', 'finance', 'supervisor', 'academic', 'attendance', 'anonymous'];
const call = (id, method, path, body, roles = ['owner'], extra = {}) => ({ id, method, path, body, roles, writes: true, tables: NOTIFICATION_TABLES, ...extra });
const FILE_KEYS = ['id', 'fileName', 'sizeBytes', 'createdAt', 'startedAt', 'completedAt'];

export const cases = [
  // Notifications: who sees what.
  call('notifications-list', 'GET', '/api/admin/notifications', undefined, READERS, { setupSql: NOTIFICATION_SETUP, sortBy: ['title'] }),
  call('notifications-list-all', 'GET', '/api/admin/notifications?status=all', undefined, ['owner', 'finance', 'scopedManager'], { sortBy: ['title'] }),
  call('notifications-list-resolved', 'GET', '/api/admin/notifications?status=resolved', undefined, ['owner']),
  call('notifications-list-bad-status', 'GET', '/api/admin/notifications?status=bogus', undefined, ['owner']),
  call('notifications-list-paged', 'GET', '/api/admin/notifications?page=1&pageSize=2', undefined, ['owner', 'finance']),
  call('notifications-list-bad-paging', 'GET', '/api/admin/notifications?page=0&pageSize=1000', undefined, ['owner'], { sortBy: ['title'] }),

  // Read marks.
  call('notification-read', 'POST', `/api/admin/notifications/${N_SYSTEM}/read`, undefined, ['owner']),
  call('notification-read-again', 'POST', `/api/admin/notifications/${N_SYSTEM}/read`, undefined, ['owner']),
  call('notification-read-missing', 'POST', `/api/admin/notifications/${MISSING}/read`, undefined, ['owner']),
  call('notification-read-payment-no-finance', 'POST', `/api/admin/notifications/${N_PAYMENT}/read`, undefined, ['supervisor']),
  call('notification-read-payment-finance', 'POST', `/api/admin/notifications/${N_PAYMENT}/read`, undefined, ['finance']),
  call('notification-read-scoped-inside', 'POST', `/api/admin/notifications/${N_CIRCLE_A}/read`, undefined, ['scopedManager']),
  call('notification-read-scoped-outside', 'POST', `/api/admin/notifications/${N_CIRCLE_B}/read`, undefined, ['scopedManager']),
  call('notification-read-refused-roles', 'POST', `/api/admin/notifications/${N_SYSTEM}/read`, undefined, ['anonymous']),
  call('notification-read-all-scoped', 'POST', '/api/admin/notifications/read-all', undefined, ['scopedManager']),
  call('notification-read-all-finance', 'POST', '/api/admin/notifications/read-all', undefined, ['finance']),
  call('notification-read-all', 'POST', '/api/admin/notifications/read-all', undefined, ['owner', 'anonymous']),
  call('notifications-list-after-read', 'GET', '/api/admin/notifications', undefined, ['owner', 'scopedManager'], { sortBy: ['title'] }),

  // Resolve.
  call('notification-resolve-no-note', 'POST', `/api/admin/notifications/${N_RESOLVE}/resolve`, { note: '  ' }, ['owner']),
  call('notification-resolve-no-body', 'POST', `/api/admin/notifications/${N_RESOLVE}/resolve`, {}, ['owner']),
  call('notification-resolve-refused-no-right', 'POST', `/api/admin/notifications/${N_RESOLVE}/resolve`, { note: 'x' }, ['finance', 'supervisor', 'academic']),
  call('notification-resolve-missing', 'POST', `/api/admin/notifications/${MISSING}/resolve`, { note: 'x' }, ['owner']),
  call('notification-resolve-payment', 'POST', `/api/admin/notifications/${N_PAYMENT}/resolve`, { note: 'x' }, ['owner']),
  call('notification-resolve-scoped-outside', 'POST', `/api/admin/notifications/${N_RESOLVE_SCOPED}/resolve`, { note: 'x' }, ['scopedManager']),
  call('notification-resolve', 'POST', `/api/admin/notifications/${N_RESOLVE}/resolve`, { note: '  closed by the parity run  ' }, ['owner']),
  call('notification-resolve-again', 'POST', `/api/admin/notifications/${N_RESOLVE}/resolve`, { note: 'second' }, ['owner']),
  call('notification-resolve-already-done', 'POST', `/api/admin/notifications/${N_DONE}/resolve`, { note: 'x' }, ['manager']),
  call('notification-resolve-anonymous', 'POST', `/api/admin/notifications/${N_RESOLVE}/resolve`, { note: 'x' }, ['anonymous']),

  // Export: only whole-school accounts with exports.manage; the data is the same on both hosts.
  call('export-students', 'GET', '/api/admin/export?scopes=students,teachers', undefined, ['owner', 'trashClerk', 'manager'], { ignoreKeys: ['generatedAt'], sortBy: ['id'] }),
  call('export-refused', 'GET', '/api/admin/export?scopes=students', undefined, ['finance', 'scopedManager', 'academic', 'anonymous']),
  call('export-circle', 'GET', `/api/admin/export?entityType=circle&entityId=${CIRCLE_A}`, undefined, ['owner'], { ignoreKeys: ['generatedAt'] }),
  call('export-circle-family', 'GET', '/api/admin/export?entityType=circle', undefined, ['owner'], { ignoreKeys: ['generatedAt'] }),
  call('export-teacher-family', 'GET', '/api/admin/export?entityType=teacher', undefined, ['owner'], { ignoreKeys: ['generatedAt'] }),
  call('export-student-family', 'GET', '/api/admin/export?entityType=student', undefined, ['owner'], { ignoreKeys: ['generatedAt'] }),
  call('export-finance-only', 'GET', '/api/admin/export?scopes=finance', undefined, ['owner'], { ignoreKeys: ['generatedAt'] }),
  call('export-bad-scope', 'GET', '/api/admin/export?scopes=nope', undefined, ['owner']),
  call('export-id-without-type', 'GET', `/api/admin/export?entityId=${CIRCLE_A}`, undefined, ['owner']),
  call('export-bad-type', 'GET', '/api/admin/export?entityType=robot', undefined, ['owner']),

  // Backups: who may, bad input, an empty list, a created backup and its download.
  call('backups-list-empty', 'GET', '/api/admin/backups', undefined, ['owner', 'trashClerk', 'finance', 'manager', 'anonymous']),
  call('backups-create-bad-scope', 'POST', '/api/admin/backups', { scopes: ['nope'] }, ['owner']),
  call('backups-create-refused', 'POST', '/api/admin/backups', { scopes: ['students'] }, ['finance', 'trashClerk', 'anonymous']),
  call('backups-create-students', 'POST', '/api/admin/backups', { scopes: ['students'] }, ['owner'], { ignoreKeys: FILE_KEYS, tables: ['school_settings'] }),
  call('backups-list-after', 'GET', '/api/admin/backups', undefined, ['owner'], { ignoreKeys: FILE_KEYS, tables: ['school_settings'] }),
  call('backups-download-missing', 'GET', `/api/admin/backups/${MISSING}/download`, undefined, ['owner', 'finance', 'anonymous'], { tables: ['school_settings'] }),
];
