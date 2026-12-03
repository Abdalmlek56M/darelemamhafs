#!/usr/bin/env node
// Wave 7b: backups (list, create with pg_dump, download), the data export and the admin notification centre, all answered by the NEW host.
// A scoped and a full backup are created, downloaded, checked as real PostgreSQL archives (pg_restore --list, the schema of the restored
// archive names the school tables) and listed; the export keeps its refusals; notifications are read, read-all and resolved.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertSafeTargets, createUser, login, psql, q, request, requireEnv, setupAdmin } from '../../lib/index.mjs';

const CONN = process.env.DAR_TEST_DATABASE || '';
const NEW = process.env.Q6_NEW_URL || '';
const PASS = process.env.Q6_PASSWORD || 'Q6-StrongPass!';
requireEnv(['DAR_TEST_DATABASE', 'Q6_NEW_URL', 'Q6_SETUP_TOKEN'], 'BX_FAIL');
assertSafeTargets({ db: CONN, urls: [NEW], requireDb: true, label: 'BX_FAIL' });

let cases = 0;
const eq = (actual, expected, message) => { cases++; if (actual !== expected) throw new Error(`${message}: got ${actual}, wanted ${expected}`); };
const ok = (condition, message) => { cases++; if (!condition) throw new Error(message); };
const sql = (text) => psql(CONN, text);

await setupAdmin(NEW, process.env.Q6_SETUP_TOKEN, { username: 'bx_admin', password: PASS, displayName: 'BX Admin' });
const admin = await login(NEW, 'bx_admin', PASS);
await createUser(NEW, admin, 'bx_limited', ['dashboard.read', 'users.manage'], { password: PASS });
const limited = await login(NEW, 'bx_limited', PASS);
const call = (cookie, method, path, body) => request(NEW, cookie, method, path, body, { origin: NEW });

// --- refusals
eq((await call(null, 'GET', '/api/admin/backups')).status, 401, 'anonymous backups list');
eq((await call(limited, 'GET', '/api/admin/backups')).status, 403, 'no backup.manage list');
eq((await call(limited, 'POST', '/api/admin/backups', { scopes: ['all'] })).status, 403, 'no backup.manage create');
eq((await call(limited, 'GET', '/api/admin/export')).status, 403, 'no exports.manage export');
const bad = await call(admin, 'POST', '/api/admin/backups', { scopes: ['nope'] });
eq(bad.status, 400, 'bad scope status');
ok(bad.json?.errors?.scopes?.[0]?.includes('نطاق النسخة الاحتياطية غير صالح'), 'bad scope message');
eq((await call(admin, 'GET', '/api/admin/backups/ffffffff-0000-4000-8000-0000000000ff/download')).status, 404, 'unknown backup id');

