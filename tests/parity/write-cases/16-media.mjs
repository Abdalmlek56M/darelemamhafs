// Wave 6 writes, media: POST /api/payments/with-receipt (multipart), GET /api/payments/{id}/receipt, PUT /api/admin/settings (logo),
// GET /api/branding and /api/admin/settings, PUT and GET /api/auth/profile/avatar and the media maintenance pair. The fixture
// (fixtures/media-write-setup.mjs) holds receipts that still live only in the old database column, so the first read of each migrates it.
// An image answer is compared by size and SHA-256. Both hosts share one media root, so the files they write are the same files.
import { CHARGE_A, CHARGE_B, JPEG, MEDIA_SETUP, MEDIA_TABLES, MISSING, PAY_BYTES_A, PAY_BYTES_B, PAY_BYTES_HASH, PAY_NONE, PAY_TRASHED, PNG, WEBP } from '../fixtures/media-write-setup.mjs';

const WRITERS = ['manager', 'scopedManager', 'finance', 'scoped', 'editor', 'anonymous'];
const READERS = ['manager', 'scopedManager', 'finance', 'scoped', 'academic', 'anonymous'];
const SETTINGS = ['owner', 'manager', 'finance', 'anonymous'];
const file = (bytes, type = 'image/png', name = 'receipt.png') => ({ field: 'receipt', name, type, base64: bytes.toString('base64') });
const upload = (id, fields, receipt, roles = ['manager'], extra = {}) => ({
  id, method: 'POST', path: '/api/payments/with-receipt', form: { fields: { monthlyChargeId: CHARGE_A, amount: '10', ...fields }, file: receipt },
  roles, writes: true, tables: MEDIA_TABLES, ...extra,
});
const read = (id, payment, query = '', roles = ['manager']) => ({ id, method: 'GET', path: `/api/payments/${payment}/receipt${query}`, roles, writes: true, tables: MEDIA_TABLES });
const dataUrl = (bytes, type = 'image/png') => `data:${type};base64,${bytes.toString('base64')}`;
const settings = (extra = {}) => ({ brandName: 'ZZ Brand', logoDataUrl: null, clearLogo: false, facebookUrl: '', tiktokUrl: '', whatsappUrl: '', trashRetentionDays: 30, ...extra });
const put = (id, body, roles = ['owner'], extra = {}) => ({ id, method: 'PUT', path: '/api/admin/settings', body, roles, writes: true, tables: MEDIA_TABLES, ...extra });
const avatar = (id, body, roles = ['owner']) => ({ id, method: 'PUT', path: '/api/auth/profile/avatar', body, roles, writes: true, tables: MEDIA_TABLES });
const get = (id, path, roles = ['owner'], extra = {}) => ({ id, method: 'GET', path, roles, writes: true, tables: MEDIA_TABLES, ...extra });
const oversize = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)]);

