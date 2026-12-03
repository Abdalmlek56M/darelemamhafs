// Wave 6 writes, users screen: POST /api/admin/users, PUT /{id}, PUT /{id}/access and DELETE /{id} (users.manage).
// `owner` holds every code, `userAdmin` holds users.manage plus three codes (so it cannot grant or edit more than that), `manager` holds
// everything but users.manage (always refused). Accounts the cases edit are the ZZ fixture ones (fixed ids); own-account rules use
// `{user:name}` in the path. The role accounts are never edited, so their sessions stay valid for the whole run.
import { CIRCLE_A, CIRCLE_B, MISSING, PLAIN, SCOPED, SPARE, STRONG, TEACHER_1, TEACHER_2, TEACHER_3, TEACHER_TRASHED, USERS_SETUP, USER_TABLES } from '../fixtures/users-write-setup.mjs';

const REFUSED = ['manager', 'finance', 'anonymous'];
const OWNER_ID = '{user:zz_parity_owner}';
const ADMIN_ID = '{user:zz_parity_user_admin}';
const base = (extra = {}) => ({ username: 'zz_w6_new', displayName: 'ZZ New', password: 'secret1', isActive: true, permissionCodes: ['dashboard.read'], ...extra });
const edit = (extra = {}) => ({ username: 'zz_w6_plain', displayName: 'ZZ W6 Plain', isActive: true, permissionCodes: ['dashboard.read'], ...extra });
const call = (id, method, path, body, roles = ['owner'], extra = {}) => ({ id, method, path, body, roles, writes: true, tables: USER_TABLES, ...extra });
const post = (id, body, roles, extra) => call(id, 'POST', '/api/admin/users', body, roles, extra);
const put = (id, who, body, roles, extra) => call(id, 'PUT', `/api/admin/users/${who}`, body, roles, extra);
const access = (id, who, body, roles, extra) => call(id, 'PUT', `/api/admin/users/${who}/access`, body, roles, extra);
const del = (id, who, roles, extra) => call(id, 'DELETE', `/api/admin/users/${who}`, undefined, roles, extra);

