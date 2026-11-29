import { useCallback, useEffect, useRef, useState } from 'react'
import { roomApi } from './roomApi'
import type { ModerationAction, RoomParticipantRecord } from './roomTypes'

export const HOST_POLL_MS = 5000

/** How a decision looks before the server's list confirms it. */
const OUTCOME: Record<ModerationAction, Partial<RoomParticipantRecord>> = {
  admit: { admissionStatus: 'admitted', isWaiting: false, removed: false },
  deny: { admissionStatus: 'denied', isWaiting: false },
  ban: { admissionStatus: 'banned', isWaiting: false },
  remove: { admissionStatus: 'pending', isWaiting: false, removed: true },
  mute: { mutedByHost: true, speakAllowed: false },
  unmute: { mutedByHost: false, speakAllowed: true },
}

/** The host's live view of participants (waiting list included) and moderation calls. */
export function useHostParticipants(
  inviteCode: string,
  active: boolean,
  onMuteChanged: (userId: string, muted: boolean) => void,
  onError: (message: string) => void = () => undefined,
) {
  const [participants, setParticipants] = useState<RoomParticipantRecord[]>([])
  // Each request is numbered, so a slow older answer never replaces a newer one.
  const asked = useRef(0)

  const refresh = useCallback(async () => {
    const mine = ++asked.current
    try {
      const res = await roomApi.listParticipants(inviteCode)
      if (mine === asked.current) setParticipants(res.participants)
    } catch { /* the next poll retries */ }
  }, [inviteCode])

  useEffect(() => {
    if (!active) return
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, HOST_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active, refresh])

  /** The decision shows on the first press; a failure is reported and the list is read again. */
  const moderate = (action: ModerationAction, userId: string) => {
    asked.current += 1
    setParticipants((list) => list.map((p) => (p.userId === userId ? { ...p, ...OUTCOME[action] } : p)))
    void roomApi.hostAction(inviteCode, action, userId).then(() => {
      if (action === 'mute' || action === 'unmute') onMuteChanged(userId, action === 'mute')
      return refresh()
    }).catch((error: unknown) => {
      onError(error instanceof Error ? error.message : 'تعذر تنفيذ الإجراء.')
      return refresh()
    })
  }

  return { participants, moderate }
}
