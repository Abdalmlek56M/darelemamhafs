// The three things the harness does with a list of cases:
//   record  legacy -> golden files        (once per wave, from the legacy host)
//   replay  golden files -> any host      (no legacy needed afterwards)
//   compare host A -> host B, live        (both hosts started from the same checkout)
import { compareResponses, describeDiff } from './compare.mjs';
import { expandCases } from './cases.mjs';
import { normalizeResponse, withoutHeaders } from './normalize.mjs';

const optionsOf = (c) => ({ volatileKeys: c.ignoreKeys, ignorePaths: c.ignorePaths, dropHeaders: c.ignoreHeaders });

export class ParityRun {
  constructor({ store, cases, allowWrites = false }) {
    this.store = store;
    this.items = expandCases(cases);
    this.allowWrites = allowWrites;
  }

  #guard(item) {
    if (item.case.writes && !this.allowWrites) throw new Error(`${item.id} writes data: run with --allow-writes on a disposable database`);
  }

  async #answer(target, item) {
    this.#guard(item);
    return normalizeResponse(await target.send(item.role, item.case), optionsOf(item.case));
  }

  async record(target) {
    for (const item of this.items) {
      const { status, headers, body } = await this.#answer(target, item);
      this.store.save(item.id, { case: item.case.id, role: item.role, request: { method: item.case.method, path: item.case.path, body: item.case.body ?? null }, response: { status, headers, body } });
    }
    return this.items.length;
  }

  async replay(target) {
    const results = [];
    for (const item of this.items) {
      const golden = this.store.load(item.id);
      if (!golden) { results.push({ id: item.id, diffs: [{ path: 'golden', kind: 'missing', expected: 'a recorded response' }] }); continue; }
      const actual = await this.#answer(target, item);
      results.push({ id: item.id, diffs: compareResponses(withoutHeaders(golden.response, item.case.ignoreHeaders), actual, { shapeOnly: item.case.shapeOnly }) });
    }
    return results;
  }

  async compare(expectedTarget, actualTarget) {
    const results = [];
    for (const item of this.items) {
      const expected = await this.#answer(expectedTarget, item);
      const actual = await this.#answer(actualTarget, item);
      results.push({ id: item.id, diffs: compareResponses(expected, actual, { shapeOnly: item.case.shapeOnly }) });
    }
    return results;
  }
}

/** Text report (one line per case, then the differences) and whether everything matched. */
export function report(results) {
  const lines = results.map((r) => `${r.diffs.length ? 'DIFF' : 'ok  '} ${r.id}`);
  for (const r of results.filter((x) => x.diffs.length)) lines.push('', `${r.id}:`, ...r.diffs.map((d) => `  ${describeDiff(d)}`));
  const failed = results.filter((r) => r.diffs.length).length;
  lines.push('', `${results.length - failed}/${results.length} cases match`);
  return { text: lines.join('\n'), ok: failed === 0 };
}
