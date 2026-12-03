// Fixture of the Wave 6 media cases: two charges (circle A and circle B, 1000 each), payments that still keep their receipt only in the old
// database column (so the first download migrates them to a file), one without a receipt and one in the trash, and the settings row.
// Fixed ids so the paths of the cases match on both disposable databases; inserted by the first receipt case (idempotent).
import { createHash } from 'node:crypto';

export const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
export const CIRCLE_B = 'b0000000-0000-4000-8000-00000000000b';
export const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';
const id = (prefix, n) => `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const CHARGE_A = id('f8', 1); export const CHARGE_B = id('f8', 2);
export const PAY_BYTES_A = id('98', 1); export const PAY_BYTES_B = id('98', 2); export const PAY_NONE = id('98', 3); export const PAY_TRASHED = id('98', 4);
export const PAY_BYTES_HASH = id('98', 5);

export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01]);
export const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x1a, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(12)]);
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const b64 = (bytes) => bytes.toString('base64');
const OWNER = "(SELECT id FROM app_users WHERE username='zz_parity_owner')";
const bytesRow = (payment, charge, bytes, extra = '') =>
  ` ('${payment}', '${charge}', 5.00, '2026-03-02 09:00+02', 'cash', 'ZZ-W8', 'old receipt', ${OWNER}, 'old.png', 'image/png', decode('${b64(bytes)}','base64'), now()${extra})`;

export const MEDIA_SETUP = `
INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, joined_on, status, created_at, updated_at, age_years, is_trashed) VALUES
 ('${id('d8', 1)}', 'ZZ-W8-S1', 'ZZ-TEST Media Student A', '01000000081', 'ZZ Guardian', '01000000082', '2026-01-01', 'active', now(), now(), 9, FALSE),
 ('${id('d8', 2)}', 'ZZ-W8-S2', 'ZZ-TEST Media Student B', '01000000083', 'ZZ Guardian', '01000000084', '2026-01-01', 'active', now(), now(), 9, FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, ends_on, agreed_monthly_fee, status, created_at, is_trashed) VALUES
 ('${id('e8', 1)}', '${id('d8', 1)}', '${CIRCLE_A}', '2026-01-01', NULL, 1000.00, 'active', now(), FALSE),
 ('${id('e8', 2)}', '${id('d8', 2)}', '${CIRCLE_B}', '2026-01-01', NULL, 1000.00, 'active', now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due, note, created_at, is_trashed) VALUES
 ('${CHARGE_A}', '${id('e8', 1)}', '2026-04-01', 1000.00, 'ZZ-W8 charge A', now(), FALSE),
 ('${CHARGE_B}', '${id('e8', 2)}', '2026-04-01', 1000.00, 'ZZ-W8 charge B', now(), FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO payments (id, monthly_charge_id, amount, paid_at, method, reference, note, recorded_by, receipt_file_name, receipt_content_type, receipt_data, receipt_uploaded_at) VALUES
${bytesRow(PAY_BYTES_A, CHARGE_A, PNG)},
${bytesRow(PAY_BYTES_B, CHARGE_B, JPEG)},
${bytesRow(PAY_BYTES_HASH, CHARGE_A, WEBP)}
ON CONFLICT (id) DO NOTHING;
INSERT INTO payments (id, monthly_charge_id, amount, paid_at, method, reference, note, recorded_by) VALUES
 ('${PAY_NONE}', '${CHARGE_A}', 5.00, '2026-03-03 09:00+02', 'cash', 'ZZ-W8', 'no receipt', ${OWNER})
ON CONFLICT (id) DO NOTHING;
INSERT INTO payments (id, monthly_charge_id, amount, paid_at, method, reference, note, recorded_by, receipt_file_name, receipt_content_type, receipt_data, receipt_uploaded_at, is_trashed) VALUES
${bytesRow(PAY_TRASHED, CHARGE_A, PNG, ', TRUE')}
ON CONFLICT (id) DO NOTHING;
INSERT INTO school_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;`;

export const MEDIA_TABLES = ['payments', 'monthly_charges', 'school_settings', 'app_users'];
