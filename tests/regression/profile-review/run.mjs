import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { assertSafeTargets, login, request, requireEnv } from '../../lib/index.mjs'

requireEnv(['Q6_NEW_URL', 'Q6_SETUP_TOKEN', 'Q6_PASSWORD'])
const base = process.env.Q6_NEW_URL
assertSafeTargets({ urls: [base], label: 'profile-review' })
const password = process.env.Q6_PASSWORD
const adminName = 'profile_admin'
const setup = await request(base, '', 'POST', '/api/setup/admin',
  { username: adminName, password, displayName: 'Profile Admin' },
  { origin: base, 'X-Setup-Token': process.env.Q6_SETUP_TOKEN })
assert.ok([200, 409].includes(setup.status), 'setup ' + setup.status)
const admin = await login(base, adminName, password)
async function call(cookie, method, path, body, status = 200) {
  const result = await request(base, cookie, method, path, body, { origin: base })
  assert.equal(result.status, status, method + ' ' + path + ' returned ' + result.status)
  return result.json
}
const users = '/api/admin/users'
const profile = '/api/v1/auth/me/profile'
const add = async (roleCode) => {
  const username = 'profile_' + randomUUID().slice(0, 8)
  const { id } = await call(admin, 'POST', users, {
    username, password, displayName: 'Test Member', isActive: true, roleCode
  }, 201)
  return { id, cookie: await login(base, username, password, '/api/v1/auth/password') }
}
const member = await add('guardian')
const other = await add('student')
const path = users + '/' + member.id + '/profile-review'
const get = (who) => call(who.cookie, 'GET', profile)
const before = await get(member)
assert.equal(before.profileCompleted, false)
await call(other.cookie, 'POST', path, {}, 403)
const ask = () => call(admin, 'POST', path, {})
await Promise.all([ask(), ask()])
const notice = await get(member)
assert.ok(notice.reviewRequestedAt)
assert.equal((await get(other)).reviewRequestedAt, null)
await ask()
assert.equal((await get(member)).revision, notice.revision)
const valid = { firstName: 'منى', middleName: 'محمد', lastName: 'علي', country: 'مصر',
  nationality: 'مصرية', dateOfBirth: '1999-04-02', phone: '+12025550111',
  isWhatsappConfirmed: true, nativeLanguage: 'العربية', maritalStatus: 'prefer_not_to_say', gender: 'female' }
const save = (who, rev, status, data = valid) =>
  call(who.cookie, 'PUT', profile, { ...data, revision: rev }, status)
await save(member, before.revision, 409)
await save(other, notice.revision, 409)
await save(member, notice.revision, 422, { ...valid, country: '' })
await save(member, notice.revision, 422, { ...valid, gender: '' })
assert.ok((await get(member)).reviewRequestedAt)
await save(member, notice.revision, 200)
const current = await get(member)
assert.equal(current.reviewRequestedAt, null)
assert.equal(current.profileCompleted, true)
await save(member, notice.revision, 409)
await ask()
const again = await get(member)
assert.equal(again.profileCompleted, true)
assert.ok(again.reviewRequestedAt)
const listed = await call(admin, 'GET', users)
assert.ok(listed.find(x => x.id === member.id).reviewRequestedAt)
await save(member, again.revision, 200)
assert.equal((await get(member)).reviewRequestedAt, null)
const staff = await call(admin, 'GET', '/api/auth/my-profile')
assert.equal(staff.username, adminName)
await call(admin, 'POST', users + '/' + staff.id + '/profile-review', {}, 409)
const matches = await call(admin, 'GET', users + '?page=1&pageSize=2&search=' + encodeURIComponent(before.username))
assert.deepEqual(matches.map(x => x.id), [member.id])
const signup = await call('', 'POST', '/api/v1/auth/register', {
  ...valid, accountType: 'student', password, email: randomUUID() + '@example.invalid', gender: 'female'
}, 201)
const enrolled = await call(admin, 'GET', users + '?search=' + encodeURIComponent(signup.username))
assert.equal(enrolled.find(x => x.id === signup.id).gender, 'female')
console.log('Profile review flow passed')
