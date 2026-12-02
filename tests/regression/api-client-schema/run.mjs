// The generated client types must come from the committed contract. Source only: no server, no
// database, no packages (the check is a hash, so it runs wherever the repository is checked out).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bodyOf, problems, stampFor } from '../../../packages/api-client/scripts/schema-stamp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const failures = [];
const expect = (condition, message) => { if (!condition) failures.push(message); };

// The committed pair is consistent.
const spec = read('packages', 'api-client', 'openapi.v1.json');
const schema = read('packages', 'api-client', 'src', 'schema.d.ts');
const found = problems(spec, schema);
for (const p of found) failures.push(`committed contract: ${p}`);

// Each way of going stale is caught, and line endings do not matter.
const body = bodyOf(schema);
const stamped = (s, b) => `${stampFor(s, b)}\n${b}`;
expect(problems('{"a":1}', stamped('{"a":1}', 'types')).length === 0, 'a fresh stamp is reported stale');
expect(problems('{"a":1}', stamped('{"a":1}', 'types').replace(/\n/g, '\r\n')).length === 0, 'CRLF line endings change the verdict');
expect(problems('{"a":2}', stamped('{"a":1}', 'types'))[0]?.includes('openapi.v1.json changed'), 'a changed spec was not noticed');
expect(problems('{"a":1}', stamped('{"a":1}', 'types') + '\nexport const x = 1;')[0]?.includes('edited by hand'), 'a hand edit of the schema was not noticed');
expect(problems('{"a":1}', 'no stamp here')[0]?.includes('no contract-hash'), 'a missing stamp was not noticed');
expect(body.length > 1000 && body.includes('export interface paths'), 'schema.d.ts does not look like generated types');

// The frontend refuses to build or typecheck against a stale schema, and has no runtime dependency on the client.
const frontend = JSON.parse(read('frontend', 'package.json'));
for (const script of ['build', 'build:desktop', 'typecheck']) {
  expect(frontend.scripts[script].startsWith('npm run check:api-schema &&'), `frontend ${script} does not check the api-client schema first`);
}
expect(!JSON.stringify(frontend.dependencies).includes('api-client'), 'frontend must use the generated types only (type import), not a runtime package');
expect(read('frontend', 'tsconfig.app.json').includes('@dar/api-client'), 'frontend tsconfig lacks the @dar/api-client type alias');

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('api-client-schema PASS');
