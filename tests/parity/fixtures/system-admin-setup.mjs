// Fixture of the Wave 7b cases (backups, export, admin notifications): fixed ids so the paths match on both disposable databases.
// Inserted by the first notification case (idempotent). Circle A and B are the ZZ fixture circles.
export const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
export const CIRCLE_B = 'b0000000-0000-4000-8000-00000000000b';
export const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const id = (n) => `e7000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const N_SYSTEM = id(1); export const N_ATTEND = id(2); export const N_PAYMENT = id(3); export const N_DONE = id(4);
export const N_CIRCLE_A = id(5); export const N_CIRCLE_B = id(6); export const N_OWN = id(7); export const N_RESOLVE = id(8); export const N_RESOLVE_SCOPED = id(9);
export const NOTIFICATION_TABLES = ['notifications', 'notification_reads', 'audit_log'];

const OWNER = "(SELECT id FROM app_users WHERE username='zz_parity_owner')";
const row = (n, role, userId, category, status, title, circle) =>
  ` ('${id(n)}', ${role ? `'${role}'` : 'NULL'}, ${userId}, '${category}', '${status}', 'info', 'ZZ-W7 ${title}', 'body ${title}', 'zz-w7-${n}', ${circle ? `'${circle}'` : 'NULL'}, ${status === 'resolved' ? "now(), 'closed before'" : 'NULL, NULL'})`;

export const NOTIFICATION_SETUP = `
INSERT INTO notifications (id, role_scope, user_id, category, status, severity, title, body, dedupe_key, scope_circle_id, resolved_at, resolution_note) VALUES
${[
  row(1, 'admin', 'NULL', 'system', 'open', 'system', null),
  row(2, 'supervisor', 'NULL', 'attendance', 'open', 'attendance', null),
  row(3, 'admin', 'NULL', 'payment', 'open', 'payment', null),
  row(4, 'admin', 'NULL', 'system', 'resolved', 'done', null),
  row(5, 'admin', 'NULL', 'attendance', 'open', 'circle a', CIRCLE_A),
  row(6, 'admin', 'NULL', 'attendance', 'open', 'circle b', CIRCLE_B),
  row(7, null, OWNER, 'session', 'open', 'own', null),
  row(8, 'admin', 'NULL', 'schedule', 'open', 'to resolve', null),
  row(9, 'admin', 'NULL', 'attendance', 'open', 'to resolve in circle b', CIRCLE_B),
].join(',\n')}
ON CONFLICT (dedupe_key) DO NOTHING;`;
