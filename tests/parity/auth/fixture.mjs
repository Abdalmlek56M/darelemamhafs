// The ZZ accounts of the Wave 7 auth parity run, written straight into a disposable dar_reg_parity_* database with fixed ids, so the
// legacy and the new database hold identical rows. Hashes are made here in the documented pbkdf2-sha256 format (the bytes both hosts verify).
import { pbkdf2Sync } from 'node:crypto';
import { psqlStdin } from '../../lib/index.mjs';

export const PASSWORD = 'ZzParityPass1!';
export const NEW_PASSWORD = 'ZzParityPass2!';
const SALT = Buffer.from('zz-w7-fixed-salt');

export const hashOf = (password, iterations = 210000) =>
  `pbkdf2-sha256$${iterations}$${SALT.toString('base64')}$${pbkdf2Sync(password, SALT, iterations, 32, 'sha256').toString('base64')}`;

/** username -> { n (id number), perms, active, locked, hash } */
export const ACCOUNTS = {
  zz_w7_plain: { n: 1, perms: ['dashboard.read', 'account.password.self'] },
  zz_w7_second: { n: 2, perms: ['dashboard.read', 'account.password.self'] },
  zz_w7_nopw: { n: 3, perms: ['dashboard.read'] },
  zz_w7_lock: { n: 4, perms: ['dashboard.read', 'account.password.self'] },
  zz_w7_changer: { n: 5, perms: ['dashboard.read', 'account.password.self'] },
  zz_w7_disabled: { n: 6, perms: ['dashboard.read'], active: false },
  zz_w7_blocked: { n: 7, perms: ['dashboard.read'], locked: true },
  zz_w7_otp: { n: 8, perms: ['dashboard.read'], hash: 'otp-only' },
  zz_w7_logout: { n: 9, perms: ['dashboard.read', 'account.password.self'] },
  zz_w7_cross: { n: 10, perms: ['dashboard.read', 'users.manage'] },
};
export const idOf = (n) => `7e570000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** (Re)creates every ZZ account with the shared password; safe to run twice. */
export function seed(db) {
  const rows = Object.entries(ACCOUNTS);
  const sql = [
    `DELETE FROM login_attempts WHERE username LIKE 'zz_w7_%';`,
    `DELETE FROM user_permissions WHERE user_id IN (SELECT id FROM app_users WHERE username LIKE 'zz_w7_%');`,
    `DELETE FROM app_users WHERE username LIKE 'zz_w7_%';`,
    ...rows.map(([name, a]) => `INSERT INTO app_users(id, username, display_name, password_hash, is_active, is_locked) VALUES ('${idOf(a.n)}', '${name}', 'ZZ ${name}', '${a.hash ?? hashOf(PASSWORD)}', ${a.active !== false}, ${a.locked === true});`),
    ...rows.flatMap(([, a]) => a.perms.map((code) => `INSERT INTO user_permissions(user_id, permission_code) VALUES ('${idOf(a.n)}', '${code}');`)),
  ].join('\n');
  psqlStdin(db, sql);
}
