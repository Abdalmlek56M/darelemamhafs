-- Meeting rooms: the host's "allow to speak" decision per participant (additive only).
-- In a children circle a student may use the microphone only while this is TRUE.

ALTER TABLE livekit_room_participants
    ADD COLUMN IF NOT EXISTS speak_allowed BOOLEAN NOT NULL DEFAULT FALSE;
