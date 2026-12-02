// Writes openapi.v1.json from the real host, without a database: builds Dar.Api, starts it on a free
// loopback port with throw-away settings, downloads /api/openapi/v1.json and stops the process it started.
//   node scripts/export-openapi.mjs            rewrite openapi.v1.json
//   node scripts/export-openapi.mjs --check    fail when the committed file differs from the host
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const project = join(repo, 'src', 'Host', 'Dar.Api', 'Dar.Api.csproj');
const dll = join(repo, 'src', 'Host', 'Dar.Api', 'bin', 'Debug', 'net10.0', 'Dar.Api.dll');
const target = join(here, '..', 'openapi.v1.json');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function fetchDocument(port) {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/openapi/v1.json`);
      if (response.ok) return await response.json();
    } catch { /* not listening yet */ }
    await sleep(500);
  }
  throw new Error('the host did not serve /api/openapi/v1.json in 30 seconds');
}

/** The document in the committed form: stable key order of the host, no port-dependent server list. */
export function committedForm(document) {
  const { servers, ...rest } = document;
  void servers;
  return `${JSON.stringify(rest, null, 2)}\n`;
}

async function exportDocument() {
  const build = spawnSync('dotnet', ['build', project, '--nologo', '-v', 'q'], { stdio: 'inherit' });
  if (build.status !== 0) throw new Error('dotnet build failed');
  const port = await freePort();
  const host = spawn('dotnet', [dll], {
    stdio: 'ignore',
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Development',
      ASPNETCORE_URLS: `http://127.0.0.1:${port}`,
      ConnectionStrings__Default: 'Host=127.0.0.1;Port=1;Database=openapi_export_unused;Username=x;Password=x;Timeout=1',
      Meet__EncryptionKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      Meet__InternalToken: 'openapi-export-unused',
    },
  });
  try {
    return committedForm(await fetchDocument(port));
  } finally {
    host.kill();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fresh = await exportDocument();
  if (process.argv.includes('--check')) {
    const same = readFileSync(target, 'utf8').replace(/\r\n/g, '\n') === fresh;
    console.log(same ? 'openapi.v1.json matches the host' : 'openapi.v1.json is stale: run npm run export in packages/api-client');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(target, fresh);
  console.log('wrote openapi.v1.json');
}
