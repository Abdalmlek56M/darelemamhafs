// Wave 1: health and the permission catalog. `service` and `stage` name the host and its build, so they
// are different by design and ignored (every other key and the status must match).
export const cases = [
  { id: 'health', method: 'GET', path: '/health', roles: ['anonymous'] },
  { id: 'health-details', method: 'GET', path: '/api/health/details', roles: ['owner', 'supervisor', 'anonymous'], ignoreKeys: ['service', 'stage'] },
  { id: 'admin-permissions', method: 'GET', path: '/api/admin/permissions', roles: ['owner', 'finance', 'supervisor', 'anonymous'] },
];
