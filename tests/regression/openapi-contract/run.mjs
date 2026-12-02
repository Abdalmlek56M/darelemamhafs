// OpenAPI contract of the new host. Three layers:
//   1. the committed spec is well formed (references resolve, operations answer, ids are unique);
//   2. it lists exactly the routes of the new host in docs/route-catalog.json;
//   3. when DAR_OPENAPI_URL is set (full regression), it is byte-identical to what the running host serves.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { committedForm } from '../../../packages/api-client/scripts/export-openapi.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8');
const failures = [];
const fail = (message) => failures.push(message);
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const key = (method, path) => `${method.toUpperCase()} ${path.replace(/\{(\w+)(:[^}]*)?\}/g, '{$1}')}`;

const specText = read('packages', 'api-client', 'openapi.v1.json');
const spec = JSON.parse(specText);
const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
  METHODS.filter((m) => item[m]).map((m) => ({ path, method: m, operation: item[m] })));

// 1. Well formed.
const refs = [...specText.matchAll(/"\$ref":\s*"#\/components\/schemas\/([^"]+)"/g)].map((m) => m[1]);
for (const name of new Set(refs)) if (!spec.components?.schemas?.[name]) fail(`unresolved reference #/components/schemas/${name}`);
const ids = operations.map((o) => o.operation.operationId).filter(Boolean);
for (const id of ids.filter((v, i) => ids.indexOf(v) !== i)) fail(`operationId ${id} is used twice`);
for (const o of operations) {
  if (!Object.keys(o.operation.responses ?? {}).length) fail(`${key(o.method, o.path)} documents no response`);
}
if (operations.length < 100) fail(`the spec lists only ${operations.length} operations; the export is broken`);

// 2. Same routes as the catalog (a route added without a documented operation, or the reverse, fails).
const catalog = JSON.parse(read('docs', 'route-catalog.json'));
const inCatalog = new Set(catalog.routes.filter((r) => r.host === 'new').map((r) => key(r.method, r.path)));
const inSpec = new Set(operations.map((o) => key(o.method, o.path)));
for (const k of inCatalog) if (!inSpec.has(k)) fail(`route ${k} is in the catalog but not in openapi.v1.json (npm run export)`);
for (const k of inSpec) if (!inCatalog.has(k)) fail(`operation ${k} is in openapi.v1.json but not in the route catalog (extract-routes)`);

// 3. The running host serves the committed document.
const url = process.env.DAR_OPENAPI_URL;
if (url) {
  const served = committedForm(await (await fetch(`${url}/api/openapi/v1.json`)).json());
  if (served !== specText.replace(/\r\n/g, '\n')) fail('the running host serves a different contract than packages/api-client/openapi.v1.json (npm run export)');
} else {
  console.log('live host comparison not run (DAR_OPENAPI_URL not set; the full regression sets it)');
}

console.log(`operations: ${operations.length}, catalog routes (new host): ${inCatalog.size}`);
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('openapi-contract PASS');
