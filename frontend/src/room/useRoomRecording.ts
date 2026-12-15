import { useCallback, useEffect, useRef, useState } from 'react'
import type { LiveApi } from './live/liveApi'
import type { RecordingMode, RecordingStatus } from './live/roomState'
import { playRecordingChime } from './recordingChime'

export type RoomRecordingViewState = {
  enabled: boolean
  mode: RecordingMode
  paused: boolean
  status: RecordingStatus
  needsAcknowledgement: boolean
  canConfigure: boolean
  busy: boolean
  elapsedSeconds: number
  acknowledge: () => Promise<void>
  start: (mode: 'voice' | 'voice_screen') => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  stop: () => Promise<void>
}

type Params = {
  api: LiveApi
  connected: boolean
  isHost: boolean
  initialMode?: RecordingMode
  initialPaused?: boolean
  stateMode: RecordingMode
  statePaused: boolean
  stateLoaded: boolean
  onNotice: (text: string) => void
}

function statusOf(mode: RecordingMode, paused: boolean): RecordingStatus {
  if (mode === 'none') return 'off'
  return paused ? 'paused' : 'recording'
}

function transitionNotice(prev: RecordingStatus, next: RecordingStatus, mode: RecordingMode): string | null {
  if (prev === next) return null
  const kind = mode === 'voice_screen' ? 'الصوت والشاشة' : 'الصوت'
  if (next === 'recording') return prev === 'paused' ? 'تم استئناف تسجيل الحصة' : `بدأ تسجيل الحصة (${kind})`
  if (next === 'paused') return 'تم إيقاف التسجيل مؤقتًا'
  return 'تم إيقاف تسجيل الحصة وسيُجهَّز للتحميل قريبًا'
}

/**
 * Tracks live meeting recording state, plays audible chimes on transitions,
 * manages non-host acknowledgement, and exposes host Start/Pause/Resume/Stop controls.
 */
export function useRoomRecording({
  api, connected, isHost, initialMode = 'none', initialPaused = false,
  stateMode, statePaused, stateLoaded, onNotice,
}: Params): RoomRecordingViewState & {
  receiveBroadcast: (msg: { mode: RecordingMode; paused?: boolean; action?: string }) => void
  refresh: () => Promise<void>
} {
  const [enabled, setEnabled] = useState(false)
  const [mode, setMode] = useState<RecordingMode>(initialMode)
  const [paused, setPaused] = useState(initialMode !== 'none' && initialPaused)
  const [needsAcknowledgement, setNeedsAcknowledgement] = useState(false)
  const [canConfigure, setCanConfigure] = useState(isHost)
  const [busy, setBusy] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)

  const status = statusOf(mode, paused)
  const initializedRef = useRef(false)
  const prevStatusRef = useRef<RecordingStatus>(status)

  const applyTransition = useCallback((nextMode: RecordingMode, nextPaused: boolean, announce: boolean) => {
    const cleanPaused = nextMode !== 'none' && nextPaused
    const nextStatus = statusOf(nextMode, cleanPaused)
    const prevStatus = prevStatusRef.current

    setMode(nextMode)
    setPaused(cleanPaused)

    if (nextStatus === 'off') setElapsedSeconds(0)

    if (announce && initializedRef.current && prevStatus !== nextStatus) {
      if (nextStatus === 'recording') playRecordingChime(prevStatus === 'paused' ? 'resume' : 'start')
      else if (nextStatus === 'paused') playRecordingChime('pause')
      else playRecordingChime('stop')

      const msg = transitionNotice(prevStatus, nextStatus, nextMode)
      if (msg) onNotice(msg)
    } else if (announce && !initializedRef.current && nextStatus === 'recording') {
      // Joining an already-recorded room plays the gentle start chime once so the user hears it.
      playRecordingChime('start')
    }

    prevStatusRef.current = nextStatus
    initializedRef.current = true
  }, [onNotice])

  const refresh = useCallback(async () => {
    try {
      const snap = await api.getRecording()
      setEnabled(snap.enabled)
      setCanConfigure(snap.canConfigure)
      setNeedsAcknowledgement(snap.needsAcknowledgement)
      applyTransition(snap.mode, snap.paused, true)
    } catch {
      // Keep current state when network is briefly unavailable.
    }
  }, [api, applyTransition])

  useEffect(() => {
    if (!connected) return
    void refresh()
  }, [connected, refresh])

  useEffect(() => {
    if (!stateLoaded) return
    applyTransition(stateMode, statePaused, true)
    if (stateMode === 'none') {
      setNeedsAcknowledgement(false)
    } else if (!isHost) {
      // Re-check whether the participant already acknowledged this mode (e.g. voice -> voice_screen).
      void api.getRecording()
        .then((snap) => setNeedsAcknowledgement(snap.needsAcknowledgement))
        .catch(() => undefined)
    }
  }, [stateLoaded, stateMode, statePaused, isHost, api, applyTransition])

  useEffect(() => {
    if (status !== 'recording') return
    const timer = window.setInterval(() => setElapsedSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [status])

  const receiveBroadcast = useCallback((msg: { mode: RecordingMode; paused?: boolean; action?: string }) => {
    const nextMode: RecordingMode = msg.mode === 'voice' || msg.mode === 'voice_screen' ? msg.mode : 'none'
    const nextPaused = nextMode !== 'none' && msg.paused === true
    applyTransition(nextMode, nextPaused, true)
    if (nextMode === 'none') {
      setNeedsAcknowledgement(false)
    } else if (!isHost) {
      void api.getRecording()
        .then((snap) => setNeedsAcknowledgement(snap.needsAcknowledgement))
        .catch(() => undefined)
    }
  }, [api, applyTransition, isHost])

  const acknowledge = useCallback(async () => {
    setBusy(true)
    try {
      await api.ackRecording()
      setNeedsAcknowledgement(false)
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'تعذر تأكيد إشعار التسجيل.')
    } finally {
      setBusy(false)
    }
  }, [api, onNotice])

  const runHostAction = useCallback(async (body: { action: 'start' | 'pause' | 'resume' | 'stop'; mode?: 'voice' | 'voice_screen' }) => {
    setBusy(true)
    try {
      const res = await api.updateRecording(body)
      applyTransition(res.mode, res.paused, true)
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'تعذر تغيير حالة التسجيل.')
    } finally {
      setBusy(false)
    }
  }, [api, applyTransition, onNotice])

  const start = useCallback((chosen: 'voice' | 'voice_screen') => runHostAction({ action: 'start', mode: chosen }), [runHostAction])
  const pause = useCallback(() => runHostAction({ action: 'pause' }), [runHostAction])
  const resume = useCallback(() => runHostAction({ action: 'resume' }), [runHostAction])
  const stop = useCallback(() => runHostAction({ action: 'stop' }), [runHostAction])

  return {
    enabled, mode, paused, status, needsAcknowledgement, canConfigure, busy, elapsedSeconds,
    acknowledge, start, pause, resume, stop, receiveBroadcast, refresh,
  }
}
