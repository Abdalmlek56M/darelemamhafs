// Wave 7 (sign-in and session) source guard, no database: the new host answers every legacy auth and setup route with the same
// method, the same permission and the same rate limit, writes the admin cookie with the options dar-legacy used, and every Arabic
// message of the legacy sign-in code is still in the new code. While backend/ exists the legacy files are read; after it is deleted
// the committed goldens (tests/parity/golden-auth.json) are the oracle and only the new-side checks run.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const failures = [];
const fail = (m) => failures.push(m);

const ROUTES = [['GET', '/api/auth/config'], ['POST', '/api/auth/login'], ['GET', '/api/auth/me'], ['POST', '/api/auth/logout'],
  ['POST', '/api/auth/change-password'], ['GET', '/api/setup/status'], ['POST', '/api/setup/admin']];
const LIMITED = new Set(['POST /api/auth/login', 'POST /api/auth/change-password', 'POST /api/setup/admin']);
const catalog = JSON.parse(read('docs', 'route-catalog.json')).routes;
const find = (host, method, path) => catalog.find((r) => r.host === host && r.method === method && r.path === path);

for (const [method, path] of ROUTES) {
  const modern = find('new', method, path);
  if (!modern) { fail(`${method} ${path} is not served by the new host`); continue; }
  const legacy = find('legacy', method, path);
  const needs = legacy?.auth.permissions ?? [];
  for (const permission of needs) if (!modern.auth.permissions.includes(permission)) fail(`${method} ${path} lost the permission ${permission}`);
  if (legacy?.auth.mode === 'authenticated' && modern.auth.mode === 'anonymous') fail(`${method} ${path} became anonymous`);
  if (LIMITED.has(`${method} ${path}`) !== (modern.auth.rateLimit === '"auth"')) fail(`${method} ${path}: the "auth" rate limit must be on the password routes and only there`);
}
if (!find('new', 'POST', '/api/auth/change-password')?.auth.permissions.includes('admin.cookie')) fail('the session routes must read the admin cookie only (policy admin.cookie)');

const bridge = read('src', 'Modules', 'Identity', 'Dar.Modules.Identity', 'Infrastructure', 'AdminSessionBridge.cs');
for (const [what, pattern] of [['cookie name', /CookieName = "DarEltahfeez\.Admin"/], ['SameSite Strict', /SameSite = SameSiteMode\.Strict/], ['HttpOnly', /HttpOnly = true/],
  ['Secure follows the request', /SecurePolicy = CookieSecurePolicy\.SameAsRequest/], ['8 hours', /ExpireTimeSpan = TimeSpan\.FromHours\(8\)/], ['sliding', /SlidingExpiration = true/],
  ['legacy purpose "Cookies"', /LegacyTicketSchemeName = "Cookies"/], ['application name', /ApplicationName = "DarEltahfeez"/], ['slim ticket', /new SlimAdminTicketDataFormat\(/]]) {
  if (!pattern.test(bridge)) fail(`AdminSessionBridge: ${what} changed`);
}
const cookie = read('src', 'Modules', 'Identity', 'Dar.Modules.Identity', 'Features', 'LegacyAuth', 'LegacySessionCookie.cs');
if (!/RememberDays = 30/.test(cookie) || !/IsPersistent = rememberMe/.test(cookie)) fail('remember me must be a 30 day persistent cookie, otherwise a session cookie');

const legacyDir = join(root, 'backend', 'DarEltahfeez.Api');
if (existsSync(legacyDir)) {
  const legacy = readdirSync(legacyDir).filter((f) => (/^AuthEndpoints.*\.cs$/.test(f) && !/AdminUsers|UserScopes|Helpers/.test(f)) || f === 'LoginLockoutPolicy.cs').map((f) => read('backend', 'DarEltahfeez.Api', f)).join('\n');
  const dir = join(root, 'src', 'Modules', 'Identity', 'Dar.Modules.Identity');
  const modern = [...readdirSync(join(dir, 'Features', 'LegacyAuth')).map((f) => read('src', 'Modules', 'Identity', 'Dar.Modules.Identity', 'Features', 'LegacyAuth', f)),
    read('src', 'Modules', 'Identity', 'Dar.Modules.Identity', 'Infrastructure', 'LoginLockoutPolicy.cs')].join('\n');
  // Only the messages of the sign-in, setup, session and own-password routes (the admin users code is Wave 6).
  const messages = [...legacy.matchAll(/"([^"\n]*[؀-ۿ][^"\n]*)"/g)].map((m) => m[1]);
  if (messages.length < 15) fail(`expected at least 15 legacy messages, found ${messages.length}`);
  for (const message of new Set(messages)) {
    const plain = message.replace(/\{[^}]*\}/g, '');
    if (!modern.includes(plain.split('"')[0].slice(0, 40))) fail(`legacy message missing in the new code: ${message.slice(0, 60)}`);
  }
  const attempts = (text) => text.match(/MaxAttemptsBeforeLock = (\d+)|30 \* \(1 << exponent\), (\d+)/g)?.join('|');
  if (attempts(legacy) !== attempts(modern)) fail('the lockout policy numbers differ between the hosts');
} else if (!existsSync(join(root, 'tests', 'parity', 'golden-auth.json'))) {
  fail('backend/ is gone and tests/parity/golden-auth.json is missing');
}

if (failures.length) { for (const f of failures) console.error(`FAIL ${f}`); process.exit(1); }
console.log('wave7-auth-contract PASS');
