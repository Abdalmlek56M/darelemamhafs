// Row dump of the tables a writing case changes, so two databases can be compared after the same
// request. Columns that differ by nature (ids, timestamps) are dropped; rows are sorted by their text.
import { one } from '../../lib/index.mjs';

const VOLATILE_COLUMNS = ['id', 'created_at', 'updated_at', 'deleted_at', 'requested_at', 'occurred_at'];

/** SQL returning one json array with every row of `table` as text-sorted jsonb. */
export function dumpSql(table) {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`refusing table name ${table}`);
  const stripped = VOLATILE_COLUMNS.map((c) => ` - '${c}'`).join('');
  return `SELECT COALESCE(jsonb_agg(r ORDER BY r::text), '[]'::jsonb)::text FROM (SELECT to_jsonb(t)${stripped} AS r FROM ${table} t) x;`;
}

/** { table: rows[] } for every table, read through psql on the guarded connection string. */
export function dumpTables(connectionString, tables) {
  return Object.fromEntries(tables.map((table) => [table, JSON.parse(one(connectionString, dumpSql(table)))]));
}
