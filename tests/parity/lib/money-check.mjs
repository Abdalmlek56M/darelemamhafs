// The money side of write parity: after every write case both databases must move by the same cents (per student, month and
// teacher) and still add up (tests/finance). The row-level comparison (write-parity.mjs) already compares every column; this
// catches what only shows as a sum: a wrong amount that both hosts happened to store the same way is still an invariant break.
import { describeChange, diffSnapshots } from '../../finance/lib/diff.mjs';
import { invariantViolations } from '../../finance/lib/invariants.mjs';
import { OTHER_DATABASE } from '../../finance/lib/reconcile.mjs';

const moves = (before, after) => diffSnapshots(before, after, { skip: OTHER_DATABASE }).map(describeChange);

/** Differences in the money of one case: unequal moves between the two databases, and rules broken on either one. */
export function moneyDiffs({ beforeA, afterA, beforeB, afterB }) {
  const diffs = [];
  const [movedA, movedB] = [moves(beforeA, afterA), moves(beforeB, afterB)];
  if (JSON.stringify(movedA) !== JSON.stringify(movedB)) diffs.push({ path: 'money:moves', kind: 'money', expected: movedA, actual: movedB });
  for (const [name, snapshot] of [['legacy', afterA], ['new', afterB]]) {
    const broken = invariantViolations(snapshot);
    if (broken.length) diffs.push({ path: `money:${name}`, kind: 'invariant', actual: broken });
  }
  return diffs;
}
