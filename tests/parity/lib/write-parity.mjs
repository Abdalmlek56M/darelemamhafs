// Write parity: the same request goes to the legacy host (database A) and to the new host (database B), two
// clones of the same seeded database. Passing means the same answer AND the same rows afterwards, audit rows included.
import { compareResponses, describeDiff } from './compare.mjs';
import { expandCases } from './cases.mjs';
import { normalizeResponse } from './normalize.mjs';
import { RowNormalizer, compareTables, uuidsIn } from './row-normalizer.mjs';
import { dumpTables } from './table-dump.mjs';

const AUDIT = 'audit_log';

/** The rows of `dump` that `other` does not hold identically, per table. */
function changedRows(dump, other) {
  const out = {};
  for (const [table, rows] of Object.entries(dump)) {
    const same = new Set((other[table] ?? []).map((row) => JSON.stringify(row)));
    out[table] = rows.filter((row) => !same.has(JSON.stringify(row)));
  }
  return out;
}

/**
 * What a request did to the rows: { 'table+': rows that appeared, 'table-': rows that went }, normalised.
 * `seedIds` are the ids both databases share (the fixture); any other id is numbered, so a row an earlier case created
 * (its id differs per database) compares by content. Without it, every id present before the write counts as shared.
 */
export function rowChanges(before, after, seedIds = uuidsIn(before)) {
  const known = seedIds;
  const normalizer = new RowNormalizer(known);
  // Only rows the write touched take part in the numbering: rows both dumps share (a background job may have added some to
  // one database only) must not move the numbers the changed rows get.
  const numbers = normalizer.numbering(changedRows(after, before), changedRows(before, after));
  const [was, now] = [normalizer.tables(before, numbers), normalizer.tables(after, numbers)];
  const out = {};
  for (const table of Object.keys(now)) {
    out[`${table}+`] = now[table].filter((line) => !was[table].includes(line));
    out[`${table}-`] = was[table].filter((line) => !now[table].includes(line));
  }
  return out;
}

export class WriteParityRun {
  /** `legacy` and `modern` are ParityTargets; `dbA` / `dbB` their connection strings; `prepare(db, sql)` runs setup SQL. */
  constructor({ cases, legacy, modern, dbA, dbB, prepare = () => {}, dump = dumpTables }) {
    this.items = expandCases(cases.filter((c) => c.writes));
    Object.assign(this, { legacy, modern, dbA, dbB, prepare, dump });
  }

  async run() {
    const results = [];
    const tables = [...new Set([...this.items.flatMap((item) => item.case.tables), AUDIT])];
    this.seedIds = uuidsIn(this.dump(this.dbA, tables));
    for (const item of this.items) results.push(await this.#one(item));
    return results;
  }

  /**
   * Runs a case's setup SQL on both databases. The ids it wrote with the same literal value in both are part of the fixture
   * from now on (shared, so they keep their real value instead of being numbered by a fingerprint of their rows).
   */
  #setup(c, tables) {
    for (const db of [this.dbA, this.dbB]) this.prepare(db, c.setupSql);
    const inB = uuidsIn(this.dump(this.dbB, tables));
    for (const id of uuidsIn(this.dump(this.dbA, tables))) if (inB.has(id)) this.seedIds.add(id);
  }

  async #one({ id, case: c, role }) {
    const tables = [...new Set([...c.tables, AUDIT])];
    if (c.setupSql) this.#setup(c, tables);
    const beforeA = this.dump(this.dbA, tables);
    const beforeB = this.dump(this.dbB, tables);
    const options = { volatileKeys: c.ignoreKeys, ignorePaths: c.ignorePaths, dropHeaders: c.ignoreHeaders };
    const answerA = normalizeResponse(await this.legacy.send(role, c), options);
    const answerB = normalizeResponse(await this.modern.send(role, c), options);
    const diffs = compareResponses(answerA, answerB, { shapeOnly: c.shapeOnly });
    const deltaA = rowChanges(beforeA, this.dump(this.dbA, tables), this.seedIds);
    const deltaB = rowChanges(beforeB, this.dump(this.dbB, tables), this.seedIds);
    const changed = Object.values(deltaA).some((lines) => lines.length > 0);
    return { id, status: answerA.status, diffs: [...diffs, ...compareTables(deltaA, deltaB)], changed };
  }
}

/** Text report like report() of the read harness, plus how many cases really changed rows and how many were refused. */
export function writeReport(results) {
  const lines = results.map((r) => `${r.diffs.length ? 'DIFF' : 'ok  '} ${String(r.status).padEnd(3)} ${r.changed ? 'rows+' : 'rows='} ${r.id}`);
  for (const r of results.filter((x) => x.diffs.length)) lines.push('', `${r.id}:`, ...r.diffs.map((d) => `  ${describeDiff(d)}`));
  const failed = results.filter((r) => r.diffs.length).length;
  const changed = results.filter((r) => r.changed).length;
  lines.push('', `${results.length - failed}/${results.length} write cases match (${changed} changed rows, ${results.length - changed} refused or no-op)`);
  return { text: lines.join('\n'), ok: failed === 0 };
}
