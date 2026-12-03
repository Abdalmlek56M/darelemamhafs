// A case path may name a record instead of an id the host made at run time:
//   {user:zz_parity_owner}  the id of an account (made when the run is seeded)
//   {trash:<entity uuid>}   the id of the open trash item that holds that record (made when the record was moved)
//   {audit:<entity uuid>}   the id of the newest restorable audit row about that record
// Each host resolves them from its own lists, so the two databases may number them differently.
const PLACEHOLDER = /\{(user|trash|audit):([A-Za-z0-9_-]+)\}/g;
const MISSING = { user: '00000000-0000-0000-0000-000000000000', trash: '00000000-0000-0000-0000-000000000000', audit: '0' };

export const hasPlaceholder = (path) => /\{(user|trash|audit):/.test(path);

/** Replaces every placeholder with what `lookups[kind](name)` answers (a missing record becomes an id that matches nothing). */
export async function resolvePath(path, lookups) {
  if (!hasPlaceholder(path)) return path;
  let out = path;
  for (const [token, kind, name] of new Set([...path.matchAll(PLACEHOLDER)].map((m) => [m[0], m[1], m[2]]))) {
    out = out.replaceAll(token, String((await lookups[kind](name)) ?? MISSING[kind]));
  }
  return out;
}
