-- Meeting rooms: joining by link without an account (additive only).
--   livekit_rooms.guest_access  the host opened this room to guests; guests always wait for approval.
--   livekit_room_guests         one row per guest seat. It carries the same moderation and
--                               attendance columns as livekit_room_participants; the row id is the
--                               guest's identity in LiveKit. Only hashes of the device key and the
--                               network address are stored, to recognise a banned guest.

ALTER TABLE livekit_rooms
    ADD COLUMN IF NOT EXISTS guest_access BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS livekit_room_guests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES livekit_rooms(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    network_hash TEXT NOT NULL,
    admission_status TEXT NOT NULL DEFAULT 'pending' CHECK (admission_status IN ('pending', 'admitted', 'denied', 'banned')),
    muted_by_host BOOLEAN NOT NULL DEFAULT FALSE,
    speak_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    removed_at TIMESTAMPTZ NULL,
    last_requested_at TIMESTAMPTZ NULL,
    first_joined_at TIMESTAMPTZ NULL,
    last_joined_at TIMESTAMPTZ NULL,
    last_left_at TIMESTAMPTZ NULL,
    attended_seconds INTEGER NOT NULL DEFAULT 0 CHECK (attended_seconds >= 0),
    is_connected BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (room_id, key_hash)
);

CREATE INDEX IF NOT EXISTS ix_livekit_guests_room_status
    ON livekit_room_guests(room_id, admission_status);
CREATE INDEX IF NOT EXISTS ix_livekit_guests_room_network
    ON livekit_room_guests(room_id, network_hash);