// --- create, download, verify (scoped, then full)
const workDir = mkdtempSync(join(tmpdir(), 'bx-'));
try {
  for (const scopes of [['students'], ['all']]) {
    const created = await call(admin, 'POST', '/api/admin/backups', { scopes });
    eq(created.status, 200, `create ${scopes} ${created.text.slice(0, 200)}`);
    const body = created.json;
    ok(body.id && /^DarEltahfeez_.*\.backup$/.test(body.fileName) && body.sizeBytes > 128, `created shape ${created.text.slice(0, 200)}`);
    eq(body.scopeCodes, scopes[0] === 'all' ? 'all' : scopes[0], 'scope label');
    const response = await fetch(`${NEW}/api/admin/backups/${body.id}/download`, { headers: { cookie: admin } });
    eq(response.status, 200, 'download status');
    ok((response.headers.get('content-disposition') || '').toLowerCase().includes('attachment'), 'download disposition');
    const bytes = Buffer.from(await response.arrayBuffer());
    eq(bytes.length, body.sizeBytes, 'downloaded size equals the recorded size');
    eq(bytes.subarray(0, 5).toString('latin1'), 'PGDMP', 'a PostgreSQL custom archive');
    const file = join(workDir, body.fileName);
    writeFileSync(file, bytes);
    const list = spawnSync('pg_restore', ['--list', file], { encoding: 'utf8' });
    eq(list.status, 0, `pg_restore --list ${list.stderr}`);
    if (scopes[0] === 'all') {
      const schema = spawnSync('pg_restore', ['--schema-only', '-f', '-', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      eq(schema.status, 0, 'pg_restore --schema-only');
      ok(/CREATE TABLE public\.students\b/.test(schema.stdout) && /CREATE TABLE public\.payments\b/.test(schema.stdout), 'the full archive restores the school tables');
    }
    eq(sql(`SELECT count(*) FROM audit_log WHERE action_code='backup.created' AND entity_id=${q(body.id)};`), '1', 'one backup.created audit row');
    const audit = JSON.parse(sql(`SELECT after_data FROM audit_log WHERE action_code='backup.created' AND entity_id=${q(body.id)};`));
    eq(audit.FileName, body.fileName, 'backup audit file name');
    eq(audit.SizeBytes, body.sizeBytes, 'backup audit byte size');
    eq(audit.ScopeCodes, body.scopeCodes, 'backup audit scope');
  }
  const listed = await call(admin, 'GET', '/api/admin/backups');
  eq(listed.status, 200, 'list status');
  ok(Array.isArray(listed.json) && listed.json.length >= 2 && listed.json[0].status === 'completed' && listed.json[0].createdByName === 'BX Admin', 'list rows');
  eq((await call(admin, 'GET', '/api/admin/backups?page=1&pageSize=1')).json.length, 1, 'paged list');
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

// --- export
const exported = await call(admin, 'GET', '/api/admin/export?scopes=students,teachers');
eq(exported.status, 200, 'export status');
ok(exported.json.schoolName && exported.json.scope === 'students,teachers' && Array.isArray(exported.json.sections.students) && Array.isArray(exported.json.sections.teachers), 'export shape');
ok(!('password_hash' in (exported.json.sections.app_users?.[0] ?? {})), 'no password hash in the export');
eq((await call(admin, 'GET', '/api/admin/export?scopes=nope')).status, 400, 'export bad scope');
eq((await call(admin, 'GET', '/api/admin/export?entityId=ffffffff-0000-4000-8000-0000000000ff')).json?.message, 'حدد نوع السجل عند تصدير سجل بعينه.', 'export id without type');
eq((await call(admin, 'GET', '/api/admin/export?entityType=robot')).json?.message, 'نوع التصدير التفصيلي غير مدعوم.', 'export bad entity type');
const all = await call(admin, 'GET', '/api/admin/export');
eq(all.status, 200, 'export all');
ok(!JSON.stringify(all.json.sections.app_users).includes('$'), 'no hash in app_users section');

// --- notifications
const user = sql(`SELECT id FROM app_users WHERE username='bx_admin';`);
const note = (key, category, status = 'open') => sql(`INSERT INTO notifications(role_scope,category,status,severity,title,body,dedupe_key) VALUES ('admin','${category}','${status}','info','BX ${key}','body ${key}','bx-${key}') RETURNING id;`).split('\n')[0];
const n1 = note('one', 'system'), n2 = note('two', 'attendance'), nPay = note('pay', 'payment'), nDone = note('done', 'system', 'resolved');
let list = await call(admin, 'GET', '/api/admin/notifications');
eq(list.status, 200, 'notifications list');
ok(list.json.counts.open >= 3 && list.json.counts.resolved >= 1 && list.json.notifications.some((n) => n.id === n1), 'notifications counts and rows');
eq((await call(admin, 'GET', '/api/admin/notifications?status=bogus')).status, 400, 'bad status filter');
eq((await call(admin, 'POST', `/api/admin/notifications/${n1}/read`)).json?.read, true, 'mark read');
eq((await call(admin, 'POST', '/api/admin/notifications/ffffffff-0000-4000-8000-0000000000ff/read')).status, 404, 'read unknown');
eq((await call(limited, 'GET', '/api/admin/notifications')).status, 200, 'dashboard.read lists');
eq((await call(admin, 'POST', `/api/admin/notifications/${n2}/resolve`, { note: '  ' })).status, 400, 'resolve needs a note');
eq((await call(limited, 'POST', `/api/admin/notifications/${n2}/resolve`, { note: 'x' })).status, 200, 'users.manage may resolve');
const again = await call(admin, 'POST', `/api/admin/notifications/${n2}/resolve`, { note: 'again' });
eq(again.json?.alreadyResolved, true, 'resolve again');
eq((await call(admin, 'POST', `/api/admin/notifications/${nPay}/resolve`, { note: 'x' })).status, 409, 'payment notifications close themselves');
ok(Number((await call(admin, 'POST', '/api/admin/notifications/read-all')).json?.read) >= 1, 'read-all counts');
eq(sql(`SELECT count(*) FROM audit_log WHERE action_code='notification.resolve' AND entity_id=${q(n2)};`), '1', 'one notification.resolve audit row');
eq(sql(`SELECT resolution_note FROM notifications WHERE id=${q(n2)};`), 'x', 'the resolution note is stored trimmed');
void user; void nDone;
console.log(JSON.stringify({ suite: 'new-backup-export', ok: true, cases }));
