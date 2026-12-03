// Parity cases: one request, answered for several roles. Files in tests/parity/cases export `cases`.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROLE_NAMES } from './roles.mjs';
import { goldenId } from './golden.mjs';
import { problemsOfDefect } from './legacy-defect.mjs';

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

function problemsOf(c) {
  const problems = [];
  if (!/^[a-z0-9-]+$/.test(c.id ?? '')) problems.push('id must be lowercase letters, digits and dashes');
  if (!METHODS.has(c.method)) problems.push(`method ${c.method} is not supported`);
  if (!String(c.path ?? '').startsWith('/')) problems.push('path must start with /');
  if (!c.roles.length || c.roles.some((r) => !ROLE_NAMES.includes(r))) problems.push(`roles must be among ${ROLE_NAMES.join(', ')}`);
  if (c.method !== 'GET' && !c.writes) problems.push('a non-GET case must set writes: true');
  if (c.hosts && (!c.hosts.length || c.hosts.some((h) => !['legacy', 'new'].includes(h)))) problems.push('hosts must list legacy and/or new');
  if (c.writes && !c.tables?.length) problems.push('a writing case must list the tables it changes in `tables`');
  return problems;
}

/** Throws on a malformed case; returns the case with defaults filled in. */
export function validateCase(input) {
  const c = { roles: ['owner'], writes: false, shapeOnly: false, ignoreKeys: [], ignorePaths: [], ...input };
  const problems = problemsOf(c);
  if (problems.length) throw new Error(`case ${c.id ?? '?'}: ${problems.join('; ')}`);
  return c;
}

/** Every case in the directory (or only the files starting with one of the given prefixes), validated, with unique ids. */
export async function loadCases(dir, only = []) {
  const all = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.mjs') && (!only.length || only.some((prefix) => n.startsWith(prefix)))).sort()) {
    const mod = await import(pathToFileURL(join(dir, name)).href);
    for (const input of mod.cases ?? []) all.push(validateCase(input));
  }
  const ids = all.map((c) => c.id);
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate) throw new Error(`duplicate case id ${duplicate}`);
  return all;
}

/** The hosts that answer a case (legacy and new unless the case says otherwise); the first one is where its golden is recorded. */
export const hostsOf = (c) => c.hosts ?? ['legacy', 'new'];

/** Flat list of { id, case, role } for every case and role. */
export const expandCases = (cases) => cases.flatMap((c) => c.roles.map((role) => ({ id: goldenId(c.id, role), case: c, role })));
