// Mock API for the UI sweep. Test accounts only: no real passwords, nothing leaves the machine.
// Modes: ok (populated), empty (lists are empty), error (every API call fails with 500).
const ADMIN_PERMS = ['dashboard.read', 'students.read', 'students.create', 'students.edit', 'teachers.read', 'teachers.create', 'teachers.edit', 'circles.read', 'circles.create', 'circles.edit', 'schedule.read', 'schedule.edit', 'attendance.read', 'attendance.edit', 'finance.read', 'finance.create', 'finance.edit', 'users.manage', 'settings.manage', 'meet.view', 'trash.manage', 'backup.manage', 'audit.read', 'exports.manage', 'account.password.self']
export const ROLES = {
  anon: null,
  admin: { id: 'a1', username: 'test_admin', displayName: 'مدير تجريبي', permissionCodes: ADMIN_PERMS, permissions: ADMIN_PERMS },
  supervisor: { id: 's1', username: 'test_sup', displayName: 'مشرفة تجريبية', teacherId: null, permissionCodes: ['supervisor.portal', 'supervisor.live', 'supervisor.absences', 'supervisor.circles.read', 'supervisor.students.read', 'supervisor.students.notes', 'supervisor.students.create', 'supervisor.teachers.read', 'supervisor.teachers.notes', 'requests.review', 'unpaid.access', 'communication.access', 'attendance.correct', 'account.password.self'] },
  teacher: { id: 't1', username: 'test_teacher', displayName: 'معلمة تجريبية', teacherId: 'tt1', permissionCodes: ['teacher.portal', 'teacher.attendance', 'teacher.students.read', 'teacher.calendar', 'teacher.history.self', 'teacher.requests', 'teacher.earnings.self', 'account.password.self'] },
  student: { id: 'u9', username: 'test_student', displayName: 'طالب تجريبي بإسم طويل جدًا لاختبار القص والالتفاف', permissionCodes: ['account.password.self'] },
  guardian: { id: 'g1', username: 'test_guardian', displayName: 'ولي أمر تجريبي', permissionCodes: ['guardian.portal', 'account.password.self'] },
}
for (const r of Object.values(ROLES)) if (r && !r.permissions) r.permissions = r.permissionCodes

const students = ['أحمد محمد علي', 'فاطمة الزهراء عبد الرحمن إبراهيم السيد المصري الطويل', 'Omar', 'م'].map((fullName, i) => ({ id: `st${i}`, studentCode: `S-${i}`, fullName, ageYears: 9 + i, phone: '01000000000', guardianName: 'ولي الأمر', guardianPhone: '01000000001', joinedOn: '2026-01-01', status: 'active', notes: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', circleNames: 'حلقة النور', currentMonthDue: 200, currentMonthPaid: 100, currentMonthPaymentStatus: 'partial', gender: 'female' }))
const teachers = [{ id: 'tt1', teacherCode: 'T-1', fullName: 'الأستاذة سمية', phone: '01000000002', hourlyRate: 40, status: 'active', notes: null, circleNames: 'حلقة النور، حلقة الفجر', circleCount: 2, gender: 'female' }]
const circles = [{ id: 'c1', circleCode: 'C-1', name: 'حلقة النور', teacherId: 'tt1', teacherName: 'الأستاذة سمية', monthlyFee: 200, scheduleText: null, isActive: true, activeStudentCount: 4, startsOn: '2026-01-01', circleType: 'group', isChildren: false }]
const slots = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: `sl${d}`, circleId: 'c1', circleName: 'حلقة النور', teacherId: 'tt1', teacherName: 'الأستاذة سمية', dayOfWeek: d, startsAt: '17:00:00', durationMinutes: 60, isActive: true, circleIsActive: true }))
const today = { teacher: { id: 'tt1', name: 'سمية', hourlyRate: 40 }, date: new Date().toISOString().slice(0, 10), dayOfWeek: new Date().getDay(), currentSlotId: null, nextSlotId: 'x1', slots: [
  { id: 'x1', circleId: 'c1', circleName: 'حلقة النور للمستوى المتقدم', startsAt: '17:00:00', endsAt: '18:00:00', durationMinutes: 60, studentCount: 5, canStart: true, isCurrent: false, isNext: true, minutesUntilStart: 20, lateMinutes: 0, sessionId: null, sessionStatus: null, startedAt: null, endedAt: null, actualDurationMinutes: null, payableDurationMinutes: null, payBasis: null, overtimeMinutes: 0, undertimeMinutes: 0, note: null },
  { id: 'x2', circleId: 'c2', circleName: 'حلقة الفجر', startsAt: '19:00:00', endsAt: '20:00:00', durationMinutes: 60, studentCount: 3, canStart: false, isCurrent: false, isNext: false, minutesUntilStart: 140, lateMinutes: 0, sessionId: null, sessionStatus: null, startedAt: null, endedAt: null, actualDurationMinutes: null, payableDurationMinutes: null, payBasis: null, overtimeMinutes: 0, undertimeMinutes: 0, note: null }] }

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
const paged = (items) => ({ data: items, meta: { total: items.length, page: 1, pageSize: 25 } })

