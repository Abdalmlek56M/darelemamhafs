import type { LocalParticipant } from 'livekit-client'
import { readRoomPrefs } from './roomPrefs'

type Allowed = { mic: boolean; camera: boolean }
type Publisher = Pick<LocalParticipant, 'setMicrophoneEnabled' | 'setCameraEnabled'>

/**
 * Turns the microphone and camera back on when this device had them on in this room and they
 * are still permitted. A refused device is left off; the buttons then show the real state.
 */
export async function restoreLocalMedia(participant: Publisher, inviteCode: string, allowed: Allowed) {
  const saved = readRoomPrefs(inviteCode)
  if (saved.micOn && allowed.mic) await participant.setMicrophoneEnabled(true).catch(() => undefined)
  if (saved.cameraOn && allowed.camera) await participant.setCameraEnabled(true).catch(() => undefined)
}
