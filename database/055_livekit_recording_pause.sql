-- LiveKit recording pause/resume support (additive only).
--   livekit_rooms.recording_paused  true while the host paused recording without closing the recording row.
--   livekit_recording_tracks        allow multiple sequential segments per track_sid (only one starting/active at a time)
--                                   so resuming after a pause records a new segment merged cleanly by timestamp.

ALTER TABLE livekit_rooms
    ADD COLUMN IF NOT EXISTS recording_paused BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE livekit_recording_tracks
    DROP CONSTRAINT IF EXISTS livekit_recording_tracks_track_sid_key;

CREATE UNIQUE INDEX IF NOT EXISTS ux_livekit_recording_tracks_sid_open
    ON livekit_recording_tracks(track_sid)
    WHERE status IN ('starting', 'active');
