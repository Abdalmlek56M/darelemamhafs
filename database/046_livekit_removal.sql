-- LiveKit rooms: remember removals and when someone last asked to enter (additive only).
--   removed_at        set when the host removes a participant; cleared only when the host admits them again.
--                     While set, closing the waiting room does not let them back in.
--   last_requested_at last time the participant asked for a join token; "waiting" means asked recently.

ALTER TABLE livekit_room_participants
    ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS last_requested_at TIMESTAMPTZ NULL;
