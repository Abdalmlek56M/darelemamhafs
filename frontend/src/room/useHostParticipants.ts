import { useCallback, useEffect, useState } from 'react'
import { roomApi } from './roomApi'
import type { ModerationAction, RoomParticipantRecord } from './roomTypes'

export const HOST_POLL_MS = 5000

/** The host's live view of participants (waiting list included) and moderation calls. */
export function useHostParticipants(
  inviteCode: string,
  active: boolean,
  onMuteChanged: (userId: string, muted: boolean) => void,
) {
  const [participants, setParticipants] = useState<RoomParticipantRecord[]>([])

  const refresh = useCallback(async () => {
    try {
      const res = await roomApi.listParticipants(inviteCode)
      setParticipants(res.participants)
    } catch { /* the next poll retries */ }
  }, [inviteCode])

  useEffect(() => {
    if (!active) return
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, HOST_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active, refresh])

  const moderate = (action: ModerationAction, userId: string) => {
    void roomApi.hostAction(inviteCode, action, userId).then(() => {
      if (action === 'mute' || action === 'unmute') onMuteChanged(userId, action === 'mute')
      return refresh()
    }).catch(() => undefined)
  }

  return { participants, moderate }
}
