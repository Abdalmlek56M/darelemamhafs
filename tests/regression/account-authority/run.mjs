// Runs the pure rule checks (dotnet console project) and the source guard. No server, no database.
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const steps = [
  ['dotnet', ['run', '--project', 'AccountAuthority.Regression.csproj', '--nologo', '-v', 'q']],
  ['node', ['source-guard.mjs']],
];
for (const [command, args] of steps) {
  const run = spawnSync(command, args, { cwd: here, encoding: 'utf8' });
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  if (run.status !== 0) process.exit(run.status ?? 1);
}
