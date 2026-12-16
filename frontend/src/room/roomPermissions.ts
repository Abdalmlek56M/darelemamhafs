import { Track, type Participant } from 'livekit-client'

export type PublishPermission = Participant['permissions']

/** LiveKit's numeric track sources inside a permission (protocol `TrackSource`). */
const MICROPHONE_SOURCE = 2
const SCREEN_SHARE_SOURCE = 3

/** Whether a permission lets its owner publish a microphone. An empty source list means everything. */
export function allowsMicrophone(permission: NonNullable<PublishPermission>): boolean {
  if (!permission.canPublish) return false
  const sources: number[] = permission.canPublishSources ?? []
  return sources.length === 0 || sources.includes(MICROPHONE_SOURCE)
}

/** Whether a permission lets its owner publish screen share. An empty source list means everything. */
export function allowsScreenShare(permission: NonNullable<PublishPermission>): boolean {
  if (!permission.canPublish) return false
  const sources: number[] = permission.canPublishSources ?? []
  return sources.length === 0 || sources.includes(SCREEN_SHARE_SOURCE)
}

/**
 * What changed for the microphone. Null on the first permission report, so entering a room
 * where you may not speak yet is not announced as "the teacher muted you".
 */
export function microphoneChange(before: PublishPermission, after: PublishPermission): 'granted' | 'revoked' | null {
  if (!before || !after) return null
  const was = allowsMicrophone(before)
  const is = allowsMicrophone(after)
  if (was === is) return null
  return is ? 'granted' : 'revoked'
}

type Marked = { metadata?: string } | undefined

/** The server writes this into the join token; a participant cannot change it. */
function metadataOf(participant: Marked): { role?: unknown; guest?: unknown } {
  try {
    return JSON.parse(participant?.metadata || '{}') ?? {}
  } catch {
    return {}
  }
}

/** Host decisions are only believed when they come from a participant the server marked as host. */
export const isHostParticipant = (participant: Marked) => metadataOf(participant).role === 'host'

/** Someone who joined by link without an account. */
export const isGuestParticipant = (participant: Marked) => metadataOf(participant).guest === true

/** The same rule the server uses: a children circle needs the host's permission to speak. */
export const canUseMicrophone = (onlyHostCanUnmute: boolean, mutedByHost: boolean, speakAllowed: boolean) =>
  !mutedByHost && (!onlyHostCanUnmute || speakAllowed)

export const isMicrophone = (source: unknown) => source === Track.Source.Microphone
