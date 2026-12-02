// Live parity stage of tests/run-regression.sh: seed the role accounts, then replay the golden
// responses against one host. DAR_PARITY_MODE=record writes the goldens from the legacy host
// instead (once per wave). With no goldens committed yet it records them first and says so.
// DAR_PARITY_TARGET picks the host replayed: legacy, new, or both (default). Every case of the shipped
// list is a ported route, so both hosts must answer like the goldens.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoldenStore } from './lib/golden.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const runner = join(here, 'run-parity.mjs');
const target = process.env.DAR_PARITY_TARGET ?? 'both';
const replayTargets = target === 'both' ? ['legacy', 'new'] : [target];
const firstRun = new GoldenStore(join(here, 'golden')).ids().length === 0;
const record = process.env.DAR_PARITY_MODE === 'record' || firstRun;

function step(args) {
  const done = spawnSync(process.execPath, [runner, ...args], { stdio: 'inherit', env: process.env });
  if (done.status !== 0) process.exit(done.status ?? 1);
}

step(['seed']);
if (record) step(['record', '--target', 'legacy']);
// Cases only the new host answers (/api/v1/...) are recorded from it once, before their code is changed.
if (process.env.DAR_PARITY_MODE === 'record-new') step(['record', '--target', 'new']);
for (const host of replayTargets) step(['replay', '--target', host]);
if (firstRun) console.log('NOTE no goldens were committed: recorded them from legacy; copy tests/parity/golden into the repository');
console.log(`parity-live PASS (${record ? 'recorded from legacy, ' : ''}replayed against ${replayTargets.join(' and ')})`);
