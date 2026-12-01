// Source guard: every route that changes another account must go through the shared authority rule.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const users = read('backend/DarEltahfeez.Api/AuthEndpoints.AdminUsers.cs');

for (const route of ['users.MapPut("/{id:guid}", ', 'users.MapPut("/{id:guid}/access"', 'users.MapDelete("/{id:guid}"']) {
  const start = users.indexOf(route);
  assert.ok(start >= 0, `route not found: ${route}`);
  const next = users.indexOf('\n        users.Map', start + 10);
  const body = users.slice(start, next < 0 ? users.length : next);
  assert.match(body, /RequireAuthorityOverAsync\(principal, db, id, ct\)/, `${route} must check authority over the target`);
}

const helpers = read('backend/DarEltahfeez.Api/AuthEndpoints.Helpers.cs');
assert.match(helpers, /AccountAuthority\.CanManage/, 'the legacy helper must use the shared rule');

const email = read('src/Modules/Identity/Dar.Modules.Identity/Features/SetUserEmail/SetUserEmail.cs');
assert.match(email, /AccountAuthority\.CanManage/, 'SetUserEmail must use the shared rule');
const repo = read('src/Modules/Identity/Dar.Modules.Identity/Persistence/IdentityRepository.cs');
assert.match(repo, /SET email=@email, google_subject=NULL/, 'changing the e-mail must clear the Google link');

const teachers = read('backend/DarEltahfeez.Api/DomainEndpoints.Teachers.cs');
assert.match(teachers, /AccountAuthority\.NotHeld\(.*TeacherAccountPermissions/, 'teacher account bundle must be checked against the creator');

console.log('Account authority source guard: PASS');
