// Sends parity requests to one host as one role. Sessions come from the legacy login, which both
// hosts accept (the new host reads the legacy cookie through its bridge scheme, ADR-0006).
import { createUser, login, request, setupAdmin } from '../../lib/index.mjs';
import { pickHeaders } from './normalize.mjs';
import { resolvePath } from './path-placeholders.mjs';
import { ROLES } from './roles.mjs';

/** One request, returned as { status, headers, json, text } with the headers worth comparing. */
export async function exchange(base, cookie, method, path, body, headers = {}) {
  const response = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, headers: pickHeaders(response.headers), json, text: json === null ? text : undefined };
}

export class ParityTarget {
  /** `loginBase` is where sessions are created when this host has no login of its own yet. */
  constructor({ name, base, loginBase = base, password }) {
    this.name = name;
    this.base = base;
    this.loginBase = loginBase;
    this.password = password;
    this.cookies = new Map();
  }

  async cookieFor(role) {
    const { username } = ROLES[role];
    if (!username) return null;
    if (!this.cookies.has(role)) this.cookies.set(role, await login(this.loginBase, username, this.password));
    return this.cookies.get(role);
  }

  /** The id of an account on this host, read once from its own user list (owner session). */
  async userId(username) {
    if (!this.userIds) {
      const listed = await exchange(this.base, await this.cookieFor('owner'), 'GET', '/api/admin/users');
      this.userIds = new Map((listed.json ?? []).map((u) => [u.username, u.id]));
    }
    return this.userIds.get(username) ?? '00000000-0000-0000-0000-000000000000';
  }

  async send(role, c) {
    const path = await resolvePath(c.path, (name) => this.userId(name));
    return exchange(this.base, await this.cookieFor(role), c.method, path, c.body, c.headers);
  }
}

/** The permission codes of a role: 'all', 'all-but-users-manage' or an explicit list. */
export function permissionsFor(spec, everything) {
  if (spec === 'all') return everything;
  if (spec === 'all-but-users-manage') return everything.filter((code) => code !== 'users.manage');
  return spec;
}

/** Creates the role accounts on the legacy host of a disposable database (200/201/409 are all fine). */
export async function seedRoles({ legacyBase, setupToken, password }) {
  const owner = ROLES.owner.username;
  await setupAdmin(legacyBase, setupToken, { username: owner, password, displayName: owner });
  const cookie = await login(legacyBase, owner, password);
  const listed = await request(legacyBase, cookie, 'GET', '/api/admin/permissions');
  const everything = (listed.json ?? []).map((p) => p.code);
  for (const [role, spec] of Object.entries(ROLES)) {
    if (!spec.username || role === 'owner') continue;
    await createUser(legacyBase, cookie, spec.username, permissionsFor(spec.permissions, everything), { password });
  }
  return Object.keys(ROLES);
}
