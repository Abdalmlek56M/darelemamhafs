// Write parity: the same request goes to the legacy host (database A) and to the new host (database B), two
// clones of the same seeded database. Passing means the same answer AND the same rows afterwards, audit rows included.
import { compareResponses, describeDiff } from './compare.mjs';
import { expandCases } from './cases.mjs';
import { normalizeResponse } from './normalize.mjs';
import { RowNormalizer, compareTables, uuidsIn } from './row-normalizer.mjs';
import { dumpTables } from './table-dump.mjs';
import { moneyDiffs } from './money-check.mjs';
import { isAcceptedDefect } from './legacy-defect.mjs';
import { STATE_TABLES, compareStates, stateHashes, stateReport, stateRowDifferences } from './state-hash.mjs';
import { diffSnapshots, describeChange } from '../../finance/lib/diff.mjs';
import { OTHER_DATABASE } from '../../finance/lib/reconcile.mjs';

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

/** Exports order sections by database-specific IDs. Compare the rows and their references across sections. */
function normalizeWriteResponse(raw, options, compareExportSections, seedIds) {
  const sections = raw.json?.sections;
  if (compareExportSections && sections && Object.values(sections).every(Array.isArray)) {
    const rows = new RowNormalizer(seedIds);
    raw = { ...raw, json: { ...raw.json, sections: rows.tables(sections, rows.numbering(sections)) } };
  }
  return normalizeResponse(raw, options);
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
  /**
   * `legacy` and `modern` are ParityTargets; `dbA` / `dbB` their connection strings; `prepare(db, sql)` runs setup SQL.
   * `snapshot(db)` (optional) reads the money snapshot of tests/finance: with it every case also compares the cents each database moved.
   */
  constructor({ cases, legacy, modern, dbA, dbB, prepare = () => {}, dump = dumpTables, snapshot = null, align = () => {} }) {
    this.items = expandCases(cases.filter((c) => c.writes));
    this.moneyCache = new Map();
    Object.assign(this, { legacy, modern, dbA, dbB, prepare, dump, snapshot, align });
  }

  /** The money snapshot of a database; the one taken after the last case is reused as the next case's start. */
  #money(db) {
    if (!this.moneyCache.has(db)) this.moneyCache.set(db, this.snapshot(db));
    return this.moneyCache.get(db);
  }

  #moneyAfter(db) {
    this.moneyCache.delete(db);
    return this.#money(db);
  }

  async run() {
    const results = [];
    const tables = [...new Set([...this.items.flatMap((item) => item.case.tables), ...STATE_TABLES, AUDIT])];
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
    this.moneyCache.clear();
    const inB = uuidsIn(this.dump(this.dbB, tables));
    for (const id of uuidsIn(this.dump(this.dbA, tables))) if (inB.has(id)) this.seedIds.add(id);
  }

  async #one({ id, case: c, role }) {
    const tables = [...new Set([...c.tables, AUDIT])];
    if (c.setupSql) this.#setup(c, tables);
    this.align(this.dbA, this.dbB); // a rolled-back insert burns an id on one host only: the next audit id must not depend on it
    const beforeA = this.dump(this.dbA, tables);
    const beforeB = this.dump(this.dbB, tables);
    const money = this.snapshot ? { beforeA: this.#money(this.dbA), beforeB: this.#money(this.dbB) } : null;
    const options = { volatileKeys: c.ignoreKeys, ignorePaths: c.ignorePaths, dropHeaders: c.ignoreHeaders, sortBy: c.sortBy };
    const answerA = normalizeWriteResponse(await this.legacy.send(role, c), options, c.compareExportSections, this.seedIds);
    const answerB = normalizeWriteResponse(await this.modern.send(role, c), options, c.compareExportSections, this.seedIds);
    const diffs = isAcceptedDefect(c, answerA, answerB) ? [] : compareResponses(answerA, answerB, { shapeOnly: c.shapeOnly });
    const deltaA = rowChanges(beforeA, this.dump(this.dbA, tables), this.seedIds);
    const deltaB = rowChanges(beforeB, this.dump(this.dbB, tables), this.seedIds);
    const changed = Object.values(deltaA).some((lines) => lines.length > 0);
    const cents = money ? moneyDiffs({ ...money, afterA: this.#moneyAfter(this.dbA), afterB: this.#moneyAfter(this.dbB) }) : [];
    return { id, status: answerA.status, diffs: [...diffs, ...compareTables(deltaA, deltaB), ...cents], changed };
  }

  /**
   * After the last case: every row of every money table and the audit trail hashed for both databases, and (with a snapshot reader)
   * the whole money snapshot of one against the other. Both must be identical.
   */
  finalState() {
    const [dumpA, dumpB] = [this.dump(this.dbA, STATE_TABLES), this.dump(this.dbB, STATE_TABLES)];
    const [legacy, modern] = [stateHashes(dumpA, this.seedIds), stateHashes(dumpB, this.seedIds)];
    const diffs = compareStates(legacy, modern);
    if (diffs.length && process.env.DAR_PARITY_STATE_DEBUG) console.error(stateRowDifferences(dumpA, dumpB, this.seedIds, diffs.map((d) => d.path.slice(6))));
    if (this.snapshot) {
      const moved = diffSnapshots(this.snapshot(this.dbA), this.snapshot(this.dbB), { skip: OTHER_DATABASE }).map(describeChange);
      if (moved.length) diffs.push({ path: 'state:money-snapshot', kind: 'money', expected: 'the same sums on both databases', actual: moved });
    }
    return { lines: stateReport(legacy, modern), diffs };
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
