// The part of the harness that needs no server: the cases, the goldens and the route catalog agree.
import { pathPattern } from './coverage.mjs';
import { expandCases } from './cases.mjs';

const stripQuery = (path) => path.split('?')[0];

/** Problems found (empty = consistent). `catalog` is the parsed docs/route-catalog.json. */
export function checkOffline({ cases, catalog, goldenIds }) {
  const problems = [];
  const legacy = catalog.routes.filter((r) => r.host === 'legacy');
  for (const c of cases) {
    const path = stripQuery(c.path);
    const hit = legacy.find((r) => r.method === c.method && pathPattern(r.path).test(path) && r.path.split('/').length === path.split('/').length);
    if (!hit) problems.push(`case ${c.id}: ${c.method} ${path} is not a legacy route in docs/route-catalog.json`);
  }
  const expected = new Set(expandCases(cases).map((i) => i.id));
  for (const id of goldenIds) if (!expected.has(id)) problems.push(`golden ${id} has no case (delete it or restore the case)`);
  return problems;
}
