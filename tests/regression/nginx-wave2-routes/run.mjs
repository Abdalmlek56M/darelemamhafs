// The Wave 2, 3, 4, 5, 6 and 7 nginx switch (deploy/nginx/wave2-*.tpl.conf, wave3-routes.tpl.conf ... wave6-routes.tpl.conf): every location names a route that both hosts serve for every
// method its class sends to the new host, and no method outside the class map reaches the new host. The render script
// must fill every placeholder. No server needed.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathPattern } from '../../parity/lib/coverage.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const failures = [];
const fail = (message) => failures.push(message);

const catalog = JSON.parse(read('docs', 'route-catalog.json'));
const serves = (host, method, path) => catalog.routes.some((r) => r.host === host && r.method === method && pathPattern(r.path).test(path) && r.path.split('/').length === path.split('/').length);
const ID = (n) => `${n}0000000-0000-4000-8000-00000000000a`;
const SAMPLES = ['/api/students/' + ID('d'), '/api/students/' + ID('d') + '/status', '/api/students/' + ID('d') + '/notes',
  '/api/teachers/' + ID('a'), '/api/teachers/' + ID('a') + '/notes', '/api/circles/' + ID('b'),
  '/api/circles/' + ID('b') + '/with-schedule', '/api/schedule-slots/' + ID('c'),
  '/api/enrollments/' + ID('e') + '/pause', '/api/enrollments/' + ID('e') + '/resume', '/api/enrollments/' + ID('e') + '/end',
  '/api/teacher-attendance/' + ID('9') + '/duration', '/api/admin/requests/' + ID('5'),
  ...['review', 'delete', 'reopen'].map((a) => '/api/admin/requests/' + ID('5') + '/' + a),
  '/api/charges/' + ID('f'), '/api/charges/' + ID('f') + '/void', '/api/payments/' + ID('9') + '/void',
  '/api/operating-expenses/' + ID('9'), '/api/advertising-expenses/' + ID('9'),
  '/api/admin/users/' + ID('a'), '/api/admin/users/' + ID('a') + '/access', '/api/admin/trash/' + ID('a'), '/api/admin/trash/' + ID('a') + '/restore',
  '/api/admin/audit-log/123/restore-before', '/api/payments/' + ID('9') + '/receipt',
  '/api/admin/backups/' + ID('a') + '/download', '/api/admin/notifications/' + ID('a') + '/read', '/api/admin/notifications/' + ID('a') + '/resolve'];

