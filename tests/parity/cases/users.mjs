// Wave 6 reads: GET /api/admin/users (users.manage). The list holds the role accounts the seed made, with their permissions and scope ids.
export const cases = [
  { id: 'admin-users', method: 'GET', path: '/api/admin/users', roles: ['owner', 'userAdmin', 'manager', 'finance', 'anonymous'], ignorePaths: ['$[].createdAt'] },
  { id: 'admin-users-paged', method: 'GET', path: '/api/admin/users?page=2&pageSize=3', roles: ['owner'], ignorePaths: ['$[].createdAt'] },
  { id: 'admin-users-page-past-end', method: 'GET', path: '/api/admin/users?page=50&pageSize=5', roles: ['owner'] },
  { id: 'admin-users-bad-paging', method: 'GET', path: '/api/admin/users?page=0&pageSize=1000', roles: ['owner'], ignorePaths: ['$[].createdAt'] },
];
