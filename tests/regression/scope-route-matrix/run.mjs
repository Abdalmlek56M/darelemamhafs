// Route x permission x scope matrix for the legacy API, generated from the route registrations.
// Source only: no server, no database. `--strict` also fails while any known pending route is open.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { legacyRoutes } from './routes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const api = join(here, '..', '..', '..', 'backend', 'DarEltahfeez.Api');
const matrix = JSON.parse(readFileSync(join(here, 'matrix.json'), 'utf8'));
const strict = process.argv.includes('--strict');

const catalog = new Set([...readFileSync(join(here, '..', '..', '..', 'src', 'Common', 'Dar.Common', 'Domain', 'PermissionCodes.cs'), 'utf8').matchAll(/\("([a-z.]+)", "/g)].map((m) => m[1]));
const composite = new Set(['schedule.access', 'attendance.access']);
const routes = legacyRoutes(api);
const failures = [];
const fail = (message) => failures.push(message);

if (routes.length < 90) fail(`parser found only ${routes.length} routes; the route reader is broken`);
for (const code of ['users.manage', 'students.read', 'finance.read', 'attendance.edit']) {
  if (!catalog.has(code)) fail(`permission catalog reader is broken (missing ${code})`);
}

const seen = new Set();
const open = [];
for (const r of routes) {
  const where = `${r.key} (${r.file}:${r.line})`;
  if (seen.has(r.key)) fail(`duplicate route key ${r.key}`);
  seen.add(r.key);

  const unknown = r.permissions.filter((p) => !p.startsWith('(') && !catalog.has(p) && !composite.has(p));
  if (unknown.length) fail(`${where} requires unknown permission ${unknown.join(',')}`);

  const noAuth = r.permissions[0] === '(none)' || r.permissions[0] === '(anonymous)';
  const authOnly = r.permissions.length === 0;
  if (noAuth && !matrix.public.includes(r.key)) fail(`${where} has no authorization and is not listed as public`);
  if (authOnly && !matrix.authenticatedOnly.includes(r.key)) fail(`${where} allows any signed-in account and is not listed`);
  if (noAuth || authOnly) continue;

  const scoped = r.filter || r.inline;
  const allScope = r.permissions.length === 1 && r.permissions[0] === 'users.manage';
  const listed = matrix.pending[r.key] ?? matrix.global[r.key];
  if (scoped && listed) fail(`${where} is scoped now: remove it from matrix.json`);
  if (!scoped && !allScope && !listed) fail(`${where} reads or writes with no scope check and is not classified`);
  if (!scoped && matrix.pending[r.key]) open.push(`${r.key}  [task ${matrix.pending[r.key].task}]`);
}
for (const key of [...Object.keys(matrix.pending), ...Object.keys(matrix.global), ...matrix.public, ...matrix.authenticatedOnly]) {
  if (!seen.has(key)) fail(`matrix.json lists ${key} but no such route is registered`);
}

// Notifications: every alert carries its circle, and old rows are filled by an additive migration.
const roster = readFileSync(join(here, '..', '..', '..', 'src', 'Modules', 'Teaching', 'Dar.Modules.Teaching', 'Features', 'Teacher', 'RosterEndpoints.cs'), 'utf8');
if (!/"absence:\{attendanceId\}", ct,\s*session\.CircleId, teacherId\)/.test(roster)) fail('absence alerts are created without circle and teacher scope');
const backfill = readFileSync(join(here, '..', '..', '..', 'database', '050_notification_scope_backfill.sql'), 'utf8');
for (const type of ['monthly_charge', 'attendance_request', 'student_attendance', 'teacher_session']) {
  if (!backfill.includes("n.entity_type = '" + type + "'")) fail('notification scope backfill does not cover ' + type);
}
if (/\b(DROP|DELETE|TRUNCATE)\b/i.test(backfill)) fail('notification scope backfill must be additive');

// New-host routes and enrollment: scope checks that cannot be seen in the legacy route table.
const repoRoot = join(here, '..', '..', '..');
const read = (...parts) => readFileSync(join(repoRoot, ...parts), 'utf8');
const meet = join('src', 'Modules', 'Meet', 'Dar.Modules.Meet');
const attendanceRoutes = read(meet, 'LiveKit', 'LiveKitAttendanceEndpoints.cs');
const ownerAt = attendanceRoutes.indexOf('GetSessionOwnerAsync');
const suggestionsAt = attendanceRoutes.indexOf('GetSuggestionsAsync');
if (ownerAt < 0 || suggestionsAt < 0 || ownerAt > suggestionsAt) fail('attendance suggestions must check the session owner before reading anything');
const roomRoutes = read(meet, 'LiveKit', 'LiveKitRoomEndpoints.cs');
const circleRoute = roomRoutes.slice(roomRoutes.indexOf('"/circle/{circleId:guid}"'), roomRoutes.indexOf('"/{inviteCode}"'));
if (!circleRoute.includes('IsCircleMemberAsync')) fail('the room-by-circle route hands out the invite code without a membership check');
const control = read(meet, 'Features', 'Control', 'ControlEndpoints.cs');
for (const route of ['"/bot/join"', '"/bot/active"', '"/jobs/{id:guid}/stop"', '"/jobs/{id:guid}/pause"', '"/alerts"', '"/alerts/read"', '"/settings"']) {
  const line = control.split('\n').find((l) => l.includes(route)) ?? '';
  if (!line.includes('UnrestrictedAccountsOnlyFilter')) fail(`meet control route ${route} is open to restricted accounts`);
}
const circlesEndpoint = read('src', 'Modules', 'Teaching', 'Dar.Modules.Teaching', 'Features', 'Supervisor', 'CirclesEndpoint.cs');
if (!circlesEndpoint.includes('live.student_id = s.id') || !circlesEndpoint.includes('@scopeCircles')) fail('circle enrollment accepts students outside the account scope');
const legacyEnrollments = read('backend', 'DarEltahfeez.Api', 'DomainEndpoints.Enrollments.cs');
if (legacyEnrollments.split('RequireEnrollableStudentsAsync').length - 1 < 2) fail('legacy enrollment routes do not check the student against the account scope');

console.log(`routes: ${routes.length}, routes pending a scope check: ${open.length}`);
for (const line of open) console.log(`  open: ${line}`);
if (strict && open.length) fail(`${open.length} routes still have no scope check (strict mode)`);
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log('scope-route-matrix PASS');
