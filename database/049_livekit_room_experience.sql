-- Meeting room experience: shared room state, whiteboard content, circle room rules and
-- per-session attendance (additive only).
--   livekit_room_state          what the host decided for everyone in a room (pin, board
--                               settings, chat lock, per-person grants) and the board revision.
--   livekit_board_objects       what is drawn on the whiteboard and over shared screens.
--   livekit_board_assets        images placed on the board. Board content is removed when the
--                               meeting ends.
--   livekit_circle_settings     whether a circle's room follows the weekly schedule, and whether
--                               it is listed on the public home page.
--   livekit_session_attendance  meeting time attributed to the teaching session running at that
--                               moment, so a reused room does not mix two sessions.

CREATE TABLE IF NOT EXISTS livekit_room_state (
    room_id UUID PRIMARY KEY REFERENCES livekit_rooms(id) ON DELETE CASCADE,
    version BIGINT NOT NULL DEFAULT 0,
    state JSONB NOT NULL DEFAULT '{}'::jsonb,
    board_rev BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS livekit_board_objects (
    room_id UUID NOT NULL REFERENCES livekit_rooms(id) ON DELETE CASCADE,
    object_id TEXT NOT NULL,
    layer TEXT NOT NULL,
    data JSONB NOT NULL,
    author UUID NOT NULL,
    position BIGINT NOT NULL,
    rev BIGINT NOT NULL,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, object_id)
);

CREATE INDEX IF NOT EXISTS ix_livekit_board_objects_rev
    ON livekit_board_objects(room_id, rev);

CREATE TABLE IF NOT EXISTS livekit_board_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES livekit_rooms(id) ON DELETE CASCADE,
    content_type TEXT NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
    content BYTEA NOT NULL,
    byte_size INTEGER NOT NULL CHECK (byte_size > 0),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_livekit_board_assets_room
    ON livekit_board_assets(room_id);

CREATE TABLE IF NOT EXISTS livekit_circle_settings (
    circle_id UUID PRIMARY KEY REFERENCES circles(id) ON DELETE CASCADE,
    room_mode TEXT NOT NULL DEFAULT 'open' CHECK (room_mode IN ('open', 'scheduled')),
    listed_on_home BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by UUID NULL REFERENCES app_users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS livekit_session_attendance (
    session_id UUID NOT NULL REFERENCES teacher_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES livekit_rooms(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('host', 'participant')),
    attended_seconds INTEGER NOT NULL DEFAULT 0 CHECK (attended_seconds >= 0),
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, user_id)
);
