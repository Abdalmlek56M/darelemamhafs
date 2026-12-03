import { strict as assert } from 'node:assert';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, truncateSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setup, one, q, req, OLD, NEW } from '../request-workflow/common.mjs';

// Wave 6 media: the legacy API and the new API share one media root. A file written by one host must be read, byte for byte, by the
// other; the lazy BYTEA-to-file migration must write the same file and the same row update on both hosts, never change the old bytes,
// and be safe to repeat; an upload that is refused by one host is refused identically by the other.
// Env: the shared q6 variables of tests/run-regression.sh; Q6_MEDIA_ROOT is the Media__RootPath of BOTH apps.
const root = resolve(process.env.Q6_MEDIA_ROOT || '');
assert.ok(root && existsSync(root), 'Q6_MEDIA_ROOT must be the media root shared by both apps');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const png = (tag) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`${tag}-${randomUUID()}`)]);
const fileOf = (path) => join(root, ...path.split('/'));
const json = (sql) => JSON.parse(one(sql));
const cases = [];
const pass = (name) => cases.push(name);
const hosts = [['legacy', OLD], ['new', NEW]];
const c = await setup();
one('INSERT INTO school_settings(id) VALUES (1) ON CONFLICT (id) DO NOTHING;');

async function fresh() {
  const student = randomUUID(), enrollment = randomUUID(), charge = randomUUID();
  one(`INSERT INTO students(id,student_code,full_name,status,joined_on) VALUES (${q(student)},'MX-${student.slice(0, 8)}','Media Student','active',DATE '2026-01-01');`);
  one(`INSERT INTO circle_enrollments(id,student_id,circle_id,starts_on,agreed_monthly_fee,status) VALUES (${q(enrollment)},${q(student)},${q(c.circleId)},DATE '2026-01-01',100,'active');`);
  one(`INSERT INTO monthly_charges(id,enrollment_id,billing_month,amount_due) VALUES (${q(charge)},${q(enrollment)},DATE '2027-01-01',1000);`);
  return charge;
}

async function upload(base, charge, bytes, { type = 'image/png', name = 'receipt.png', amount = '1', extra = {}, multipart = true } = {}) {
  const headers = { cookie: c.admin, origin: base };
  if (!multipart) return fetch(base + '/api/payments/with-receipt', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}' });
  const form = new FormData();
  if (charge) form.append('monthlyChargeId', charge);
  form.append('amount', amount);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  if (bytes) form.append('receipt', new Blob([bytes], { type }), name);
  return fetch(base + '/api/payments/with-receipt', { method: 'POST', headers, body: form });
}

const download = async (base, id, suffix = '') => {
  const r = await fetch(`${base}/api/payments/${id}/receipt${suffix}`, { headers: { cookie: c.admin } });
  const body = Buffer.from(await r.arrayBuffer());
  const h = (n) => r.headers.get(n);
  return { status: r.status, body, head: [h('content-type'), h('content-disposition'), h('cache-control'), h('x-content-type-options')] };
};
const row = (id) => json(`SELECT jsonb_build_object('path',receipt_file_path,'size',receipt_size_bytes,'type',receipt_content_type,'name',receipt_file_name,'legacy',receipt_data IS NOT NULL,'legacyHash',encode(sha256(receipt_data),'hex'))::text FROM payments WHERE id=${q(id)};`);

// 1. A receipt uploaded to one host is the same file, row and bytes for the other host.
for (const [writerName, writer] of hosts) {
  const bytes = png('receipt-' + writerName);
  const res = await upload(writer, await fresh(), bytes, { extra: { method: 'cash', reference: 'MX' } });
  assert.equal(res.status, 201, `${writerName} upload -> ${res.status}`);
  const id = (await res.json()).id;
  const r = row(id);
  assert.equal(r.path, `receipts/${sha(bytes).slice(0, 2)}/${sha(bytes)}.png`);
  assert.equal(Number(r.size), bytes.length);
  assert.equal(r.legacy, false, 'a new upload never writes the old BYTEA column');
  assert.ok(readFileSync(fileOf(r.path)).equals(bytes), 'file differs from the upload');
  const [a, b] = [await download(OLD, id), await download(NEW, id)];
  assert.equal(a.status, 200); assert.deepEqual(a.head, b.head); assert.ok(a.body.equals(bytes) && b.body.equals(bytes), 'bytes differ between hosts');
  const [da, db] = [await download(OLD, id, '?download=true'), await download(NEW, id, '?download=true')];
  assert.deepEqual(da.head, db.head); assert.match(da.head[1], /^attachment;/);
  pass(`receipt uploaded to ${writerName} is read identically by both hosts`);
}

