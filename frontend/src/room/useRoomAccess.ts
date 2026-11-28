import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../lib/userMessages'
import { roomApi } from './roomApi'
import type { AdmissionStatus, LiveKitRoomInfo, RoomRole } from './roomTypes'

/** A final screen: the user is out and nothing retries on its own. */
export type RoomExit =
  | { kind: 'ended'; message: string }
  | { kind: 'removed' }
  | { kind: 'banned' }

export const WAITING_POLL_MS = 4000

function redirectToLogin(inviteCode: string) {
  window.location.replace(`/login?next=${encodeURIComponent(`/room/${inviteCode}`)}`)
}

/** Joining, waiting, removal and ban: everything that decides whether this user is in the room. */
export function useRoomAccess(inviteCode: string) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [room, setRoom] = useState<LiveKitRoomInfo | null>(null)
  const [role, setRole] = useState<RoomRole>('participant')
  const [admissionStatus, setAdmissionStatus] = useState<AdmissionStatus>('pending')
  const [removed, setRemoved] = useState(false)
  const [mutedByHost, setMutedByHost] = useState(false)
  const [speakAllowed, setSpeakAllowed] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [livekitUrl, setLivekitUrl] = useState<string | null>(null)
  const [exit, setExit] = useState<RoomExit | null>(null)

  const end = useCallback((message: string) => setExit({ kind: 'ended', message }), [])

  /** `quiet` keeps the current screen when the request fails (the user can press again). */
  const requestJoinToken = useCallback(async (quiet = false) => {
    if (!inviteCode) return
    try {
      const res = await roomApi.requestToken(inviteCode)
      setRoom(res.room)
      setRole(res.role)
      setAdmissionStatus(res.admissionStatus)
      setRemoved(Boolean(res.removed))
      setMutedByHost(Boolean(res.mutedByHost))
      setSpeakAllowed(Boolean(res.speakAllowed))
      if (res.admissionStatus === 'banned') setExit({ kind: 'banned' })
      if (res.admitted && res.token && res.url) {
        setToken(res.token)
        setLivekitUrl(res.url)
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) redirectToLogin(inviteCode)
      else if (err instanceof ApiError && err.status === 409) end('تم إنهاء هذا الاجتماع.')
      else if (!quiet) setError(err instanceof Error ? err.message : 'تعذر الانضمام إلى الغرفة.')
    }
  }, [inviteCode, end])

  useEffect(() => {
    if (!inviteCode) {
      setError('رابط الغرفة غير صالح.')
      setLoading(false)
      return
    }
    let mounted = true
    const boot = async () => {
      try {
        const meta = await roomApi.getMeta(inviteCode)
        if (!mounted) return
        setRoom(meta.room)
        setRole(meta.role)
        setAdmissionStatus(meta.admissionStatus)
        setMutedByHost(meta.mutedByHost)
        setSpeakAllowed(Boolean(meta.speakAllowed))
        if (!meta.enabled) setError('خدمة الاجتماعات غير مفعّلة حاليًا على الخادم.')
        else if (meta.room.status === 'ended') end('تم إنهاء هذا الاجتماع.')
        else await requestJoinToken()
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) redirectToLogin(inviteCode)
        else if (mounted) setError(err instanceof Error ? err.message : 'تعذر تحميل الغرفة.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void boot()
    return () => { mounted = false }
  }, [inviteCode, requestJoinToken, end])

  // Keep asking while waiting or denied, so an admission (or closing the waiting room) lets the user in.
  const waiting = !token && !exit && !error && (admissionStatus === 'pending' || admissionStatus === 'denied')
  useEffect(() => {
    if (!room || room.status !== 'open' || !waiting) return
    const timer = window.setInterval(() => { void requestJoinToken() }, WAITING_POLL_MS)
    return () => window.clearInterval(timer)
  }, [room, waiting, requestJoinToken])

  /** LiveKit disconnected us. Reads the reason without sending a new join request. */
  const handleRemoved = useCallback(async () => {
    setToken(null)
    setLivekitUrl(null)
    setLoading(true)
    const meta = await roomApi.getMeta(inviteCode).catch(() => null)
    setExit({ kind: meta?.admissionStatus === 'banned' ? 'banned' : 'removed' })
    setLoading(false)
  }, [inviteCode])

  /** The removed user asks to come back; the host decides. */
  const requestReturn = useCallback(() => {
    setExit(null)
    setRemoved(true)
    setAdmissionStatus('pending')
    void requestJoinToken()
  }, [requestJoinToken])

  /** Drops the old token and asks again, so the live hook opens a fresh connection. */
  const rejoin = useCallback(async () => {
    setToken(null)
    await requestJoinToken(true)
  }, [requestJoinToken])

  return {
    loading, error, room, setRoom, role, admissionStatus, removed, mutedByHost, speakAllowed,
    token, livekitUrl, exit, end, handleRemoved, requestReturn, rejoin,
  }
}
