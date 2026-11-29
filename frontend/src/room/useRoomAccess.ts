import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/userMessages'
import { guestApi } from './guestApi'
import { guestKey } from './guestKey'
import { accountGateway, guestSeatGateway, type AttendanceKind } from './roomGateway'
import type { AdmissionStatus, LiveKitRoomInfo, RoomMetaResponse, RoomRole } from './roomTypes'

/** A final screen: the user is out and nothing retries on its own. */
export type RoomExit =
  | { kind: 'ended'; message: string }
  | { kind: 'removed' }
  | { kind: 'banned' }

export const WAITING_POLL_MS = 4000

function redirectToLogin(inviteCode: string) {
  window.location.replace(`/login?next=${encodeURIComponent(`/room/${inviteCode}`)}`)
}

const isStatus = (err: unknown, status: number) => err instanceof ApiError && err.status === status

/** Joining, waiting, removal and ban: everything that decides whether this person is in the room. */
export function useRoomAccess(inviteCode: string, { ready = true }: { ready?: boolean } = {}) {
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
  const [isGuest, setIsGuest] = useState(false)
  /** Set while a visitor without an account still has to type a name. */
  const [guestEntry, setGuestEntry] = useState<LiveKitRoomInfo | null>(null)
  const gatewayRef = useRef(accountGateway(inviteCode))
  const readyRef = useRef(ready)
  readyRef.current = ready

  const end = useCallback((message: string) => setExit({ kind: 'ended', message }), [])

  const showMeta = useCallback((meta: RoomMetaResponse) => {
    setRoom(meta.room)
    setRole(meta.role)
    setAdmissionStatus(meta.admissionStatus)
    setMutedByHost(meta.mutedByHost)
    setSpeakAllowed(Boolean(meta.speakAllowed))
  }, [])

  /** The stored key no longer names a seat: ask for the name again. */
  const askForName = useCallback(async () => {
    guestKey.clear(inviteCode)
    const meta = await guestApi.getMeta(inviteCode, null)
    setRoom(meta.room)
    setGuestEntry(meta.room)
  }, [inviteCode])

  /** `quiet` keeps the current screen when the request fails (the user can press again). */
  const requestJoinToken = useCallback(async (quiet = false) => {
    // Nothing is asked of the room until the person has checked their devices.
    if (!inviteCode || !readyRef.current) return
    const gateway = gatewayRef.current
    try {
      const res = await gateway.requestToken()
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
      if (isStatus(err, 401)) {
        if (gateway.guest) await askForName().catch(() => undefined)
        else redirectToLogin(inviteCode)
      } else if (isStatus(err, 409)) end('تم إنهاء هذا الاجتماع.')
      else if (!quiet) setError(err instanceof Error ? err.message : 'تعذر الانضمام إلى الغرفة.')
    }
  }, [inviteCode, end, askForName])

  /** No account session: carry on as a guest if the host opened the room to guests. */
  const enterWithoutAccount = useCallback(async () => {
    const key = guestKey.read(inviteCode)
    const meta = await guestApi.getMeta(inviteCode, key).catch(() => null)
    if (!meta) return redirectToLogin(inviteCode)
    setIsGuest(true)
    showMeta(meta)
    if (!meta.enabled) setError('خدمة الاجتماعات غير مفعّلة حاليًا على الخادم.')
    else if (meta.room.status === 'ended') end('تم إنهاء هذا الاجتماع.')
    else if (!key || !meta.known) setGuestEntry(meta.room)
    else {
      gatewayRef.current = guestSeatGateway(inviteCode, key)
      await requestJoinToken()
    }
  }, [inviteCode, showMeta, end, requestJoinToken])

  useEffect(() => {
    if (!inviteCode) {
      setError('رابط الغرفة غير صالح.')
      setLoading(false)
      return
    }
    let mounted = true
    const boot = async () => {
      try {
        const meta = await accountGateway(inviteCode).getMeta()
        if (!mounted) return
        showMeta(meta)
        if (!meta.enabled) setError('خدمة الاجتماعات غير مفعّلة حاليًا على الخادم.')
        else if (meta.room.status === 'ended') end('تم إنهاء هذا الاجتماع.')
        else await requestJoinToken()
      } catch (err) {
        if (isStatus(err, 401)) await enterWithoutAccount()
        else if (mounted) setError(err instanceof Error ? err.message : 'تعذر تحميل الغرفة.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void boot()
    return () => { mounted = false }
  }, [inviteCode, showMeta, requestJoinToken, enterWithoutAccount, end])

  // The device check just finished: ask to enter now.
  const askedRef = useRef(ready)
  useEffect(() => {
    if (!ready || askedRef.current || loading || error || exit || guestEntry || !room) return
    askedRef.current = true
    void requestJoinToken()
  }, [ready, loading, error, exit, guestEntry, room, requestJoinToken])

  /** Sends the guest's name; throws so the form can show why it was refused. */
  const joinAsGuest = useCallback(async (name: string) => {
    const { guestKey: key } = await guestApi.join(inviteCode, name)
    guestKey.save(inviteCode, key)
    gatewayRef.current = guestSeatGateway(inviteCode, key)
    setAdmissionStatus('pending')
    setGuestEntry(null)
    await requestJoinToken()
  }, [inviteCode, requestJoinToken])

  // Keep asking while waiting or denied, so an admission (or closing the waiting room) lets the user in.
  const waiting = !token && !exit && !error && !guestEntry
    && (admissionStatus === 'pending' || admissionStatus === 'denied')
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
    const meta = await gatewayRef.current.getMeta().catch(() => null)
    setExit({ kind: meta?.admissionStatus === 'banned' ? 'banned' : 'removed' })
    setLoading(false)
  }, [])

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

  const attendance = useCallback((kind: AttendanceKind) => gatewayRef.current.attendance(kind), [])
  const liveHeaders = useCallback(() => gatewayRef.current.headers(), [])

  return {
    loading, error, room, setRoom, role, admissionStatus, removed, mutedByHost, speakAllowed,
    token, livekitUrl, exit, isGuest, guestEntry, joinAsGuest, attendance, liveHeaders, mayCheck: !loading && !error && !exit && !guestEntry && Boolean(room),
    end, handleRemoved, requestReturn, rejoin,
  }
}