export const cases = [
  // Receipt upload: three image types, the form texts, the idempotency key, refusals, scope.
  upload('receipt-create-png', { method: 'cash', reference: 'ZZ-R1', note: 'ZZ note' }, file(PNG), ['manager'], { setupSql: MEDIA_SETUP }),
  upload('receipt-create-jpeg', {}, file(JPEG, 'image/jpeg', 'r.jpg')),
  upload('receipt-create-webp', {}, file(WEBP, 'image/webp', 'r.webp')),
  upload('receipt-create-type-upper-case', {}, file(PNG, 'IMAGE/PNG')),
  upload('receipt-create-texts-trimmed', { method: '  bank  ', reference: '  ZZ-R2 ', note: '  ' }, file(PNG)),
  upload('receipt-create-name-with-path', {}, file(PNG, 'image/png', '../../x/evil.png')),
  upload('receipt-create-unicode-name', {}, file(PNG, 'image/png', 'إيصال ١.png')),
  upload('receipt-create-rounds-amount', { amount: '10.005' }, file(PNG)),
  upload('receipt-create-exact-rest', { amount: '1' }, file(PNG)),
  upload('receipt-create-keyed', { amount: '3' }, file(PNG), ['manager'], { headers: { 'Idempotency-Key': 'zz-rcpt-key-1' } }),
  upload('receipt-create-keyed-replay', { amount: '3' }, file(PNG), ['manager'], { headers: { 'Idempotency-Key': 'zz-rcpt-key-1' } }),
  upload('receipt-create-keyed-replay-other-amount', { amount: '9' }, file(JPEG, 'image/jpeg'), ['manager'], { headers: { 'Idempotency-Key': 'zz-rcpt-key-1' } }),
  upload('receipt-create-over-balance', { amount: '999999' }, file(PNG)),
  upload('receipt-create-zero', { amount: '0' }, file(PNG)),
  upload('receipt-create-not-a-number', { amount: 'abc' }, file(PNG)),
  upload('receipt-create-too-big-amount', { amount: '10000000000' }, file(PNG)),
  upload('receipt-create-no-charge', { monthlyChargeId: '' }, file(PNG)),
  upload('receipt-create-unknown-charge', { monthlyChargeId: MISSING }, file(PNG)),
  upload('receipt-create-no-file', {}, null),
  upload('receipt-create-empty-file', {}, file(Buffer.alloc(0))),
  upload('receipt-create-gif', {}, file(Buffer.from('GIF89a....'), 'image/gif', 'a.gif')),
  upload('receipt-create-svg', {}, file(Buffer.from('<svg/>'), 'image/svg+xml', 'a.svg')),
  upload('receipt-create-html-as-png', {}, file(Buffer.from('<html><script>alert(1)</script></html>'))),
  upload('receipt-create-jpeg-as-png', {}, file(JPEG)),
  upload('receipt-create-oversize', {}, file(oversize)),
  upload('receipt-create-long-reference', { reference: 'r'.repeat(121) }, file(PNG)),
  upload('receipt-create-long-note', { note: 'n'.repeat(5001) }, file(PNG)),
  { id: 'receipt-create-not-multipart', method: 'POST', path: '/api/payments/with-receipt', body: { monthlyChargeId: CHARGE_A, amount: 10 }, roles: ['manager'], writes: true, tables: MEDIA_TABLES },
  upload('receipt-create-scope-circle-a', { amount: '1' }, file(PNG), WRITERS),
  upload('receipt-create-scope-circle-b', { monthlyChargeId: CHARGE_B, amount: '1' }, file(PNG), WRITERS),
  upload('receipt-create-scope-no-charge', { monthlyChargeId: '' }, file(PNG), ['scopedManager']),

  // Receipt download: a receipt kept only in the old column is moved to a file on the first read, the bytes never change.
  read('receipt-read-old-column', PAY_BYTES_A),
  read('receipt-read-again', PAY_BYTES_A),
  read('receipt-read-attachment', PAY_BYTES_A, '?download=true'),
  read('receipt-read-old-column-jpeg', PAY_BYTES_B),
  read('receipt-read-declared-type-differs', PAY_BYTES_HASH),
  read('receipt-read-without-receipt', PAY_NONE),
  read('receipt-read-trashed', PAY_TRASHED),
  read('receipt-read-unknown', MISSING),
  read('receipt-read-scope', PAY_BYTES_A, '', READERS),
  read('receipt-read-scope-circle-b', PAY_BYTES_B, '', READERS),

  // Settings: branding, validation in the legacy order, the logo as a data URL, clearing it.
  get('branding-read', '/api/branding', ['owner', 'anonymous']),
  get('settings-read', '/api/admin/settings', SETTINGS),
  put('settings-save', settings({ brandName: '  ZZ Brand New  ', facebookUrl: ' https://example.com/zz ', trashRetentionDays: 45 }), ['owner']),
  put('settings-save-texts', settings({ whatsappTemplateAbsence: ' ZZ absence ', teacherNotesBanner: ' ZZ banner ', teacherNotesBannerActive: true })),
  put('settings-save-keeps-unsent-texts', settings({ brandName: 'ZZ Brand Three' })),
  put('settings-save-logo-png', settings({ logoDataUrl: dataUrl(PNG) })),
  put('settings-read-with-logo', settings({ brandName: 'ZZ Brand Four' })),
  get('branding-read-with-logo', '/api/branding', ['owner', 'anonymous']),
  put('settings-save-logo-jpeg', settings({ logoDataUrl: dataUrl(JPEG, 'image/JPEG') })),
  put('settings-clear-logo', settings({ clearLogo: true })),
  put('settings-blank-brand', settings({ brandName: '   ' })),
  put('settings-long-brand', settings({ brandName: 'b'.repeat(201) })),
  put('settings-retention-zero', settings({ trashRetentionDays: 0 })),
  put('settings-retention-too-long', settings({ trashRetentionDays: 3651 })),
  put('settings-http-url', settings({ facebookUrl: 'http://example.com' })),
  put('settings-bad-url', settings({ tiktokUrl: 'not a url' })),
  put('settings-long-template', settings({ whatsappTemplateUnpaid: 't'.repeat(1001) })),
  put('settings-long-banner', settings({ teacherNotesBanner: 'b'.repeat(601) })),
  put('settings-logo-gif', settings({ logoDataUrl: dataUrl(Buffer.from('GIF89a'), 'image/gif') })),
  put('settings-logo-bad-base64', settings({ logoDataUrl: 'data:image/png;base64,@@@' })),
  put('settings-logo-bad-padding', settings({ logoDataUrl: 'data:image/png;base64,AAA' })),
  put('settings-logo-oversize', settings({ logoDataUrl: dataUrl(Buffer.alloc(2 * 1024 * 1024 + 1, 7)) })),
  put('settings-refused-roles', settings(), ['finance', 'editor', 'anonymous']),
  put('settings-manager', settings({ brandName: 'ZZ By Manager' }), ['manager']),

  // Avatar of the signed-in account.
  get('avatar-read-none', '/api/auth/profile/avatar', ['owner', 'finance', 'anonymous']),
  avatar('avatar-save', { dataUrl: dataUrl(PNG) }),
  get('avatar-read', '/api/auth/profile/avatar', ['owner', 'finance']),
  avatar('avatar-save-jpeg', { dataUrl: dataUrl(JPEG, 'image/jpeg') }, ['finance']),
  get('avatar-read-jpeg', '/api/auth/profile/avatar', ['finance']),
  avatar('avatar-gif', { dataUrl: dataUrl(Buffer.from('GIF89a'), 'image/gif') }),
  avatar('avatar-no-data-url', { dataUrl: '' }),
  avatar('avatar-bad-base64', { dataUrl: 'data:image/png;base64,AAA' }),
  avatar('avatar-oversize', { dataUrl: dataUrl(Buffer.alloc(2 * 1024 * 1024 + 1, 7)) }),
  avatar('avatar-anonymous', { dataUrl: dataUrl(PNG) }, ['anonymous']),

  // Maintenance: status and the deliberate backfill (a plan first, then the real run, then a repeat that finds nothing).
  get('media-status', '/api/admin/media/status', ['owner', 'manager', 'finance', 'anonymous'], { ignorePaths: ['$.rootPath'] }),
  { id: 'media-backfill-dry-run', method: 'POST', path: '/api/admin/media/backfill?dryRun=true', roles: ['owner'], writes: true, tables: MEDIA_TABLES, ignorePaths: ['$.elapsedMilliseconds'] },
  { id: 'media-backfill', method: 'POST', path: '/api/admin/media/backfill', roles: ['owner'], writes: true, tables: MEDIA_TABLES, ignorePaths: ['$.elapsedMilliseconds'] },
  { id: 'media-backfill-repeat', method: 'POST', path: '/api/admin/media/backfill', roles: ['owner', 'manager', 'finance', 'anonymous'], writes: true, tables: MEDIA_TABLES, ignorePaths: ['$.elapsedMilliseconds'] },
];
