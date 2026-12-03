// Wave 7 session parity. Runs the scenarios of auth/steps.mjs against the legacy host (database A) and the new host (database B, same
// ZZ accounts with the same ids) and compares, per step: statuses, bodies, Set-Cookie shapes (name, flags, lifetime class; never a value),
// Retry-After, and the audit rows, lock rows and session facts each step left behind.
//   node tests/parity/run-auth.mjs compare   legacy live vs new live          (default)
//   node tests/parity/run-auth.mjs record    legacy live -> tests/parity/golden-auth.json (cookies are shapes only)
//   node tests/parity/run-auth.mjs replay    new live vs the recorded golden   (no legacy needed)
// Environment: DAR_PARITY_LEGACY_URL, DAR_PARITY_NEW_URL, DAR_PARITY_DB_LEGACY, DAR_PARITY_DB_NEW (dar_reg_parity_*, loopback only).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeTargets } from '../lib/index.mjs';
import { AuthHost } from './auth/host.mjs';
import { seed } from './auth/fixture.mjs';
import { steps } from './auth/steps.mjs';
import { describeDiff, diffValues } from './lib/compare.mjs';

const GOLDEN = join(dirname(fileURLToPath(import.meta.url)), 'golden-auth.json');
const mode = process.argv[2] ?? 'compare';
const env = (name) => process.env[name] ?? (console.error(`set ${name}`), process.exit(2));

/** Runs every step on one host (after seeding its database) and returns { step: { answers, rows } }. */
export async function runSteps(host) {
  seed(host.db);
  const out = {};
  for (const [name, step] of steps) {
    const since = host.lastAudit();
    out[name] = { answers: await step(host), rows: host.rows(since) };
  }
  return out;
}

const hostFor = (name, urlVar, dbVar) => {
  const [base, db] = [env(urlVar), env(dbVar)];
  assertSafeTargets({ label: 'PARITY-AUTH', db, urls: [base], requireDb: true, requireUrls: true, allowDbPatterns: ['dar_reg_parity_*'] });
  return new AuthHost({ name, base, db });
};

function compare(expected, actual) {
  const lines = []; let bad = 0;
  for (const [name] of steps) {
    const diffs = diffValues(expected[name], actual[name]);
    bad += diffs.length ? 1 : 0;
    lines.push(`${diffs.length ? 'DIFF' : 'ok  '} ${name}${diffs.slice(0, 6).map((d) => `\n       ${describeDiff(d)}`).join('')}`);
  }
  return { text: lines.join('\n'), bad };
}

if (mode === 'record') {
  writeFileSync(GOLDEN, JSON.stringify(await runSteps(hostFor('legacy', 'DAR_PARITY_LEGACY_URL', 'DAR_PARITY_DB_LEGACY')), null, 2) + '\n');
  console.log(`recorded ${steps.length} steps -> ${GOLDEN}`);
} else {
  if (mode === 'replay' && !existsSync(GOLDEN)) { console.error('no golden: run record on the legacy host first'); process.exit(2); }
  const expected = mode === 'replay' ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : await runSteps(hostFor('legacy', 'DAR_PARITY_LEGACY_URL', 'DAR_PARITY_DB_LEGACY'));
  const actual = await runSteps(hostFor('new', 'DAR_PARITY_NEW_URL', 'DAR_PARITY_DB_NEW'));
  const { text, bad } = compare(JSON.parse(JSON.stringify(expected)), JSON.parse(JSON.stringify(actual)));
  console.log(text);
  console.log(`\nAUTH-PARITY ${bad === 0 ? 'PASS' : 'FAIL'}: ${steps.length - bad}/${steps.length} steps identical (${mode})`);
  process.exit(bad === 0 ? 0 : 1);
}
