// A case may name a defect of the legacy API that the new host deliberately does not copy: the legacy host answers `legacyStatus`
// (a 500 from a code path that never worked) while the new host answers `newStatus` with the message the legacy code meant to send.
// The case passes only when both statuses are exactly those two and no row changed on either database; anything else is a diff.
export function problemsOfDefect(defect) {
  if (!defect) return [];
  const ok = Number.isInteger(defect.legacyStatus) && Number.isInteger(defect.newStatus) && defect.legacyStatus !== defect.newStatus && String(defect.why ?? '').length > 10;
  return ok ? [] : ['legacyDefect needs legacyStatus, newStatus (different) and a why of at least 10 characters'];
}

/** True when the two answers are exactly the documented defect; the response diffs are then not reported. */
export const isAcceptedDefect = (c, legacyAnswer, newAnswer) =>
  Boolean(c.legacyDefect) && legacyAnswer.status === c.legacyDefect.legacyStatus && newAnswer.status === c.legacyDefect.newStatus;