// 2. The same upload on both hosts: same path, same row (apart from ids), same answer shape.
const same = png('same-bytes');
const answers = [];
for (const [, host] of hosts) {
  const res = await upload(host, await fresh(), same, { name: 'same.png', extra: { method: 'cash', note: 'n' } });
  const body = await res.json();
  answers.push({ status: res.status, keys: Object.keys(body), row: { ...row(body.id) }, hasReceipt: body.hasReceipt, note: body.note, amount: body.amount });
}
assert.deepEqual(answers[0], answers[1], 'the two hosts answered or stored differently');
pass('same upload gives the same answer and the same row on both hosts');

// 3. Lazy BYTEA-to-file migration: same file and same update on both hosts, old bytes untouched, repeat is a no-op, damaged file repaired.
const old = png('legacy-bytes');
const legacyRows = {};
for (const [name, host] of hosts) {
  const charge = await fresh(), id = randomUUID();
  one(`INSERT INTO payments(id,monthly_charge_id,amount,paid_at,receipt_file_name,receipt_content_type,receipt_data,receipt_uploaded_at) VALUES (${q(id)},${q(charge)},1,now()-INTERVAL '2 hours','legacy.png','image/png',decode(${q(old.toString('base64'))},'base64'),now()-INTERVAL '2 hours');`);
  const before = row(id);
  assert.equal(before.path, null); assert.equal(before.legacyHash, sha(old), 'the old bytes were not seeded');
  const first = await download(host, id);
  assert.ok(first.body.equals(old), `${name}: first download differs from the old bytes`);
  const after = row(id);
  assert.equal(after.legacyHash, before.legacyHash, `${name}: migration changed the old bytes`);
  assert.equal(sha(readFileSync(fileOf(after.path))), sha(old), `${name}: written file does not hash to the old bytes`);
  assert.ok((await download(host, id)).body.equals(old));
  assert.deepEqual(row(id), after, `${name}: a second download changed the row`);
  legacyRows[name] = { id, after };
}
assert.deepEqual({ ...legacyRows.legacy.after }, { ...legacyRows.new.after }, 'the migration wrote different rows on the two hosts');
for (const [name, host] of hosts) {
  const { id, after } = legacyRows[name];
  unlinkSync(fileOf(after.path));
  assert.ok((await download(host, id)).body.equals(old), `${name}: deleted file was not written again`);
  truncateSync(fileOf(after.path), 7);
  assert.ok((await download(host === OLD ? NEW : OLD, id)).body.equals(old), `${name}: damaged file was served or not repaired`);
  assert.equal(sha(readFileSync(fileOf(after.path))), sha(old), `${name}: repaired file does not hash to the old bytes`);
}
pass('lazy migration: same file and row on both hosts, old bytes untouched, repeat is a no-op, deleted and damaged files are repaired');

// 4. Logo and avatar written by one host are read by the other, byte for byte (branding data URL and avatar bytes).
for (const [writerName, writer] of hosts) {
  const logo = png('logo-' + writerName), dataUrl = 'data:image/png;base64,' + logo.toString('base64');
  const put = await fetch(writer + '/api/admin/settings', { method: 'PUT', headers: { cookie: c.admin, origin: writer, 'content-type': 'application/json' },
    body: JSON.stringify({ brandName: 'MX Brand', logoDataUrl: dataUrl, clearLogo: false, facebookUrl: '', tiktokUrl: '', whatsappUrl: '', trashRetentionDays: 30 }) });
  assert.equal(put.status, 200, `${writerName} settings PUT -> ${put.status}`);
  for (const [, reader] of hosts) {
    const branding = await (await fetch(reader + '/api/branding')).json();
    assert.equal(branding.logoDataUrl, dataUrl, 'logo differs');
    const admin = await (await fetch(reader + '/api/admin/settings', { headers: { cookie: c.admin } })).json();
    assert.equal(admin.logoDataUrl, dataUrl);
  }
  const avatar = png('avatar-' + writerName);
  const saved = await fetch(writer + '/api/auth/profile/avatar', { method: 'PUT', headers: { cookie: c.admin, origin: writer, 'content-type': 'application/json' },
    body: JSON.stringify({ dataUrl: 'data:image/png;base64,' + avatar.toString('base64') }) });
  assert.equal(saved.status, 200);
  for (const [, reader] of hosts) {
    const got = await fetch(reader + '/api/auth/profile/avatar', { headers: { cookie: c.admin } });
    assert.ok(Buffer.from(await got.arrayBuffer()).equals(avatar), 'avatar differs');
  }
  pass(`logo and avatar written by ${writerName} read identically by both hosts`);
}
const legacyLogo = png('legacy-logo');
one(`UPDATE school_settings SET logo_file_path=NULL,logo_size_bytes=NULL,logo_content_type='image/png',logo_data=decode(${q(legacyLogo.toString('base64'))},'base64') WHERE id=1;`);
const logoRows = [];
for (const [, host] of hosts) {
  one("UPDATE school_settings SET logo_file_path=NULL,logo_size_bytes=NULL WHERE id=1;");
  const text = await (await fetch(host + '/api/branding')).json();
  assert.equal(text.logoDataUrl, 'data:image/png;base64,' + legacyLogo.toString('base64'));
  logoRows.push(json("SELECT jsonb_build_object('path',logo_file_path,'size',logo_size_bytes,'hash',encode(sha256(logo_data),'hex'))::text FROM school_settings WHERE id=1;"));
}
assert.deepEqual(logoRows[0], logoRows[1]); assert.equal(logoRows[0].hash, sha(legacyLogo));
pass('legacy BYTEA logo migrates to the same file and row on both hosts');