const map = read('deploy', 'nginx', 'wave2-map.tpl.conf');
const sends = new Map();
for (const [, cls, method] of map.matchAll(/"(\w+):(\w+)"\s+http:\/\/127\.0\.0\.1:__NEW_PORT__;/g)) sends.set(cls, [...(sends.get(cls) ?? []), method]);
const LETTERS = { GP: ['GET', 'POST'], P: ['POST'], GU: ['GET', 'PUT'], U: ['PUT'], T: ['PATCH'], G: ['GET'], D: ['DELETE'], UD: ['PUT', 'DELETE'] };
for (const [cls, methods] of Object.entries(LETTERS)) {
  if (JSON.stringify([...(sends.get(cls) ?? [])].sort()) !== JSON.stringify([...methods].sort())) fail(`class ${cls} must send exactly ${methods.join(', ')} to the new host`);
}
if (!/default\s+http:\/\/127\.0\.0\.1:__LEGACY_PORT__;/.test(map)) fail('everything else must go to the legacy host');
if (/DELETE|GET/.test(read('deploy', 'nginx', 'wave3-routes.tpl.conf').replace(/^#.*$/gm, ''))) fail('wave 3 sends POST and PATCH only');
// DELETE reaches the new host only through the classes D and UD.
for (const [cls, methods] of sends) if (methods.includes('DELETE') && !['D', 'UD'].includes(cls)) fail(`class ${cls} must not send DELETE to the new host`);

const routes = [read('deploy', 'nginx', 'wave2-routes.tpl.conf'), read('deploy', 'nginx', 'wave3-routes.tpl.conf'), read('deploy', 'nginx', 'wave4-routes.tpl.conf'), read('deploy', 'nginx', 'wave5-routes.tpl.conf'), read('deploy', 'nginx', 'wave6-routes.tpl.conf'), read('deploy', 'nginx', 'wave7-routes.tpl.conf')].join('\n');
const locations = [...routes.matchAll(/^location\s+(=\s+|~\s+)("[^"]+"|\S+)\s*\{\s*set \$dar_class (\w+);/gm)].map((m) => ({ kind: m[1].trim(), spec: m[2].replace(/^"|"$/g, ''), cls: m[3] }));
if (locations.length < 59) fail(`only ${locations.length} locations found in the wave2 to wave7 route templates`);
for (const { kind, spec, cls } of locations) {
  const samples = kind === '~' ? SAMPLES.filter((s) => new RegExp(spec).test(s)) : [spec];
  if (!samples.length) { fail(`regex ${spec} has no sample route`); continue; }
  if (!LETTERS[cls]) fail(`${spec}: unknown class ${cls}`);
  for (const sample of samples) for (const method of LETTERS[cls] ?? []) {
    if (!serves('legacy', method, sample)) fail(`${method} ${sample} is not a legacy route in the catalog`);
    if (!serves('new', method, sample)) fail(`${method} ${sample} is not served by the new host yet (catalog)`);
  }
}
const listed = new Set(locations.map((l) => l.spec));
const wave1 = read('deploy', 'nginx', 'wave1-routes.tpl.conf');
const wave1Specs = new Set([...wave1.matchAll(/^location\s+(?:=|~)\s+("[^"]+"|\S+)/gm)].map((m) => m[1].replace(/^"|"$/g, '')));
for (const spec of listed) if (wave1Specs.has(spec)) fail(`${spec} is in both wave1-routes and wave2-routes`);

// Wave 7 (sign-in and session): exactly the routes of AuthEndpoints, nothing that could hide a legacy-only route, and the production
// vhost is never rendered from this template (it carries no domain or address; production renames its snippets).
const wave7 = read('deploy', 'nginx', 'wave7-routes.tpl.conf').replace(/^#.*$/gm, '');
const wave7Specs = [...wave7.matchAll(/^location\s+=\s+(\S+)/gm)].map((m) => m[1]).sort();
const expected7 = ['/api/admin/backups', '/api/admin/export', '/api/admin/notifications', '/api/admin/notifications/read-all', '/api/auth/change-password', '/api/auth/config', '/api/auth/login', '/api/auth/logout', '/api/auth/me', '/api/setup/admin', '/api/setup/status'];
if (JSON.stringify(wave7Specs) !== JSON.stringify(expected7)) fail(`wave 7 must name exactly (as exact locations) ${expected7.join(', ')}`);
for (const line of wave7.split('\n').filter((l) => l.includes('/api/auth/'))) if (!/limit_req zone=dar_auth burst=10 nodelay;/.test(line)) fail(`wave 7 must repeat the dar_auth limit: ${line.trim().slice(0, 60)}`);
if (/server_name|\d+\.\d+\.\d+\.\d+|https?:\/\//.test(wave7)) fail('wave 7 template must carry no domain, address or URL');

const proxy = read('deploy', 'nginx', 'wave2-proxy.tpl.conf');
if (!/add_header X-Dar-Route \$dar_wave2_route always;/.test(proxy) || !/map "\$dar_class:\$request_method" \$dar_wave2_route/.test(map)) fail('the X-Dar-Route marker header is missing');

if (!/proxy_set_header Host \$http_host;/.test(proxy)) fail('the proxy must keep $http_host (the new host compares Origin with its own Host)');

const out = mkdtempSync(join(tmpdir(), 'wave2-'));
try {
  const run = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave2.sh'), out, '6180', '6181', 'http'], { encoding: 'utf8' });
  if (run.status !== 0) fail(`render-wave2.sh failed: ${run.stderr.trim()}`);
  const run3 = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave3.sh'), out], { encoding: 'utf8' });
  if (run3.status !== 0) fail(`render-wave3.sh failed: ${run3.stderr.trim()}`);
  const run4 = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave4.sh'), out], { encoding: 'utf8' });
  if (run4.status !== 0) fail(`render-wave4.sh failed: ${run4.stderr.trim()}`);
  const run5 = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave5.sh'), out], { encoding: 'utf8' });
  if (run5.status !== 0) fail(`render-wave5.sh failed: ${run5.stderr.trim()}`);
  const run6 = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave6.sh'), out], { encoding: 'utf8' });
  if (run6.status !== 0) fail(`render-wave6.sh failed: ${run6.stderr.trim()}`);
  const run7 = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave7.sh'), out], { encoding: 'utf8' });
  if (run7.status !== 0) fail(`render-wave7.sh failed: ${run7.stderr.trim()}`);
  const files = readdirSync(out);
  if (files.length !== 8) fail(`render wrote ${files.length} files, expected 8`);
  for (const file of files) if (/__[A-Z_]+__/.test(readFileSync(join(out, file), 'utf8'))) fail(`${file} still has an unfilled placeholder`);
  const rendered = readFileSync(join(out, 'dar-wave2-map.conf'), 'utf8');
  if (!/"GP:POST"\s+http:\/\/127\.0\.0\.1:6181;/.test(rendered) || !/default\s+http:\/\/127\.0\.0\.1:6180;/.test(rendered)) fail('the rendered map does not use the given ports');
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (failures.length) { for (const f of failures) console.error(`FAIL ${f}`); process.exit(1); }
console.log('nginx-wave2-routes PASS');
