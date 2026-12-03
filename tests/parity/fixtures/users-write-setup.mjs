// Fixture of the Wave 6 user cases: four accounts with FIXED ids, inserted by the first user case on both disposable databases
// (idempotent), so the paths of the later cases match on both hosts. The password hash is copied from a role account, so the
// fixture holds no secret of its own. The role accounts themselves are never edited (their sessions must stay valid).
export const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
export const CIRCLE_B = 'b0000000-0000-4000-8000-00000000000b';
export const TEACHER_1 = 'a0000000-0000-4000-8000-000000000001';
export const TEACHER_2 = 'a0000000-0000-4000-8000-000000000002';
export const TEACHER_3 = 'a0000000-0000-4000-8000-000000000003'; // free to link
export const TEACHER_TRASHED = 'a0000000-0000-4000-8000-000000000004';
export const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const id = (n) => `a6000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** U1 plain, U2 strong (holds codes the user admin lacks), U3 linked to teacher 2, U4 plain with a scope row, U5 spare for deletes. */
export const PLAIN = id(1);
export const STRONG = id(2);
export const LINKED = id(3);
export const SCOPED = id(4);
export const SPARE = id(5);

const FROM_MANAGER = "(SELECT password_hash FROM app_users WHERE username='zz_parity_manager')";

export const USERS_SETUP = `
INSERT INTO teachers (id, teacher_code, full_name, phone, status, notes, hourly_rate, created_at, updated_at, is_trashed) VALUES
 ('${TEACHER_3}', 'ZZ-W6-T3', 'ZZ-TEST Teacher Three', '01000000013', 'active', NULL, 40.00, now(), now(), FALSE),
 ('${TEACHER_TRASHED}', 'ZZ-W6-T4', 'ZZ-TEST Teacher Four', '01000000014', 'active', NULL, 40.00, now(), now(), TRUE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO app_users (id, username, display_name, password_hash, is_active, teacher_id, gender) VALUES
 ('${PLAIN}', 'zz_w6_plain', 'ZZ W6 Plain', ${FROM_MANAGER}, TRUE, NULL, NULL),
 ('${STRONG}', 'zz_w6_strong', 'ZZ W6 Strong', ${FROM_MANAGER}, TRUE, NULL, NULL),
 ('${LINKED}', 'zz_w6_linked', 'ZZ W6 Linked', ${FROM_MANAGER}, TRUE, '${TEACHER_2}', 'female'),
 ('${SCOPED}', 'zz_w6_scoped', 'ZZ W6 Scoped', ${FROM_MANAGER}, TRUE, NULL, 'male'),
 ('${SPARE}', 'zz_w6_spare', 'ZZ W6 Spare', ${FROM_MANAGER}, TRUE, NULL, NULL)
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_permissions (user_id, permission_code) VALUES
 ('${PLAIN}', 'dashboard.read'),
 ('${STRONG}', 'dashboard.read'), ('${STRONG}', 'users.manage'), ('${STRONG}', 'audit.read'), ('${STRONG}', 'trash.manage'),
 ('${LINKED}', 'dashboard.read'), ('${LINKED}', 'teacher.calendar'),
 ('${SCOPED}', 'dashboard.read'), ('${SCOPED}', 'students.read'),
 ('${SPARE}', 'dashboard.read')
ON CONFLICT DO NOTHING;
INSERT INTO app_user_scopes (user_id, scope_type, scope_id, created_by)
SELECT '${SCOPED}', 'circle', '${CIRCLE_B}', (SELECT id FROM app_users WHERE username='zz_parity_owner')
WHERE NOT EXISTS (SELECT 1 FROM app_user_scopes WHERE user_id='${SCOPED}');`;

/** Tables the user cases compare (rows added, changed or removed, and the audit rows). */
export const USER_TABLES = ['app_users', 'user_permissions', 'app_user_scopes'];
