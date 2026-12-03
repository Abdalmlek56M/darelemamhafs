// Differences between two money snapshots, down to the single student, month and teacher, with the change in cents.
import { fromCents, toCents } from './cents.mjs';

const isMoney = (value) => typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value);

function walk(path, before, after, out, skip) {
  if (skip.some((prefix) => path === prefix || path.startsWith(`${prefix}.`))) return;
  if (before && after && typeof before === 'object' && typeof after === 'object') {
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
      walk(path ? `${path}.${key}` : key, before[key], after[key], out, skip);
    }
    return;
  }
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  const delta = isMoney(before ?? '0') && isMoney(after ?? '0') ? fromCents(toCents(after ?? '0') - toCents(before ?? '0')) : undefined;
  out.push({ path, before, after, delta });
}

/**
 * Every path whose value differs. `skip` lists paths to leave out: the row digests differ between two databases by nature
 * (ids), so a legacy-versus-new comparison skips "digests" while a before-and-after on one database keeps them.
 */
export function diffSnapshots(before, after, { skip = [] } = {}) {
  const out = [];
  walk('', before, after, out, skip);
  return out;
}

export const describeChange = (c) =>
  `${c.path}: ${JSON.stringify(c.before ?? null)} -> ${JSON.stringify(c.after ?? null)}${c.delta === undefined ? '' : ` (${c.delta.startsWith('-') ? '' : '+'}${c.delta})`}`;
