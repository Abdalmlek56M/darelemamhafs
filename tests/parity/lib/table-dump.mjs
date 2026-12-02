// Row dump of the tables a writing case changes, read through psql on a guarded connection string.
// The rows are raw here; lib/row-normalizer.mjs makes two databases comparable.
import { one } from '../../lib/index.mjs';

/** SQL returning one json array with every row of `table`. */
export function dumpSql(table) {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`refusing table name ${table}`);
  return `SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text FROM ${table} t;`;
}

/** { table: rows[] } for every table. */
export function dumpTables(connectionString, tables) {
  return Object.fromEntries(tables.map((table) => [table, JSON.parse(one(connectionString, dumpSql(table)))]));
}
