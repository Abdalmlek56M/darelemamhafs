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
    return this.userIds.get(username);
  }

  /** The id of the open trash item of a record (read fresh every time: items come and go). */
  async trashId(entityId) {
    const listed = await exchange(this.base, await this.cookieFor('owner'), 'GET', '/api/admin/trash');
    return (listed.json ?? []).find((item) => item.entityId === entityId)?.id;
  }

  /** The id of the newest audit row about a record that can still be restored. */
  async auditId(entityId) {
    const listed = await exchange(this.base, await this.cookieFor('owner'), 'GET', '/api/admin/audit-log?limit=2000');
    return (listed.json ?? []).find((row) => row.entityId === entityId && row.canRestore && !row.restoredAt)?.id;
  }

  async send(role, c) {
    const path = await resolvePath(c.path, { user: (n) => this.userId(n), trash: (n) => this.trashId(n), audit: (n) => this.auditId(n) });
    return exchange(this.base, await this.cookieFor(role), c.method, path, c.body, c.headers);
  }

