// Parity harness entry point. Modes:
//   check                       no network: cases are valid, every case is a catalog route, goldens match cases
//   seed                        create the role accounts on the legacy host of a disposable database
//   record  --target legacy     write golden responses from the legacy host
//   replay  --target new        compare a host with the golden responses (legacy not needed)
//   compare --a legacy --b new  compare two live hosts
// Writes have their own entry point, run-writes.mjs (two cloned databases).
// Hosts come from DAR_PARITY_LEGACY_URL / DAR_PARITY_NEW_URL, the database from DAR_TEST_DATABASE,
// which must be named dar_reg_parity_*. Nothing else is ever touched (tests/lib guard).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeTargets } from '../lib/index.mjs';
import { ParityTarget, seedRoles } from './lib/client.mjs';
import { applyZzFixture } from './lib/fixtures.mjs';
import { expandCases, loadCases } from './lib/cases.mjs';
import { checkOffline } from './lib/offline-check.mjs';
import { GoldenStore } from './lib/golden.mjs';
import { ParityRun, report } from './lib/parity-run.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const mode = args[0];
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);

function fail(message) {
  console.error(message);
  process.exit(2);
}

function targetFor(name) {
  const base = process.env[`DAR_PARITY_${name.toUpperCase()}_URL`];
  const password = process.env.DAR_PARITY_PASSWORD;
  if (!base || !password) fail(`set DAR_PARITY_${name.toUpperCase()}_URL and DAR_PARITY_PASSWORD`);
  return new ParityTarget({ name, base, loginBase: process.env.DAR_PARITY_LEGACY_URL ?? base, password });
}

function guardNetwork() {
  const urls = ['legacy', 'new'].map((n) => process.env[`DAR_PARITY_${n.toUpperCase()}_URL`]).filter(Boolean);
  assertSafeTargets({ label: 'PARITY', db: process.env.DAR_TEST_DATABASE, urls, requireDb: true, requireUrls: true, allowDbPatterns: ['dar_reg_parity_*'] });
}

const cases = await loadCases(join(here, 'cases'));
const store = new GoldenStore(join(here, 'golden'));

if (mode === 'check') {
  const catalog = JSON.parse(readFileSync(join(here, '..', '..', 'docs', 'route-catalog.json'), 'utf8'));
  const writeCases = await loadCases(join(here, 'write-cases'));
  const problems = [...checkOffline({ cases, catalog, goldenIds: store.ids() }), ...checkOffline({ cases: writeCases, catalog, goldenIds: [] })];
  problems.forEach((p) => console.error(`FAIL ${p}`));
  console.log(`parity check: ${expandCases(cases).length} case/role pairs, ${store.ids().length} goldens, ${expandCases(writeCases).length} write case/role pairs`);
  process.exit(problems.length ? 1 : 0);
}

guardNetwork();
const run = new ParityRun({ store, cases, allowWrites: args.includes('--allow-writes') });
if (mode === 'seed') {
  const roles = await seedRoles({ legacyBase: targetFor('legacy').base, setupToken: process.env.DAR_PARITY_SETUP_TOKEN ?? fail('set DAR_PARITY_SETUP_TOKEN'), password: process.env.DAR_PARITY_PASSWORD });
  applyZzFixture(process.env.DAR_TEST_DATABASE);
  console.log(`seeded roles: ${roles.join(', ')} and the ZZ fixture`);
} else if (mode === 'record') {
  console.log(`recorded ${await run.record(targetFor(flag('target', 'legacy')))} goldens`);
} else if (mode === 'replay' || mode === 'compare') {
  const results = mode === 'replay' ? await run.replay(targetFor(flag('target', 'new'))) : await run.compare(targetFor(flag('a', 'legacy')), targetFor(flag('b', 'new')));
  const { text, ok } = report(results);
  console.log(text);
  process.exit(ok ? 0 : 1);
} else {
  fail('usage: run-parity.mjs check | seed | record --target legacy | replay --target new | compare --a legacy --b new');
}
