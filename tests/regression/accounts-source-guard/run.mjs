// Source guard for wave 2 account and session rules. Reads the code only: no server, no database.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('N-SEC-08 legacy logout revokes the session on the server', () => {
  const auth = read('backend/DarEltahfeez.Api/AuthEndpoints.cs');
  const start = auth.indexOf('"/api/auth/logout"');
  assert.ok(start > 0, 'logout route not found');
  const body = auth.slice(start, auth.indexOf('MapAdminUsers(app)', start));
  assert.match(body, /RevokeSessionsAsync\(db, GetActorId\(principal\), ct\)/);
  assert.match(read('backend/DarEltahfeez.Api/AuthEndpoints.Session.cs'), /SET session_version=session_version\+1 WHERE id=@id/);
});

check('N-SEC-10 legacy password change needs the self-password permission and the auth rate limit', () => {
  const auth = read('backend/DarEltahfeez.Api/AuthEndpoints.cs');
  const start = auth.indexOf('"/api/auth/change-password"');
  const end = auth.indexOf('"/api/auth/me"', start);
  assert.match(auth.slice(start, end), /\.RequireAuthorization\("account\.password\.self"\)\.RequireRateLimiting\("auth"\)/);
});

check('N-SEC-11 OTP attempts are counted by one conditional statement before the code is checked', () => {
  const repo = read('src/Modules/Identity/Dar.Modules.Identity/Persistence/IdentityRepository.cs');
  assert.match(repo, /SET attempts=attempts\+1\s+WHERE id=@otpId AND consumed_at IS NULL AND expires_at>now\(\) AND attempts<max_attempts\s+RETURNING id/);
  const handler = read('src/Modules/Identity/Dar.Modules.Identity/Features/VerifyEmailOtp/VerifyEmailOtp.cs');
  assert.ok(handler.indexOf('TryReserveOtpAttemptAsync') > 0 && handler.indexOf('TryReserveOtpAttemptAsync') < handler.indexOf('codeHasher.Verify'));
  assert.doesNotMatch(handler, /otp\.Attempts/);
});

check('N-SEC-12 the e-mail address is not written to the log', () => {
  assert.doesNotMatch(read('src/Modules/Identity/Dar.Modules.Identity/Infrastructure/EmailQueue.cs'), /\{Email\}/);
});

check('N-SEC-13 client audit events go through the fixed schema', () => {
  const endpoints = read('backend/DarEltahfeez.Api/SystemAdminEndpoints.AuditTrash.cs');
  assert.match(endpoints, /ClientAuditEvent\.TryClean\(request\.Details\)/);
  assert.doesNotMatch(endpoints, /Details\.Value\.GetRawText\(\)/);
});

check('SUP-02/03 create and edit write the scope inside the same transaction and ignore trashed circles', () => {
  const users = read('backend/DarEltahfeez.Api/AuthEndpoints.AdminUsers.cs');
  const post = users.slice(users.indexOf('users.MapPost("",'), users.indexOf('users.MapPut("/{id:guid}"'));
  assert.match(post, /ReplaceScopesAsync\(connection, transaction[\s\S]*CommitAsync/);
  const put = users.slice(users.indexOf('users.MapPut("/{id:guid}"'), users.indexOf('users.MapPut("/{id:guid}/access"'));
  assert.match(put, /ApplyAccessAsync\(connection, transaction[\s\S]*CommitAsync/);
  assert.match(read('backend/DarEltahfeez.Api/AuthContracts.cs'), /AdminUserWriteRequest\([^)]*Guid\[\]\? ScopeCircleIds = null/);
  const scopes = read('backend/DarEltahfeez.Api/AuthEndpoints.UserScopes.cs');
  assert.match(scopes, /if \(!reader\.GetBoolean\(1\)\) live\.Add/);
  const hook = read('frontend/src/application/useUserActions.ts');
  assert.doesNotMatch(hook, /\/access`/);
});

check('N-SEC-02 the enforcement sweep re-asks the host rule for every host seat and removes the stale ones', () => {
  const dir = 'src/Modules/Meet/Dar.Modules.Meet/';
  assert.match(read(dir + 'LiveKit/LiveKitEnforcementService.cs'), /LiveKitHostSeatEnforcer>\(\)\.SweepAsync/);
  assert.match(read(dir + 'LiveKit/HostSeatJudge.cs'), /LiveKitRoomPolicy\.IsHostUser\(/);
  const sweep = read(dir + 'LiveKit/LiveKitHostSeatEnforcer.cs');
  assert.match(sweep, /StillHost[\s\S]*DemoteAsync[\s\S]*RemoveParticipantAsync/);
  assert.match(read(dir + 'LiveKit/LiveKitHostSeatRepository.cs'), /ScopeLoader\.LoadAsync/);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`PASS: ${name}`); }
  catch (error) { failed++; console.error(`FAIL: ${name}: ${String(error.message).split('\n')[0]}`); }
}
console.log(failed === 0 ? 'DAR_TEST_RESULT=PASS' : 'DAR_TEST_RESULT=FAIL');
process.exit(failed === 0 ? 0 : 1);
