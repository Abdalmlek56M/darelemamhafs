// A case path may name an account instead of its id: `/api/admin/users/{user:zz_parity_owner}`. The ids of the role accounts are
// made when the run is seeded, so they are not known when a case is written; each host resolves them from its own user list.
const PLACEHOLDER = /\{user:([a-z0-9_]+)\}/g;

export const hasPlaceholder = (path) => path.includes('{user:');

/** Replaces every `{user:name}` with the id `idOf(name)` answers. */
export async function resolvePath(path, idOf) {
  if (!hasPlaceholder(path)) return path;
  let out = path;
  for (const name of new Set([...path.matchAll(PLACEHOLDER)].map((m) => m[1]))) {
    out = out.replaceAll(`{user:${name}}`, await idOf(name));
  }
  return out;
}
