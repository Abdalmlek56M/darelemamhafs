// The Wave 1 nginx switch (deploy/nginx/wave1-*.tpl.conf) may only name routes that exist on BOTH hosts
// as GET (so nothing is sent to the new host that it cannot answer), must send only GET there, and the
// render script must fill every placeholder. No server needed.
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
const has = (host, path) => catalog.routes.some((r) => r.host === host && r.method === 'GET' && pathPattern(r.path).test(path) && r.path.split('/').length === path.split('/').length);
// One real-looking path per regex location, so each regex is tested against a route both hosts serve.
const SAMPLES = ['/api/collection-reports/95000000-0000-4000-8000-000000000001', '/api/admin/reset-candidates/payments',
  '/api/students/d0000000-0000-4000-8000-000000000001', '/api/students/d0000000-0000-4000-8000-000000000001/history',
  '/api/teachers/a0000000-0000-4000-8000-000000000001/history', '/api/circles/b0000000-0000-4000-8000-00000000000a/students'];
const routesTpl = read('deploy', 'nginx', 'wave1-routes.tpl.conf');

const locations = [...routesTpl.matchAll(/^location\s+(=\s+|~\s+)("[^"]+"|\S+)/gm)].map((m) => ({ kind: m[1].trim(), spec: m[2].replace(/^"|"$/g, '') }));
if (locations.length < 10) fail(`only ${locations.length} locations found in wave1-routes.tpl.conf`);
for (const { kind, spec } of locations) {
  // A regex location is only the report-by-id route; test it with a sample id.
  const sample = kind === '~' ? SAMPLES.find((s) => new RegExp(spec).test(s)) ?? `(no sample matches ${spec})` : spec;
  if (kind === '~' && !new RegExp(spec).test(sample)) fail(`regex ${spec} does not match its sample route`);
  if (!has('legacy', sample)) fail(`${sample} is not a legacy GET route in the catalog`);
  if (!has('new', sample)) fail(`${sample} is not served by the new host yet (catalog)`);
}

const map = read('deploy', 'nginx', 'wave1-map.tpl.conf');
if (!/GET\s+http:\/\/127\.0\.0\.1:__NEW_PORT__;/.test(map) || !/default\s+http:\/\/127\.0\.0\.1:__LEGACY_PORT__;/.test(map)) fail('the map must send GET to the new host and everything else to legacy');
if (/\b(POST|PUT|PATCH|DELETE)\b\s+http/.test(map)) fail('the map must not route a write method to the new host');

const proxyTpl = read('deploy', 'nginx', 'wave1-proxy.tpl.conf');
if (!/add_header X-Dar-Route \$dar_wave1_route always;/.test(proxyTpl) || !/map \$request_method \$dar_wave1_route/.test(map)) fail('the X-Dar-Route marker header is missing');

const out = mkdtempSync(join(tmpdir(), 'wave1-'));
try {
  const run = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-wave1.sh'), out, '6180', '6181', 'http'], { encoding: 'utf8' });
  if (run.status !== 0) fail(`render-wave1.sh failed: ${run.stderr.trim()}`);
  const files = readdirSync(out);
  if (files.length !== 3) fail(`render wrote ${files.length} files, expected 3`);
  for (const file of files) {
    const text = readFileSync(join(out, file), 'utf8');
    if (/__[A-Z_]+__/.test(text)) fail(`${file} still has an unfilled placeholder`);
  }
  const rendered = readFileSync(join(out, 'dar-wave1-map.conf'), 'utf8');
  if (!/GET\s+http:\/\/127\.0\.0\.1:6181;/.test(rendered) || !/default\s+http:\/\/127\.0\.0\.1:6180;/.test(rendered)) fail('the rendered map does not use the given ports');
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('nginx-wave1-routes PASS');
