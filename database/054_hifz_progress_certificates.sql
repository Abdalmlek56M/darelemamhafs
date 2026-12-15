-- 054_hifz_progress_certificates.sql
-- Quran Hifz/Muraja'ah progress tracking & verifiable Academy completion certificates.

CREATE TABLE IF NOT EXISTS student_hifz_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    circle_id UUID NULL REFERENCES circles(id) ON DELETE SET NULL,
    recorded_by UUID NULL REFERENCES app_users(id) ON DELETE SET NULL,
    log_date DATE NOT NULL,
    entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('hifz', 'murajaah', 'tilawah', 'tajweed')),
    surah_name VARCHAR(80) NOT NULL,
    ayah_from INT NULL CHECK (ayah_from IS NULL OR ayah_from > 0),
    ayah_to INT NULL CHECK (ayah_to IS NULL OR (ayah_from IS NOT NULL AND ayah_to >= ayah_from)),
    juz_number SMALLINT NULL CHECK (juz_number IS NULL OR juz_number BETWEEN 1 AND 30),
    grade VARCHAR(20) NOT NULL DEFAULT 'very_good' CHECK (grade IN ('excellent', 'very_good', 'good', 'needs_review')),
    tajweed_notes TEXT NULL,
    is_trashed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_student_hifz_student_date
    ON student_hifz_logs (student_id, log_date DESC, created_at DESC)
    WHERE is_trashed = FALSE;

CREATE INDEX IF NOT EXISTS ix_student_hifz_circle_date
    ON student_hifz_logs (circle_id, log_date DESC)
    WHERE is_trashed = FALSE;

CREATE TABLE IF NOT EXISTS student_certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    circle_id UUID NULL REFERENCES circles(id) ON DELETE SET NULL,
    verification_code VARCHAR(24) NOT NULL UNIQUE,
    title VARCHAR(160) NOT NULL,
    achievement_detail TEXT NOT NULL,
    issued_on DATE NOT NULL DEFAULT CURRENT_DATE,
    issued_by UUID NULL REFERENCES app_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_student_certs_student
    ON student_certificates (student_id, issued_on DESC);
