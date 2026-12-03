// The Wave 7 auth scenarios, each run against one host. A step returns what it saw (answers, cookie shapes); the runner adds the rows
// the step changed. Order matters (lockout and password change move state) and is identical on both hosts.
import { NEW_PASSWORD, PASSWORD } from './fixture.mjs';

const login = (username, password = PASSWORD, extra = {}) => ({ username, password, ...extra });
const ok = (h, user, keep, extra) => h.call('POST', '/api/auth/login', { body: login(user, PASSWORD, extra), keep });
const wrong = (h, user) => h.call('POST', '/api/auth/login', { body: login(user, 'definitely-wrong') });
const tampered = (cookie) => cookie.slice(0, -6) + (cookie.endsWith('AAAAAA') ? 'BBBBBB' : 'AAAAAA');

export const steps = [
  ['config', async (h) => [await h.call('GET', '/api/auth/config')]],
  ['setup-status', async (h) => [await h.call('GET', '/api/setup/status')]],
  ['setup-admin-refused-when-users-exist', async (h) => [await h.call('POST', '/api/setup/admin', { body: { username: 'zz_w7_setup', displayName: 'ZZ Setup', password: 'secret1' } })]],
  ['setup-admin-validation', async (h) => [await h.call('POST', '/api/setup/admin', { body: { username: 'ab', displayName: '', password: '123' } })]],
  ['login-validation', async (h) => [
    await h.call('POST', '/api/auth/login', { body: login('', '') }),
    await h.call('POST', '/api/auth/login', { body: login('  ', 'x') }),
    await h.call('POST', '/api/auth/login', { body: { username: 'zz_w7_plain' } }),
  ]],
  ['login-unknown-user', async (h) => [await wrong(h, 'zz_w7_nobody'), await wrong(h, '  ZZ_W7_NOBODY  ')]],
  ['login-wrong-password', async (h) => [await wrong(h, 'zz_w7_plain'), await wrong(h, 'ZZ_W7_PLAIN')]],
  ['login-ok-session', async (h) => [await ok(h, 'zz_w7_plain', 'plain-session')]],
  ['login-ok-remember', async (h) => [await ok(h, 'ZZ_W7_Plain  ', 'plain-remember', { rememberMe: true })]],
  ['login-ok-clears-failures', async (h) => [await ok(h, 'zz_w7_plain', 'plain-again')]],
  ['login-disabled-blocked-otp-look-alike-unknown', async (h) => [await ok(h, 'zz_w7_disabled'), await ok(h, 'zz_w7_blocked'), await ok(h, 'zz_w7_otp')]],
  ['me-with-each-cookie', async (h) => [
    await h.call('GET', '/api/auth/me', { as: 'plain-session' }), await h.call('GET', '/api/auth/me', { as: 'plain-remember' }),
  ]],
  ['me-without-or-with-bad-cookie', async (h) => [
    await h.call('GET', '/api/auth/me'),
    await h.call('GET', '/api/auth/me', { cookie: 'DarEltahfeez.Admin=garbage' }),
    await h.call('GET', '/api/auth/me', { cookie: `DarEltahfeez.Admin=${tampered(h.jar.get('plain-session').split('=')[1])}` }),
  ]],
  ['permissions-reach-an-admin-route', async (h) => {
    const cross = await ok(h, 'zz_w7_cross', 'cross');
    return [cross, await h.call('GET', '/api/admin/users', { as: 'cross' })];
  }],
  ['lockout-after-five-failures', async (h) => {
    const out = [];
    for (let i = 0; i < 6; i++) out.push(await wrong(h, 'zz_w7_lock'));
    out.push(await ok(h, 'zz_w7_lock'), await wrong(h, 'zz_w7_lock'));
    return out;
  }],
  ['change-password-refusals', async (h) => {
    await ok(h, 'zz_w7_changer', 'changer');
    await ok(h, 'zz_w7_nopw', 'nopw');
    const change = (body, as) => h.call('POST', '/api/auth/change-password', { body, as });
    return [
      await change({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }),
      await change({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, 'nopw'),
      await change({ currentPassword: '', newPassword: NEW_PASSWORD }, 'changer'),
      await change({ currentPassword: PASSWORD, newPassword: '12345' }, 'changer'),
      await change({ currentPassword: PASSWORD, newPassword: 'x'.repeat(201) }, 'changer'),
      await change({ currentPassword: 'wrong', newPassword: NEW_PASSWORD }, 'changer'),
      await change({ currentPassword: PASSWORD, newPassword: PASSWORD }, 'changer'),
    ];
  }],
  ['change-password-success-ends-the-cookie', async (h) => {
    const changed = await h.call('POST', '/api/auth/change-password', { body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, as: 'changer' });
    return [changed, await h.call('GET', '/api/auth/me', { as: 'changer' }), await wrong(h, 'zz_w7_changer'), await h.call('POST', '/api/auth/login', { body: login('zz_w7_changer', NEW_PASSWORD), keep: 'changer2' })];
  }],
  ['logout-ends-every-cookie-of-the-account', async (h) => {
    await ok(h, 'zz_w7_logout', 'logout-a');
    await ok(h, 'zz_w7_logout', 'logout-b');
    return [
      await h.call('POST', '/api/auth/logout'),
      await h.call('POST', '/api/auth/logout', { as: 'logout-a' }),
      await h.call('GET', '/api/auth/me', { as: 'logout-a' }),
      await h.call('GET', '/api/auth/me', { as: 'logout-b' }),
    ];
  }],
];