/** Returns a Playwright fulfill() object for an API call, or null to let it fall through to a 404. */
export function respond(role, mode, urlStr, method) {
  const url = new URL(urlStr)
  const p = url.pathname
  const me = ROLES[role]
  if (p === '/api/setup/status') return json({ needsInitialAdmin: false })
  if (p === '/api/branding') return json({ brandName: 'دار الإمام حفص لتحفيظ القرآن', logoDataUrl: null, facebookUrl: null, tiktokUrl: null, whatsappUrl: 'https://wa.me/200000000000' })
  if (p === '/api/auth/config') return json({ turnstileEnabled: false })
  if (p === '/api/auth/me' || p === '/api/v1/auth/me') return me && (p === '/api/v1/auth/me' || role === 'admin') ? json(me) : json({ message: 'unauthorized' }, 401)
  if (['/api/auth/login', '/api/v1/auth/password'].includes(p)) return me ? json(me) : json({ message: 'بيانات الدخول غير صحيحة.' }, 401)
  if (mode === 'error') return json({ message: 'server error' }, 500)
  if (method !== 'GET') return json({ success: true, id: 'new', status: 'ok' })
  const list = (items) => json(mode === 'empty' ? [] : items)
  if (p === '/api/students') return list(students)
  if (p === '/api/teachers') return list(teachers)
  if (p === '/api/circles') return list(circles)
  if (p === '/api/schedule-slots') return list(slots)
  if (p === '/api/admin/users') return list([])
  if (p === '/api/admin/requests') return json(paged([]))
  if (p === '/api/admin/notifications') return json({ ...paged([]), data: { items: [], counts: { unread: mode === 'empty' ? 0 : 2, open: 0 } } })
  if (p === '/api/v1/rooms/home' || p.startsWith('/api/v1/rooms')) return json({ rooms: mode === 'empty' ? [] : [{ title: 'حلقة الفجر', circleName: 'حلقة ١', participants: 3, canEnter: true, joinPath: '/room/abc' }, { title: 'حلقة مغلقة', circleName: 'حلقة ٢', participants: 1, canEnter: false, joinPath: null }] })
  if (p === '/api/v1/teacher/today') return json(mode === 'empty' ? { ...today, slots: [], nextSlotId: null } : today)
  if (p === '/api/v1/teacher/earnings') return json({ totals: { payable: 1200, sessions: 12, minutes: 720 }, sessions: [] })
  if (p === '/api/v1/teacher/requests' || p === '/api/v1/supervisor/requests') return json({ count: 0, requests: [] })
  if (p === '/api/v1/notifications' || p.startsWith('/api/v1/notifications')) return json({ count: 0, unread: mode === 'empty' ? 0 : 2, notifications: [] })
  if (p === '/api/v1/assistant/ask') return json({ reply: 'تمام' })
  return null
}
