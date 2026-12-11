// The prepared cutover static hosting (deploy/nginx/cutover-static.tpl.conf): nginx must send the same CSP and the same set of SPA entry routes
// as the legacy host does today, so moving the single-page app to nginx changes no header. While backend/ exists the legacy middleware is the
// oracle; afterwards the golden text below is. Also: no address or domain in the template, and the render fills every placeholder.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const failures = [];
const fail = (m) => failures.push(m);
const GOLDEN = [`default-src 'self'`, `script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com`, `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
  `font-src 'self' https://fonts.gstatic.com data:`, `img-src 'self' data: blob:`, `media-src 'self' blob:`, `connect-src 'self' wss: https://*.livekit.cloud https://challenges.cloudflare.com https://cloudflareinsights.com`,
  `frame-src https://challenges.cloudflare.com`, `worker-src 'self'`, `manifest-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`].map((d) => `${d};`).join(' ');

const template = read('deploy', 'nginx', 'cutover-static.tpl.conf');
const csp = template.match(/set \$dar_spa_csp "([^"]+)"/)?.[1];
if (!csp) fail('the template has no $dar_spa_csp');
else if (csp !== GOLDEN) fail('the CSP of the template differs from the golden policy');

const legacyFile = join(root, 'backend', 'DarEltahfeez.Api', 'SpaSecurityHeadersMiddleware.cs');
if (existsSync(legacyFile)) {
  const source = readFileSync(legacyFile, 'utf8');
  const legacyCsp = [...source.matchAll(/^\s+"([a-z-]+ [^"]+;)"[,)]/gm)].map((m) => m[1]).join(' ');
  if (legacyCsp !== csp) fail('the CSP of the template differs from SpaSecurityHeadersMiddleware');
  const spaRoute = template.split('\n').find((l) => l.includes('index\\.html')) ?? '';
  for (const entry of ['teacher', 'supervisor', 'management', 'login', 'portal']) {
    if (!source.includes(`"/${entry}"`) || !spaRoute.includes(entry)) fail(`SPA entry ${entry} differs between the middleware and the template`);
  }
  if (!source.includes('"/room"') || !/\^\/room/.test(template)) fail('the /room entry differs');
}
const code = template.replace(/^#.*$/gm, '');
if (/server_name|\d+\.\d+\.\d+\.\d+/.test(code)) fail('the static template carries a domain or address');
if (!/location = \/sw\.js[^\n]*no-cache, max-age=0, must-revalidate/.test(template)) fail('sw.js must be revalidated on every load');
if (!/location \^~ \/fonts\/[^\n]*immutable/.test(template)) fail('fonts must be cached for a year');
if (!/types\s*\{\s*application\/manifest\+json webmanifest;/.test(template)) fail('both PWA manifests must be served as application/manifest+json');
if (!/location \^~ \/assets\/\s*\{[\s\S]*?location ~ \\.mjs\$\s*\{\s*types\s*\{\s*text\/javascript mjs;/.test(template)) {
  fail('the PDF.js module worker under /assets/ must be served as JavaScript');
}

const out = mkdtempSync(join(tmpdir(), 'cutover-static-'));
try {
  const run = spawnSync('bash', [join(root, 'deploy', 'nginx', 'render-cutover-static.sh'), out, '/srv/web', '/etc/nginx/snippets'], { encoding: 'utf8' });
  if (run.status !== 0) fail(`render failed: ${run.stderr.trim()}`);
  for (const file of readdirSync(out)) if (/__[A-Z_]+__/.test(readFileSync(join(out, file), 'utf8'))) fail(`${file} has an unfilled placeholder`);
  if (!/microphone=\(self\)/.test(readFileSync(join(out, 'dar-spa-headers-room.conf'), 'utf8'))) fail('the room page must allow the microphone');
  if (!/microphone=\(self\)/.test(readFileSync(join(out, 'dar-spa-headers.conf'), 'utf8'))) fail('pages with the school assistant need the microphone for voice typing');
  if (/camera=\(self\)/.test(readFileSync(join(out, 'dar-spa-headers.conf'), 'utf8'))) fail('only the room may use the camera');
} finally { rmSync(out, { recursive: true, force: true }); }

if (failures.length) { for (const f of failures) console.error(`FAIL ${f}`); process.exit(1); }
console.log('cutover-static PASS');
