// Route catalog guard: every route registered in code has a row in docs/route-catalog.json and the
// extractor itself behaves. Source only: no server, no database.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalog, diffRouteKeys, routeKey } from '../../parity/lib/catalog.mjs';
import { newHostRoutes } from '../../parity/lib/new-host-routes.mjs';
import { pathPattern } from '../../parity/lib/coverage.mjs';
import { MethodIndex, TableReader } from '../../parity/lib/tables-touched.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const failures = [];
const fail = (message) => failures.push(message);
const expect = (condition, message) => { if (!condition) fail(message); };

// 1. The reader follows an extension method back to the group that calls it, and joins the permissions.
const sources = [
  { path: 'Module.cs', text: 'app.MapGroup("/api/v1/demo").RequireAuthorization("demo.read"); var g = app.MapGroup("/api/v1/demo").WithTags("x"); g.MapThing();' },
  { path: 'Thing.cs', text: 'public static class T { public static RouteGroupBuilder MapThing(this RouteGroupBuilder group) { group.MapGet("/{id:guid}", H).RequireAuthorization(Perm.Edit); group.MapPost("", H).AllowAnonymous(); return group; } }\n  const string Edit = "demo.edit";' },
];
const found = newHostRoutes(sources);
expect(found.routes.length === 2 && found.unparsed === 0, `fixture: expected 2 routes, got ${found.routes.length} (unparsed ${found.unparsed})`);
const byKey = Object.fromEntries(found.routes.map((r) => [`${r.method} ${r.path}`, r]));
expect(byKey['GET /api/v1/demo/{id:guid}']?.auth.permissions.join() === 'demo.edit', 'fixture: constant permission was not resolved');
expect(byKey['POST /api/v1/demo']?.auth.anonymous === true, 'fixture: AllowAnonymous was not read');

const nested = newHostRoutes([
  { path: 'Upper.cs', text: 'var svc = app.MapGroup("/service"); svc.MapOperations();' },
  { path: 'Lower.cs', text: 'internal static RouteGroupBuilder MapOperations(this RouteGroupBuilder group) { group.MapPost("/record", Record); return group; }' },
]);
expect(nested.routes[0]?.path === '/service/record', 'internal extension must retain its group prefix');

// 2. A route registered in a form the reader cannot parse is counted, not silently ignored.
expect(newHostRoutes([{ path: 'X.cs', text: 'app.MapGet(PathConst, H);' }]).unparsed === 1, 'fixture: unparsed registration not counted');

// 3. Path matching: parameters become wildcards, a longer path does not match a shorter route.
expect(pathPattern('/api/students/{id}/history').test('fetch(`/api/students/${id}/history`)'), 'path pattern misses a template literal');
expect(!pathPattern('/api/students').test("get('/api/students/summary')"), 'path pattern matches a longer path');

// 4. Tables: reads and writes are found through the called methods and their SQL constants.
const repoText = [
  'class Repo {',
  '  const string QuerySql = "SELECT 1 FROM circles";',
  '  public static Task A() { return B(); }',
  '  static Task B() { var x = "INSERT INTO students(a) VALUES(1)"; return Run(QuerySql); }',
  '}',
].join(String.fromCharCode(10));
const code = [{ path: 'R.cs', text: repoText }];
const touched = new TableReader(new MethodIndex(code), new Set(['circles', 'students'])).tablesOf('Repo.A()');
expect(touched.written.join() === 'students' && touched.read.join() === 'circles', `tables: got ${JSON.stringify(touched)}`);

// 5. The key diff names an added route.
const fakeRow = { host: 'new', method: 'GET', path: '/api/v1/added' };
expect(diffRouteKeys({ routes: [] }, { routes: [fakeRow] }).missing.join() === routeKey(fakeRow), 'diff does not report an added route');

// 6. The committed catalog matches the code.
const committed = JSON.parse(readFileSync(join(root, 'docs', 'route-catalog.json'), 'utf8'));
const current = buildCatalog(root);
const diff = diffRouteKeys(committed, current);
for (const key of diff.missing) fail(`route in code but not in docs/route-catalog.json: ${key} (run node tests/parity/extract-routes.mjs)`);
for (const key of diff.extra) fail(`route in docs/route-catalog.json but not in code: ${key} (run node tests/parity/extract-routes.mjs)`);
expect(current.unparsed === 0, `${current.unparsed} Map* registrations were not understood by the reader`);
// The former host was retired. Check its historical catalog separately and guard the active routes.
const archived = JSON.parse(readFileSync(join(root, 'docs', 'archive', 'route-catalog.json'), 'utf8'));
expect(archived.routes.filter(r => r.host === 'legacy').length >= 100, 'legacy archive is incomplete');
expect(!existsSync(join(root, 'backend', 'DarEltahfeez.Api')), 'legacy host has returned and needs coverage');
expect(current.counts.legacy === 0 && current.counts.new >= 299, `reader looks broken: ${JSON.stringify(current.counts)}`);
const keys = current.routes.map(routeKey);
expect(new Set(keys).size === keys.length, 'duplicate route rows');
for (const r of current.routes) {
  expect(existsSync(join(root, r.file)), `${routeKey(r)} points at a missing file ${r.file}`);
  expect(['anonymous', 'authenticated', 'permissions', 'undeclared'].includes(r.auth.mode), `${routeKey(r)} has no auth mode`);
}
expect(existsSync(join(root, 'docs', 'route-catalog.md')), 'docs/route-catalog.md is missing');

console.log(`routes: ${current.counts.legacy} legacy, ${current.counts.new} new`);
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('route-catalog PASS');