export const cases = [
  // Create: fields, normalisation, duplicates, teacher link, scope, gender, lock.
  post('user-create-minimal', base(), ['owner'], { setupSql: USERS_SETUP }),
  post('user-create-normalised', base({ username: '  ZZ_W6_Mixed  ', displayName: '  ZZ Mixed  ', gender: ' Female ' })),
  post('user-create-full', base({ username: 'zz_w6_full', teacherId: TEACHER_1, gender: 'male', permissionCodes: ['dashboard.read', 'students.read', 'teacher.calendar'], scopeCircleIds: [CIRCLE_A, CIRCLE_A], scopeTeacherIds: [TEACHER_1] })),
  post('user-create-locked', base({ username: 'zz_w6_locked', isLocked: true, lockReason: '  ZZ reason  ' })),
  post('user-create-locked-no-reason', base({ username: 'zz_w6_locked2', isLocked: true, lockReason: '   ' })),
  post('user-create-empty-permissions', base({ username: 'zz_w6_nothing', permissionCodes: [] })),
  post('user-create-no-permissions', { username: 'zz_w6_none', displayName: 'ZZ', password: 'secret1', isActive: true }),
  post('user-create-unknown-permission', base({ username: 'zz_w6_bad', permissionCodes: ['not.a.code'] })),
  post('user-create-short-username', base({ username: 'ab' })),
  post('user-create-long-username', base({ username: 'u'.repeat(101) })),
  post('user-create-blank-display', base({ username: 'zz_w6_blank', displayName: '  ' })),
  post('user-create-long-display', base({ username: 'zz_w6_longname', displayName: 'd'.repeat(161) })),
  post('user-create-short-password', base({ username: 'zz_w6_short', password: '12345' })),
  post('user-create-long-password', base({ username: 'zz_w6_long', password: 'p'.repeat(201) })),
  post('user-create-no-password', { username: 'zz_w6_nopass', displayName: 'ZZ', isActive: true, permissionCodes: [] }),
  post('user-create-duplicate', base({ username: 'zz_w6_plain' })),
  post('user-create-duplicate-case', base({ username: '  ZZ_W6_PLAIN ' })),
  post('user-create-teacher-missing', base({ username: 'zz_w6_t1', teacherId: MISSING })),
  post('user-create-teacher-trashed', base({ username: 'zz_w6_t3', teacherId: TEACHER_TRASHED })),
  post('user-create-teacher-taken', base({ username: 'zz_w6_t2', teacherId: TEACHER_2 })),
  post('user-create-bad-gender', base({ username: 'zz_w6_g', gender: 'other' })),
  post('user-create-unknown-circle', base({ username: 'zz_w6_c', scopeCircleIds: [MISSING] })),
  post('user-create-unknown-scope-teacher', base({ username: 'zz_w6_st', scopeTeacherIds: [MISSING] })),
  post('user-create-scope-both', base({ username: 'zz_w6_both', scopeCircleIds: [CIRCLE_B], scopeTeacherIds: [TEACHER_2] })),
  post('user-create-refused-roles', base({ username: 'zz_w6_refused' }), REFUSED),
  // Grant what you hold: userAdmin holds dashboard.read, users.manage, students.read, finance.read.
  post('user-create-grant-held', base({ username: 'zz_w6_held', permissionCodes: ['dashboard.read', 'finance.read'] }), ['userAdmin']),
  post('user-create-grant-not-held', base({ username: 'zz_w6_notheld', permissionCodes: ['dashboard.read', 'audit.read', 'trash.manage'] }), ['userAdmin']),
  post('user-create-grant-manager', base({ username: 'zz_w6_mgr', permissionCodes: ['users.manage'] }), ['userAdmin']),

  // Update: profile, permissions, password, disable, access fields, refusals.
  put('user-update-profile', PLAIN, edit({ displayName: '  ZZ W6 Plain Two  ', gender: 'female', permissionCodes: ['dashboard.read', 'students.read'] })),
  put('user-update-password', PLAIN, edit({ password: 'newsecret' })),
  put('user-update-short-password', PLAIN, edit({ password: '12345' })),
  put('user-update-disable', SPARE, edit({ username: 'zz_w6_spare', displayName: 'ZZ W6 Spare', isActive: false })),
  put('user-update-reenable', SPARE, edit({ username: 'zz_w6_spare', displayName: 'ZZ W6 Spare' })),
  put('user-update-blank-display', PLAIN, edit({ displayName: ' ' })),
  put('user-update-long-username', PLAIN, edit({ username: 'u'.repeat(101) })),
  put('user-update-unknown-permission', PLAIN, edit({ permissionCodes: ['not.a.code'] })),
  put('user-update-no-permissions', PLAIN, { username: 'zz_w6_plain', displayName: 'ZZ', isActive: true }),
  put('user-update-bad-gender', PLAIN, edit({ gender: 'x' })),
  put('user-update-duplicate-username', PLAIN, edit({ username: 'zz_parity_manager' })),
  put('user-update-unknown-user', MISSING, edit()),
  put('user-update-with-access', SCOPED, edit({ username: 'zz_w6_scoped', displayName: 'ZZ W6 Scoped', permissionCodes: ['dashboard.read', 'students.read'], isLocked: true, lockReason: 'ZZ locked', teacherId: TEACHER_3, scopeCircleIds: [CIRCLE_A], scopeTeacherIds: [] })),
  put('user-update-with-access-unlock', SCOPED, edit({ username: 'zz_w6_scoped', displayName: 'ZZ W6 Scoped', permissionCodes: ['dashboard.read', 'students.read'], isLocked: false, scopeCircleIds: [], scopeTeacherIds: [] })),
  put('user-update-lock-no-reason', SCOPED, edit({ username: 'zz_w6_scoped', isLocked: true, scopeCircleIds: [] })),
  put('user-update-teacher-taken', SCOPED, edit({ username: 'zz_w6_scoped', teacherId: TEACHER_2, scopeCircleIds: [] })),
  put('user-update-scope-unknown', SCOPED, edit({ username: 'zz_w6_scoped', scopeCircleIds: [MISSING] })),
  put('user-update-own-disable', OWNER_ID, edit({ username: 'zz_parity_owner', isActive: false })),
  put('user-update-own-drop-manage', OWNER_ID, edit({ username: 'zz_parity_owner', permissionCodes: ['dashboard.read'] })),
  put('user-update-own-lock', OWNER_ID, edit({ username: 'zz_parity_owner', permissionCodes: ['users.manage'], isLocked: true, lockReason: 'ZZ', scopeCircleIds: [] })),
  put('user-update-admin-drop-manage', ADMIN_ID, edit({ username: 'zz_parity_user_admin', permissionCodes: ['dashboard.read'] }), ['userAdmin']),
  put('user-update-stronger-account', STRONG, edit({ username: 'zz_w6_strong', displayName: 'ZZ changed' }), ['userAdmin']),
  put('user-update-grant-not-held', PLAIN, edit({ permissionCodes: ['dashboard.read', 'audit.read'] }), ['userAdmin']),
  put('user-update-weaker-account', PLAIN, edit({ displayName: 'ZZ by user admin', permissionCodes: ['dashboard.read', 'students.read'] }), ['userAdmin']),
  put('user-update-refused-roles', PLAIN, edit(), REFUSED),

  // Access: lock, teacher link, scope.
  access('access-lock', PLAIN, { teacherId: null, isLocked: true, lockReason: '  ZZ away  ' }),
  access('access-unlock', PLAIN, { teacherId: null, isLocked: false, lockReason: 'ignored' }),
  access('access-lock-no-reason', PLAIN, { teacherId: null, isLocked: true }),
  access('access-link-teacher', PLAIN, { teacherId: TEACHER_3, isLocked: false }),
  access('access-link-taken', SPARE, { teacherId: TEACHER_2, isLocked: false }),
  access('access-link-missing', SPARE, { teacherId: MISSING, isLocked: false }),
  access('access-unlink', PLAIN, { teacherId: null, isLocked: false }),
  access('access-scope-replace', SCOPED, { teacherId: null, isLocked: false, scopeCircleIds: [CIRCLE_A], scopeTeacherIds: [TEACHER_2] }),
  access('access-scope-clear', SCOPED, { teacherId: null, isLocked: false, scopeCircleIds: [], scopeTeacherIds: [] }),
  access('access-keep-scope', SCOPED, { teacherId: null, isLocked: false }),
  access('access-scope-unknown', SCOPED, { teacherId: null, isLocked: false, scopeTeacherIds: [MISSING] }),
  access('access-unknown-user', MISSING, { teacherId: null, isLocked: false }),
  access('access-own-lock', OWNER_ID, { teacherId: null, isLocked: true, lockReason: 'ZZ' }),
  access('access-stronger-account', STRONG, { teacherId: null, isLocked: true, lockReason: 'ZZ' }, ['userAdmin']),
  access('access-refused-roles', PLAIN, { teacherId: null, isLocked: false }, REFUSED),

  // Disable (DELETE only disables, never removes the row).
  del('user-delete-spare', SPARE),
  del('user-delete-again', SPARE),
  del('user-delete-unknown', MISSING),
  del('user-delete-self', OWNER_ID),
  del('user-delete-stronger-account', STRONG, ['userAdmin']),
  del('user-delete-weaker-account', SCOPED, ['userAdmin']),
  del('user-delete-refused-roles', PLAIN, REFUSED),
];
