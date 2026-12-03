#!/usr/bin/env node
// Money reconciliation, one command per question (read only; connection strings come from environment variables, never arguments):
//   snapshot <ENV_VAR|pg> [out.json]   every money sum of a database as JSON (stdout when no file); "pg" uses the PG* variables
//   check <snapshot.json>              the sums add up and no anomaly exists (exit 1 if not)
//   diff <before.json> <after.json>    what moved between two snapshots of one database, in cents (always exit 0; for a write flow)
//   same <a.json> <b.json> [--rows]    two snapshots must be identical: a restore drill (use --rows, digests included) or legacy vs new host
import { readFileSync, writeFileSync } from 'node:fs';
import { describeChange, diffSnapshots } from './lib/diff.mjs';
import { OTHER_DATABASE, mustAddUp, mustBeIdentical, report } from './lib/reconcile.mjs';
import { readSnapshot } from './lib/snapshot.mjs';

const load = (file) => JSON.parse(readFileSync(file, 'utf8'));
const [command, a, b, flag] = process.argv.slice(2);
const finish = (checks) => { const { text, ok } = report(checks); console.log(text); process.exit(ok ? 0 : 1); };

if (command === 'snapshot' && a) {
  const snapshot = readSnapshot(a === 'pg' ? '' : process.env[a] ?? '');
  const json = JSON.stringify(snapshot, null, 1);
  if (b) writeFileSync(b, json); else console.log(json);
} else if (command === 'check' && a) {
  finish([{ name: `${a} adds up`, result: mustAddUp(load(a), a) }]);
} else if (command === 'diff' && a && b) {
  const changes = diffSnapshots(load(a), load(b), { skip: OTHER_DATABASE }).map(describeChange);
  console.log(changes.length ? changes.join('\n') : 'no money moved');
} else if (command === 'same' && a && b) {
  const [left, right] = [load(a), load(b)];
  finish([{ name: 'identical money', result: mustBeIdentical(left, right, { skip: flag === '--rows' ? [] : OTHER_DATABASE }) },
          { name: 'first adds up', result: mustAddUp(left, a) }, { name: 'second adds up', result: mustAddUp(right, b) }]);
} else {
  console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 7).join('\n').replace(/^\/\/ ?/gm, ''));
  process.exit(2);
}
