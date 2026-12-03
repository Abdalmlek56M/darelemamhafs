// The accounts every parity run needs: one per role, created on the disposable database only.
// `permissions: 'all'` means every code the host lists at /api/admin/permissions.
export const ROLES = {
  owner: { username: 'zz_parity_owner', permissions: 'all' },
  finance: { username: 'zz_parity_finance', permissions: ['dashboard.read', 'finance.read', 'finance.create', 'reports.finance'] },
  supervisor: { username: 'zz_parity_supervisor', permissions: ['dashboard.read', 'students.read', 'circles.read', 'supervisor.portal', 'supervisor.live'] },
  attendance: { username: 'zz_parity_attendance', permissions: ['dashboard.read', 'attendance.read'] },
  // Same rights as finance plus attendance, but only circle A of the ZZ fixture (scope row added by the seed).
  scoped: { username: 'zz_parity_scoped', permissions: ['dashboard.read', 'finance.read', 'finance.create', 'attendance.read', 'students.read'] },
  // Wave 2 academic and audit routes. `manager` holds every code except users.manage (so scope rows can bind it),
  // `scopedManager` the same limited to circle A, `academic` reads the roster and attendance but sees no money.
  manager: { username: 'zz_parity_manager', permissions: 'all-but-users-manage' },
  scopedManager: { username: 'zz_parity_scoped_manager', permissions: 'all-but-users-manage' },
  academic: { username: 'zz_parity_academic', permissions: ['dashboard.read', 'students.read', 'teachers.read', 'circles.read', 'schedule.read', 'attendance.read', 'audit.read'] },
  // Wave 2 writes: may create and edit the roster and the schedule but has no money rights (finance.read / finance.edit).
  editor: { username: 'zz_parity_editor', permissions: ['dashboard.read', 'students.read', 'students.create', 'students.edit', 'teachers.read', 'teachers.create', 'teachers.edit', 'circles.read', 'circles.create', 'circles.edit', 'schedule.read', 'schedule.edit'] },
  // Wave 3 enrollments: may enroll and change enrollments but has no money rights and no circles.edit (cannot open a closed circle).
  enroller: { username: 'zz_parity_enroller', permissions: ['dashboard.read', 'students.read', 'students.edit', 'circles.read'] },
  // Wave 4 attendance: may mark and correct attendance but sees no money (no finance.read), so rate and pay stay hidden.
  attendanceEditor: { username: 'zz_parity_attendance_editor', permissions: ['dashboard.read', 'attendance.read', 'attendance.edit'] },
  // Wave 6 users: may manage accounts but holds only a few codes, so "grant what you do not hold" and "edit a stronger account" are refused.
  userAdmin: { username: 'zz_parity_user_admin', permissions: ['dashboard.read', 'users.manage', 'students.read', 'finance.read'] },
  // Wave 6 trash and audit actions: may use the trash and restore audit values, but holds no delete, edit or money permission.
  trashClerk: { username: 'zz_parity_trash_clerk', permissions: ['dashboard.read', 'trash.manage', 'audit.read', 'audit.restore', 'exports.manage'] },
  anonymous: { username: null, permissions: [] },
};
export const ROLE_NAMES = Object.keys(ROLES);