// 5. Upload fuzz: every refused upload is refused with the same status and body by both hosts, and no file lands outside the root.
const oversize = Buffer.concat([png('big'), Buffer.alloc(8 * 1024 * 1024)]);
const fuzz = [
  ['no file', null, {}], ['empty file', Buffer.alloc(0), {}], ['svg', Buffer.from('<svg/>'), { type: 'image/svg+xml', name: 'a.svg' }],
  ['html as png', Buffer.from('<html><script>alert(1)</script></html>'), {}], ['jpeg declared png', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), {}],
  ['gif', Buffer.from('GIF89a....'), { type: 'image/gif', name: 'a.gif' }], ['oversize', oversize, {}], ['traversal name', png('t'), { name: '../../../evil.png' }],
  ['unicode name', png('u'), { name: 'إيصال ١.png' }], ['bad amount', png('a'), { amount: 'abc' }], ['zero amount', png('z'), { amount: '0' }],
  ['over balance', png('o'), { amount: '999999' }], ['long reference', png('r'), { extra: { reference: 'r'.repeat(121) } }],
  ['long note', png('n'), { extra: { note: 'n'.repeat(5001) } }], ['not multipart', null, { multipart: false }], ['no charge', png('c'), { noCharge: true }],
];
for (const [label, bytes, opts] of fuzz) {
  const out = [];
  for (const [, host] of hosts) {
    const charge = opts.noCharge ? null : await fresh();
    const res = await upload(host, charge, bytes, opts);
    const text = (await res.text()).replaceAll(charge ?? 'x', '<charge>');
    out.push({ status: res.status, text: res.status === 201 ? '<created>' : text });
  }
  assert.deepEqual(out[0], out[1], `fuzz "${label}": the hosts answered differently`);
  assert.ok(out[0].status < 500 || label === 'oversize', `fuzz "${label}" gave ${out[0].status}`);
}
const evil = one("SELECT count(*) FROM payments WHERE receipt_file_name='evil.png';");
assert.equal(evil, '2', 'a traversal file name must be reduced to its last segment (stored as display name only)');
assert.ok(!existsSync(join(root, '..', 'evil.png')), 'a file escaped the media root');
pass(`upload fuzz: ${fuzz.length} hostile uploads answered identically by both hosts`);

// 6. The media maintenance pair answers alike.
const status = [];
for (const [, host] of hosts) status.push(await (await fetch(host + '/api/admin/media/status', { headers: { cookie: c.admin } })).json());
assert.deepEqual(Object.keys(status[0]), Object.keys(status[1])); assert.equal(status[0].rootPath, status[1].rootPath);
const dry = [];
for (const [, host] of hosts) dry.push(Object.keys(await (await fetch(host + '/api/admin/media/backfill?dryRun=true', { method: 'POST', headers: { cookie: c.admin, origin: host } })).json()));
assert.deepEqual(dry[0], dry[1]);
pass('media status and backfill answer alike');

console.log(JSON.stringify({ suite: 'media-cross-host', ok: true, cases: cases.length }));
