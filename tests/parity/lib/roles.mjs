// The accounts every parity run needs: one per role, created on the disposable database only.
// `permissions: 'all'` means every code the host lists at /api/admin/permissions.
export const ROLES = {
  owner: { username: 'zz_parity_owner', permissions: 'all' },
  finance: { username: 'zz_parity_finance', permissions: ['dashboard.read', 'finance.read', 'finance.create', 'reports.finance'] },
  supervisor: { username: 'zz_parity_supervisor', permissions: ['dashboard.read', 'students.read', 'circles.read', 'supervisor.portal', 'supervisor.live'] },
  attendance: { username: 'zz_parity_attendance', permissions: ['dashboard.read', 'attendance.read'] },
  // Same rights as finance plus attendance, but only circle A of the ZZ fixture (scope row added by the seed).
  scoped: { username: 'zz_parity_scoped', permissions: ['dashboard.read', 'finance.read', 'finance.create', 'attendance.read', 'students.read'] },
  anonymous: { username: null, permissions: [] },
};
export const ROLE_NAMES = Object.keys(ROLES);
