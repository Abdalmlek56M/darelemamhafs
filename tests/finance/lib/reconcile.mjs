// What a write flow, a restore or a host switch may change in the money, stated as a comparison of two snapshots.
import { describeChange, diffSnapshots } from './diff.mjs';
import { invariantViolations } from './invariants.mjs';

/** Row digests are hashes of rows with their database ids: they compare only between a database and its own copy. */
export const OTHER_DATABASE = ['digests'];

/** { ok, lines }: the two snapshots must be identical (restore drill, a read-only window, before and after a refused write). */
export function mustBeIdentical(before, after, { skip = [] } = {}) {
  const changes = diffSnapshots(before, after, { skip });
  return { ok: changes.length === 0, lines: changes.map(describeChange) };
}

/** { ok, lines }: the snapshot must satisfy its own rules (sums add up, no anomaly). */
export function mustAddUp(snapshot, label = 'snapshot') {
  const broken = invariantViolations(snapshot);
  return { ok: broken.length === 0, lines: broken.map((line) => `${label}: ${line}`) };
}

/** One text report of several checks and whether all passed. */
export function report(checks) {
  const lines = checks.flatMap(({ name, result }) => [`${result.ok ? 'ok  ' : 'FAIL'} ${name}`, ...result.lines.map((line) => `     ${line}`)]);
  return { text: lines.join('\n'), ok: checks.every(({ result }) => result.ok) };
}
