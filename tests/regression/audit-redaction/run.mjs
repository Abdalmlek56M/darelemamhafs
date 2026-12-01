// Builds and runs the audit redaction checks (pure code, no server and no database).
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const run = spawnSync('dotnet', ['run', '--project', 'AuditRedaction.Regression.csproj', '--nologo', '-v', 'q'],
  { cwd: here, encoding: 'utf8' });
process.stdout.write(run.stdout ?? '');
process.stderr.write(run.stderr ?? '');
if (run.status !== 0) process.exit(run.status ?? 1);
