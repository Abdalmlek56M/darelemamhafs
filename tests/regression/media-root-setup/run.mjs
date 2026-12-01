// Runs deploy/lib/media-env.sh against temporary env files (bash only; no root, no database).
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'dar-media-env-'));
const envFile = join(dir, 'legacy.env').replaceAll('\\', '/');
const run = (confirmed) => spawnSync('bash', ['-c',
  'set -euo pipefail; SUDO=""; . deploy/lib/media-env.sh; media_env_lines "$1" /var/lib/dar/media/uploads "$2"',
  'bash', envFile, confirmed], { encoding: 'utf8' });
const defaults = 'Media__RootPath=/var/lib/dar/media/uploads\nMedia__RequirePersistentRoot=true\n';

try {
  let result = run('0');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, defaults, 'a new install gets a persistent, enforced media root');

  writeFileSync(envFile, 'TZ=x\nMedia__MaxReceiptBytes=5\n');
  result = run('0');
  assert.notEqual(result.status, 0, 'an existing install without a root must stop');
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Nothing was changed/);

  result = run('1');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `Media__MaxReceiptBytes=5\n${defaults}`);

  const manual = 'Media__RootPath=/srv/media\nMedia__BackfillBatchSize=3\n';
  writeFileSync(envFile, `TZ=x\n${manual}`);
  result = run('0');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, manual, 'manual media settings are kept unchanged');

  const setup = readFileSync('deploy/setup-host-services.sh', 'utf8');
  assert.ok(setup.indexOf('media_env_lines "') < setup.indexOf('echo "==> Service user"'),
    'the media check runs before the host is changed');
  assert.match(setup, /\$media_plan\r?\nEOF/);
  console.log('media-root-setup: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
