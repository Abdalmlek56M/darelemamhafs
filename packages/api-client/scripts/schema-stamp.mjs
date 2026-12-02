// Ties src/schema.d.ts to the contract it was generated from, without needing any package:
//   node scripts/schema-stamp.mjs stamp   after openapi-typescript ran (npm run generate does this)
//   node scripts/schema-stamp.mjs check   fails when openapi.v1.json or schema.d.ts changed alone
// The first line of schema.d.ts records the hash of the spec and of the generated body, so a stale
// or hand-edited schema is caught by the frontend build and by the regression suite on any machine.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MARK = '// contract-hash';
const sha = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);

/** The schema text without its stamp line. */
export function bodyOf(schemaText) {
  return schemaText.startsWith(MARK) ? schemaText.slice(schemaText.indexOf('\n') + 1) : schemaText;
}

/** The stamp line for a spec text and a schema body. */
export const stampFor = (specText, body) => `${MARK} spec=${sha(specText)} body=${sha(body)}`;

/** Problems between the committed spec and schema (empty array = consistent). */
export function problems(specText, schemaText) {
  if (!schemaText.startsWith(MARK)) return ['schema.d.ts has no contract-hash line: run npm run generate in packages/api-client'];
  const body = bodyOf(schemaText);
  const expected = stampFor(specText, body);
  const actual = schemaText.slice(0, schemaText.indexOf('\n')).replace(/\r$/, '');
  if (actual === expected) return [];
  const [, spec, written] = /spec=(\w+) body=(\w+)/.exec(actual) ?? [];
  const out = [];
  if (spec !== sha(specText)) out.push('openapi.v1.json changed but schema.d.ts was not regenerated (npm run generate)');
  if (written !== sha(body)) out.push('schema.d.ts was edited by hand (regenerate it instead)');
  return out;
}

function run(mode) {
  const specPath = join(root, 'openapi.v1.json');
  const schemaPath = join(root, 'src', 'schema.d.ts');
  const specText = readFileSync(specPath, 'utf8');
  const schemaText = readFileSync(schemaPath, 'utf8');
  if (mode === 'stamp') {
    const body = bodyOf(schemaText);
    writeFileSync(schemaPath, `${stampFor(specText, body)}\n${body}`);
    return 0;
  }
  const found = problems(specText, schemaText);
  found.forEach((p) => console.error(`api-client schema is stale: ${p}`));
  if (!found.length) console.log('api-client schema matches openapi.v1.json');
  return found.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(run(process.argv[2] ?? 'check'));
