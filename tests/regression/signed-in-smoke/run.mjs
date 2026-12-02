// Guards the signed-in smoke (tests/smoke): every route it reads or writes is served by the new host in the catalog, it carries
// no origin, account or password of its own, and it refuses to run without them. No server, no database.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FOLLOW, READS } from '../../smoke/routes.mjs';
import { pathPattern } from '../../parity/lib/coverage.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const failures = [];
const fail = (message) => failures.push(message);
const catalog = JSON.parse(readFileSync(join(root, 'docs', 'route-catalog.json'), 'utf8'));
const served = (method, path) => catalog.routes.some((r) => r.host === 'new' && r.method === method && r.path.split('?')[0].split('/').length === path.split('/').length && pathPattern(r.path).test(path));

const ID = 'a0000000-0000-4000-8000-00000000000a';
for (const template of READS) {
  const path = template.split('?')[0];
  if (!served('GET', path)) fail(`the smoke reads ${path} but the new host does not serve GET there`);
}
for (const { from, path } of FOLLOW) {
  if (!READS.includes(from)) fail(`${path} follows ${from}, which is not in READS`);
  if (!served('GET', path.replace('{id}', ID))) fail(`the smoke reads ${path} but the new host does not serve GET there`);
}
const flow = readFileSync(join(root, 'tests', 'smoke', 'write-flow.mjs'), 'utf8');
for (const [, method, raw] of flow.matchAll(/call\('(POST|PATCH)', [`']([^`']+)[`']/g)) {
  const path = raw.replace(/\$\{[^}]+\}/g, ID);
  if (!served(method, path)) fail(`the write flow sends ${method} ${path} but the new host does not serve it`);
}

for (const file of ['signed-in-routes.mjs', 'routes.mjs', 'write-flow.mjs']) {
  const text = readFileSync(join(root, 'tests', 'smoke', file), 'utf8');
  if (/https?:\/\/[^\s'"`]*[a-z0-9]\.[a-z]{2,}/i.test(text.replace(/^\s*\/\/.*$/gm, ''))) fail(`${file} names an origin: it must come from SMOKE_BASE_URL`);
  if (/password\s*[:=]\s*['"`][^'"`]+['"`]/i.test(text)) fail(`${file} contains a password literal`);
}

const run = spawnSync(process.execPath, [join(root, 'tests', 'smoke', 'signed-in-routes.mjs')], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
if (run.status !== 2 || !/required/.test(run.stderr)) fail(`the smoke must exit 2 when its settings are missing (got ${run.status})`);

if (failures.length) { for (const f of failures) console.error(`FAIL ${f}`); process.exit(1); }
console.log('signed-in-smoke PASS');
