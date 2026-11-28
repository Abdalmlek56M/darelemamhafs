import { useCallback, useEffect, useRef, useState } from 'react'
import { HOST_MUTED_NOTICE, SPEAK_ALLOWED_NOTICE, SPEAKING_NOW_NOTICE } from './roomHelpers'
import type { RoomRole } from './roomTypes'

export const GRANT_NOTICE_MS = 6000

type Params = {
  role: RoomRole
  onlyHostCanUnmute: boolean
  mutedByHost: boolean
  speakAllowed: boolean
}

type Effects = {
  /** Lowers my hand and reports whether it was up. */
  lowerHand: () => boolean
  openMic: () => void
  closeMic: () => void
}

/**
 * The student's side of the host's microphone decisions. The server enforces them through
 * LiveKit permissions; this keeps the screen honest and opens the mic for someone who asked.
 */
export function useSpeakPermission(options: Params, effects: Effects) {
  const [hostMuted, setHostMuted] = useState(options.mutedByHost)
  const [allowed, setAllowed] = useState(options.speakAllowed)
  const [mediaNotice, setMediaNotice] = useState<string | null>(options.mutedByHost ? HOST_MUTED_NOTICE : null)
  const effectsRef = useRef(effects)
  effectsRef.current = effects

  useEffect(() => {
    setHostMuted(options.mutedByHost)
    if (options.mutedByHost) setMediaNotice(HOST_MUTED_NOTICE)
  }, [options.mutedByHost])
  useEffect(() => { setAllowed(options.speakAllowed) }, [options.speakAllowed])

  useEffect(() => {
    if (mediaNotice !== SPEAK_ALLOWED_NOTICE && mediaNotice !== SPEAKING_NOW_NOTICE) return
    const timer = window.setTimeout(() => setMediaNotice(null), GRANT_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [mediaNotice])

  const revoke = useCallback(() => {
    setHostMuted(true)
    setAllowed(false)
    setMediaNotice(HOST_MUTED_NOTICE)
    effectsRef.current.closeMic()
  }, [])

  // The permission change and the host's message both arrive; the second call keeps the first notice.
  const grant = useCallback(() => {
    setHostMuted(false)
    setAllowed(true)
    const asked = effectsRef.current.lowerHand()
    if (asked) effectsRef.current.openMic()
    setMediaNotice((prev) => (asked || prev === SPEAKING_NOW_NOTICE ? SPEAKING_NOW_NOTICE : SPEAK_ALLOWED_NOTICE))
  }, [])

  const canUnmuteMic = options.role === 'host' || (!hostMuted && (!options.onlyHostCanUnmute || allowed))

  return { hostMuted, setHostMuted, mediaNotice, setMediaNotice, canUnmuteMic, grant, revoke }
}
