// Signed-in end-to-end smoke for the routes the new host answers (Waves 1-6). Reusable on staging and, with a ZZ account,
// on production. Reads only unless SMOKE_WRITES=1 (then it creates ZZ-TEST rows through the write flow and prints their ids).
//   SMOKE_BASE_URL   origin to test (required, nothing is built in)
//   SMOKE_USERNAME / SMOKE_PASSWORD   a ZZ account holding the admin permissions (never printed, never stored)
//   SMOKE_EXPECT_ROUTE   new | legacy | any (default any): the X-Dar-Route header the nginx switch adds
//   SMOKE_WRITES=1   also run write-flow.mjs, write-flow-attendance.mjs and write-flow-finance.mjs and write-flow-media.mjs
//   SMOKE_REQUEST_ID   (with SMOKE_WRITES) the id of a pending ZZ attendance request: it is edited, rejected and trashed
// Exit code 0 when every check passed, 1 otherwise.
import { FOLLOW, PUBLIC, READS, SWITCHED_PREFIXES } from './routes.mjs';
import { runWriteFlow } from './write-flow.mjs';
import { runAttendanceFlow } from './write-flow-attendance.mjs';
import { runFinanceFlow } from './write-flow-finance.mjs';
import { runMediaFlow } from './write-flow-media.mjs';

const BASE = (process.env.SMOKE_BASE_URL ?? '').replace(/\/$/, '');
const USER = process.env.SMOKE_USERNAME ?? '';
const PASS = process.env.SMOKE_PASSWORD ?? '';
const EXPECT = process.env.SMOKE_EXPECT_ROUTE ?? 'any';
const WRITES = process.env.SMOKE_WRITES === '1';
if (!BASE || !USER || !PASS) { console.error('SMOKE_BASE_URL, SMOKE_USERNAME and SMOKE_PASSWORD are required'); process.exit(2); }

const month = new Date().toISOString().slice(0, 7);
const results = [];
const step = (ok, name, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${!ok && detail ? ' | ' + detail : ''}`); };
let cookies = '';

async function call(method, path, body, withCookies = true, headers = {}) {
  const response = await fetch(BASE + path, {
    method, redirect: 'manual',
    headers: { ...(body === undefined || body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(withCookies && cookies ? { cookie: cookies } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let json = text;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, route: response.headers.get('x-dar-route') ?? undefined, body: json, setCookie: response.headers.getSetCookie?.() ?? [] };
}

async function signIn() {
  const jar = new Map();
  for (const path of ['/api/v1/auth/password', '/api/auth/login']) {
    const r = await call('POST', path, { username: USER, password: PASS, rememberMe: false }, false);
    if (r.status !== 200) return false;
    for (const line of r.setCookie) jar.set(line.split('=')[0], line.split(';')[0]);
  }
  cookies = [...jar.values()].join('; ');
  return jar.size > 0;
}

const rowsOf = (body) => (Array.isArray(body) ? body : body?.items ?? body?.rows ?? []);
const routeOk = (path, r) => EXPECT === 'any' || !SWITCHED_PREFIXES.some((p) => path.startsWith(p)) || r.route === EXPECT;

for (const path of PUBLIC) step((await call('GET', path, undefined, false)).status === 200, `GET ${path} answers without signing in`);
step((await call('GET', '/api/students', undefined, false)).status === 401, 'an anonymous GET /api/students is 401');
if (!(await signIn())) { step(false, 'sign in with the smoke account'); process.exit(1); }
step(true, 'sign in with the smoke account');

const firstId = new Map();
for (const template of READS) {
  const path = template.replace('{month}', month);
  const r = await call('GET', path);
  step(r.status === 200 && routeOk(path, r) && typeof r.body !== 'string', `GET ${template} 200${EXPECT === 'any' ? '' : ` via ${EXPECT}`}`, `${r.status} route=${r.route ?? 'none'}`);
  const id = rowsOf(r.body)[0]?.id;
  if (id) firstId.set(template, id);
}
for (const { from, path: template } of FOLLOW) {
  const id = firstId.get(from);
  if (!id) { console.log(`SKIP: GET ${template} (no row in ${from})`); continue; }
  const path = template.replace('{id}', id);
  const r = await call('GET', path);
  step(r.status === 200 && routeOk(path, r), `GET ${template} 200`, `${r.status} route=${r.route ?? 'none'}`);
}

if (WRITES) {
  const created = await runWriteFlow({ call, step, tag: `ZZ-TEST SMOKE ${Date.now().toString(36)}`, expectNew: EXPECT === 'new' });
  const wave4 = await runAttendanceFlow({ call, step, tag: 'wave4', expectNew: EXPECT === 'new', circleId: created.circleId, requestId: process.env.SMOKE_REQUEST_ID });
  const wave5 = await runFinanceFlow({ call, step, tag: `ZZ-TEST SMOKE W5 ${Date.now().toString(36)}`, expectNew: EXPECT === 'new', circleId: created.circleId });
  const wave6 = await runMediaFlow({ call, step, tag: `ZZ-TEST SMOKE W6 ${Date.now().toString(36)}`, expectNew: EXPECT === 'new', circleId: created.circleId });
  console.log(`CREATED (clean these ZZ rows; money was voided, expenses, the saved report and the disabled ZZ account stay): ${JSON.stringify({ ...created, ...wave4, ...wave5, ...wave6 })}`);
}
const failed = results.filter((ok) => !ok).length;
console.log(`TOTAL ${results.length} FAIL ${failed}`);
process.exit(failed ? 1 : 0);
