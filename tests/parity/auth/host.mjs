// One host as the auth parity run sees it: requests with a per-name cookie jar, the answer reduced to what must match
// (status, body, the shape of every Set-Cookie, Retry-After present or not), and the database rows a step left behind.
// A cookie VALUE is never stored or printed: only its name, flags and lifetime class.
import { psql } from '../../lib/index.mjs';
import { Normalizer } from '../lib/normalize.mjs';

const DAY = 86_400_000;
const LOCKOUT_SECONDS = /^(تم إيقاف محاولات الدخول مؤقتًا\. أعد المحاولة بعد )([1-9]\d?)( ثانية\.)$/;

/** Initial lockout responses can differ by a second when the hosts are checked in sequence. */
export function normalizeInitialLockout(body, status, retryAfter) {
  const match = status === 429 && typeof body?.message === 'string' && body.message.match(LOCKOUT_SECONDS);
  if (!match || match[2] !== retryAfter || Number(retryAfter) > 30) return body;
  return { ...body, message: `${match[1]}<remaining seconds>${match[3]}` };
}

/** `session`, `deleted`, `~30d` or `~8h` for the cookie's Expires / Max-Age, from the clock of the run. */
function lifetime(attributes) {
  const maxAge = attributes.find((a) => a.startsWith('max-age='));
  const expires = attributes.find((a) => a.startsWith('expires='));
  const at = maxAge ? Date.now() + Number(maxAge.slice(8)) * 1000 : expires ? Date.parse(expires.slice(8)) : null;
  if (at === null) return 'session';
  const left = at - Date.now();
  return left < 0 ? 'deleted' : Math.abs(left - 30 * DAY) < DAY / 2 ? '~30d' : Math.abs(left - 8 * 3600_000) < 3600_000 ? '~8h' : `other(${Math.round(left / 3600_000)}h)`;
}

export function cookieShape(setCookie) {
  const [pair, ...rest] = setCookie.split(';').map((part) => part.trim());
  const attributes = rest.map((a) => a.toLowerCase());
  const flags = attributes.filter((a) => ['httponly', 'secure', 'samesite=strict', 'samesite=lax', 'path=/'].includes(a));
  return `${pair.split('=')[0]}; ${flags.sort().join('; ')}; ${lifetime(attributes)}`;
}

export class AuthHost {
  constructor({ name, base, db }) {
    Object.assign(this, { name, base, db, jar: new Map(), seen: new Normalizer() });
  }

  /** Sends one request; `as` names the jar entry sent as the Cookie header, `keep` names the entry a returned session cookie is stored under. */
  async call(method, path, { body, as, keep, cookie, headers = {} } = {}) {
    const sent = cookie ?? (as ? this.jar.get(as) : undefined);
    const response = await fetch(this.base + path, {
      method, redirect: 'manual',
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(sent ? { cookie: sent } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const cookies = response.headers.getSetCookie();
    const live = cookies.find((c) => !/^[^=]+=;/.test(c) && !/expires=Thu, 01 Jan 1970/i.test(c));
    if (keep && live) this.jar.set(keep, live.split(';')[0]);
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* an empty or text body */ }
    return {
      status: response.status,
      body: json === null ? text : this.seen.value(normalizeInitialLockout(json, response.status, response.headers.get('retry-after'))),
      retryAfter: response.headers.has('retry-after'),
      cookies: cookies.map(cookieShape),
    };
  }

  /** Audit rows after `since`, the lock rows and the ZZ accounts' session facts, in a form that does not depend on time or ids. */
  rows(sinceAudit) {
    const q = (sql) => JSON.parse(psql(this.db, `SELECT coalesce(json_agg(t), '[]') FROM (${sql}) t`));
    const audit = q(`SELECT action_code, entity_type, entity_id, actor_user_id, actor_display_name, details, before_data, after_data, request_path, http_method, can_restore FROM audit_log WHERE id > ${sinceAudit} AND (action_code LIKE 'auth.%' OR action_code LIKE 'setup.%') ORDER BY id`);
    const attempts = q(`SELECT username, failed_attempts, locked_until IS NOT NULL AS locked,
      round(extract(epoch FROM (locked_until - last_failed_at)))::int AS lock_seconds
      FROM login_attempts WHERE username LIKE 'zz_w7_%' ORDER BY username`);
    const users = q(`SELECT username, session_version, is_active, is_locked, split_part(password_hash, '$', 1) || '$' || split_part(password_hash, '$', 2) AS hash_format FROM app_users WHERE username LIKE 'zz_w7_%' ORDER BY username`);
    return { audit, attempts, users };
  }

  lastAudit() {
    return Number(psql(this.db, 'SELECT coalesce(max(id), 0) FROM audit_log'));
  }
}
