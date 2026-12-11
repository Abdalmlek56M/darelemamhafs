-- LiveKit automatic recording (additive only). See docs/27-livekit-recording.md and ADR-0012.
--   livekit_rooms.recording_mode / livekit_circle_settings.recording_mode
--                              none | voice | voice_screen. The room's value is what is applied now;
--                              the circle's value is the default for the next room of that circle.
--   livekit_recordings         one row per meeting that was recorded: status, window, retention.
--   livekit_recording_tracks   one row per LiveKit track egress (raw input file written by Egress).
--   livekit_recording_files    the merged results produced after the meeting (audio mix, screen video).
--   livekit_recording_consents who acknowledged "this meeting is recorded", and for which mode.
--   livekit_recording_access_log who listed, played, downloaded or deleted a recording.
-- No file content is stored here, only paths and metadata. Nothing is dropped or rewritten.

ALTER TABLE livekit_rooms
    ADD COLUMN IF NOT EXISTS recording_mode TEXT NOT NULL DEFAULT 'none'
        CHECK (recording_mode IN ('none', 'voice', 'voice_screen'));

ALTER TABLE livekit_circle_settings
    ADD COLUMN IF NOT EXISTS recording_mode TEXT NOT NULL DEFAULT 'none'
        CHECK (recording_mode IN ('none', 'voice', 'voice_screen'));

CREATE TABLE IF NOT EXISTS livekit_recordings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Kept when the room row goes away (a recording outlives its room), hence SET NULL + the name copy.
    room_id UUID NULL REFERENCES livekit_rooms(id) ON DELETE SET NULL,
    room_name TEXT NOT NULL,
    circle_id UUID NULL REFERENCES circles(id) ON DELETE SET NULL,
    session_id UUID NULL REFERENCES teacher_sessions(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL CHECK (mode IN ('voice', 'voice_screen')),
    status TEXT NOT NULL DEFAULT 'recording'
        CHECK (status IN ('recording', 'stopped', 'merging', 'ready', 'failed', 'expired', 'deleted')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ NULL,
    duration_seconds INTEGER NULL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    merge_attempts INTEGER NOT NULL DEFAULT 0 CHECK (merge_attempts >= 0),
    merge_started_at TIMESTAMPTZ NULL,
    error TEXT NULL,
    retention_until TIMESTAMPTZ NULL,
    purge_requested_at TIMESTAMPTZ NULL,
    purge_reason TEXT NULL,
    purged_at TIMESTAMPTZ NULL,
    deleted_by UUID NULL REFERENCES app_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A room has at most one recording being written at a time (a room left open can be recorded
-- again on another day, which is a new row); the coordinator relies on this to be idempotent.
CREATE UNIQUE INDEX IF NOT EXISTS ux_livekit_recordings_room_active
    ON livekit_recordings(room_id) WHERE room_id IS NOT NULL AND status = 'recording';
CREATE INDEX IF NOT EXISTS ix_livekit_recordings_room ON livekit_recordings(room_id);
CREATE INDEX IF NOT EXISTS ix_livekit_recordings_status ON livekit_recordings(status);
CREATE INDEX IF NOT EXISTS ix_livekit_recordings_circle ON livekit_recordings(circle_id, started_at DESC);

CREATE TABLE IF NOT EXISTS livekit_recording_tracks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recording_id UUID NOT NULL REFERENCES livekit_recordings(id) ON DELETE CASCADE,
    track_sid TEXT NOT NULL,
    egress_id TEXT NULL,
    participant_identity TEXT NOT NULL,
    participant_name TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL CHECK (source IN ('microphone', 'screen_share', 'screen_share_audio')),
    kind TEXT NOT NULL CHECK (kind IN ('audio', 'video')),
    status TEXT NOT NULL DEFAULT 'starting'
        CHECK (status IN ('starting', 'active', 'complete', 'failed', 'stopped')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    file_path TEXT NULL,
    size_bytes BIGINT NULL CHECK (size_bytes IS NULL OR size_bytes >= 0),
    duration_ms BIGINT NULL CHECK (duration_ms IS NULL OR duration_ms >= 0),
    started_at TIMESTAMPTZ NULL,
    ended_at TIMESTAMPTZ NULL,
    error TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (track_sid)
);

CREATE INDEX IF NOT EXISTS ix_livekit_recording_tracks_recording ON livekit_recording_tracks(recording_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_livekit_recording_tracks_egress
    ON livekit_recording_tracks(egress_id) WHERE egress_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS livekit_recording_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recording_id UUID NOT NULL REFERENCES livekit_recordings(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('audio', 'screen')),
    label TEXT NOT NULL DEFAULT '',
    local_path TEXT NULL,
    external_uri TEXT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
    duration_seconds INTEGER NULL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    sha256 TEXT NULL,
    offloaded_at TIMESTAMPTZ NULL,
    deleted_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (local_path IS NOT NULL OR external_uri IS NOT NULL OR deleted_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS ix_livekit_recording_files_recording ON livekit_recording_files(recording_id);

CREATE TABLE IF NOT EXISTS livekit_recording_consents (
    room_id UUID NOT NULL REFERENCES livekit_rooms(id) ON DELETE CASCADE,
    -- The LiveKit identity: an account id or a guest seat id.
    identity UUID NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('voice', 'voice_screen')),
    acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, identity)
);

CREATE TABLE IF NOT EXISTS livekit_recording_access_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recording_id UUID NOT NULL REFERENCES livekit_recordings(id) ON DELETE CASCADE,
    file_id UUID NULL REFERENCES livekit_recording_files(id) ON DELETE SET NULL,
    user_id UUID NULL REFERENCES app_users(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (action IN ('list', 'play', 'download', 'delete')),
    at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_livekit_recording_access_recording ON livekit_recording_access_log(recording_id, at DESC);
