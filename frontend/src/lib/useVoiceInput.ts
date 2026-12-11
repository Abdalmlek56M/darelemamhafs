import { useCallback, useEffect, useRef, useState } from 'react'
import { joinSpeech } from './assistantChat'
import { request } from '../services/apiClient'
import { mergeChunks, wavBase64 } from './wavEncode'
import { classifyVoiceError, VOICE_MESSAGES, type VoiceProblemKind } from './voiceErrors'

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type RecognitionEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }
type Ctor = new () => Recognition

/** idle → starting → listening (live words or recording) → transcribing (recording only) → idle. `error` keeps the reason in `problem`. */
export type VoiceStatus = 'idle' | 'starting' | 'listening' | 'transcribing' | 'error'

const MAX_RECORD_MS = 60_000
const TRANSCRIBE_TIMEOUT_MS = 30_000
const MIN_SPEECH_S = 0.4
const SILENCE_STOP_S = 2.5
const SPEECH_RMS = 0.015
/** If the browser's recognizer ends this fast this many times in a row, it is not really working: use recording instead. */
const QUICK_END_MS = 700
const QUICK_END_LIMIT = 3

function recognitionCtor(): Ctor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
function audioContextCtor(): typeof AudioContext | null {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}
function canRecordAudio(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  return typeof navigator.mediaDevices?.getUserMedia === 'function' && audioContextCtor() !== null
}

/** Voice typing in Egyptian Arabic. Chrome/Edge/Safari: live words while speaking. Anywhere else (Firefox, iOS, or when live
 *  recognition fails): record, stop on silence, and the assistant transcribes the phrase through Dar.Api. Never hangs: every
 *  state has an exit (stop, silence, timeout, error with a reason). */
export function useVoiceInput(getText: () => string, setText: (value: string) => void) {
  const Ctor = recognitionCtor()
  const recordable = canRecordAudio()
  const supported = Ctor !== null || recordable
  const [status, setStatus] = useState<VoiceStatus>('idle')
  const [kind, setKind] = useState<VoiceProblemKind | null>(null)
  const rec = useRef<Recognition | null>(null)
  const recorder = useRef<{ finish: (send: boolean) => Promise<void> } | null>(null)
  const run = useRef(0) // bumped on every start/stop: late callbacks of an old run are ignored
  const [engine, setEngine] = useState<'live' | 'record'>(Ctor ? 'live' : 'record')

  const fail = useCallback((problem: VoiceProblemKind) => { run.current++; setKind(problem); setStatus('error') }, [])

  const stop = useCallback(() => {
    run.current++
    const r = rec.current; rec.current = null
    if (r) { r.onend = null; r.onresult = null; r.onerror = null; try { r.stop() } catch { /* already stopped */ } }
    const rc = recorder.current
    if (rc) { void rc.finish(true); return } // keeps "transcribing" until the text arrives
    setStatus((s) => (s === 'transcribing' ? s : 'idle'))
  }, [])

  const startRecording = useCallback(async (ticket: number, base: string) => {
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }) }
    catch (error) { if (run.current === ticket) fail(classifyVoiceError(error)); return }
    if (run.current !== ticket) { stream.getTracks().forEach((t) => t.stop()); return } // stopped while the permission prompt was open
    const AC = audioContextCtor()!
    const ctx = new AC()
    try { await ctx.resume?.() } catch { /* some browsers resume on their own */ }
    const source = ctx.createMediaStreamSource(stream)
    const node = ctx.createScriptProcessor(4096, 1, 1)
    const mute = ctx.createGain(); mute.gain.value = 0
    const chunks: Float32Array[] = []
    let heardSpeech = false, silent = 0
    let finished = false
    node.onaudioprocess = (event) => {
      const data = new Float32Array(event.inputBuffer.getChannelData(0))
      chunks.push(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i]
      const loud = Math.sqrt(sum / data.length) > SPEECH_RMS
      if (loud) { heardSpeech = true; silent = 0 } else if (heardSpeech) {
        silent += data.length / ctx.sampleRate
        if (silent >= SILENCE_STOP_S) stop() // the person finished talking
      }
    }
    source.connect(node); node.connect(mute); mute.connect(ctx.destination)
    const timer = window.setTimeout(() => stop(), MAX_RECORD_MS)
    // Stream live interim previews every 2.2s while speaking so words appear in real time even in recording fallback mode.
    let previewBusy = false, lastPreviewChunks = 0
    const previewTimer = window.setInterval(() => {
      if (finished || !heardSpeech || previewBusy || chunks.length === lastPreviewChunks) return
      const snap = mergeChunks(chunks)
      if (snap.length < ctx.sampleRate * MIN_SPEECH_S) return
      previewBusy = true; lastPreviewChunks = chunks.length
      void request<{ text?: string }>('/api/v1/assistant/transcribe', {
        method: 'POST',
        body: JSON.stringify({ audio: wavBase64(snap, ctx.sampleRate), interim: true }),
      }).then((res) => {
        if (!finished && run.current === ticket && res?.text?.trim()) setText(joinSpeech(base, res.text))
      }).catch(() => { /* ignore transient preview failure */ }).finally(() => { previewBusy = false })
    }, 2200)
    recorder.current = {
      finish: async (send) => {
        if (finished) return
        finished = true; window.clearTimeout(timer); window.clearInterval(previewTimer); recorder.current = null
        try { node.disconnect(); source.disconnect() } catch { /* gone */ }
        stream.getTracks().forEach((t) => t.stop())
        const rate = ctx.sampleRate
        void ctx.close?.()
        const samples = mergeChunks(chunks)
        if (!send || samples.length < rate * MIN_SPEECH_S || !heardSpeech) { if (send && samples.length >= rate * MIN_SPEECH_S) fail('no-speech'); else setStatus('idle'); return }
        setStatus('transcribing')
        const abort = new AbortController()
        const giveUp = window.setTimeout(() => abort.abort(), TRANSCRIBE_TIMEOUT_MS)
        try {
          const { text } = await request<{ text: string }>('/api/v1/assistant/transcribe', { method: 'POST', body: JSON.stringify({ audio: wavBase64(samples, rate), interim: false }), signal: abort.signal })
          if (text?.trim()) { setText(joinSpeech(base, text)); setKind(null); setStatus('idle') } else fail('no-speech')
        } catch { fail('unavailable') }
        finally { window.clearTimeout(giveUp) }
      },
    }
    setStatus('listening')
  }, [fail, setText, stop])

  const startLive = useCallback((ticket: number, C: Ctor) => {
    let base = getText(), committed = ''
    let quickEnds = 0, openedAt = 0
    const open = () => {
      const r = new C(); rec.current = r
      r.lang = 'ar-EG'; r.continuous = true; r.interimResults = true
      r.onresult = (event) => {
        if (run.current !== ticket) return
        let interim = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i]
          if (piece.isFinal) committed = joinSpeech(committed, piece[0].transcript); else interim += piece[0].transcript
        }
        quickEnds = 0
        setText(joinSpeech(base, committed, interim))
      }
      r.onerror = (event) => {
        if (run.current !== ticket) return
        console.warn('[voice] SpeechRecognition error:', event.error) // exact code, for diagnosing a device
        // Silence and aborts are normal: the recognizer ends and onend reopens it.
        if (event.error === 'no-speech' || event.error === 'aborted') return
        rec.current = null
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          const reason = classifyVoiceError(event.error)
          if (reason === 'policy' || !recordable) fail(reason); else switchToRecording(ticket, base)
          return
        }
        // network, audio-capture, language-not-supported…: the browser's recognizer cannot help, record instead.
        if (recordable) switchToRecording(ticket, base); else fail(classifyVoiceError(event.error))
      }
      r.onend = () => {
        if (run.current !== ticket) return
        // Browsers end a session after a pause: continue from what is already in the box until the person stops it.
        quickEnds = Date.now() - openedAt < QUICK_END_MS ? quickEnds + 1 : 0
        if (quickEnds >= QUICK_END_LIMIT) { if (recordable) switchToRecording(ticket, base); else fail('unavailable'); return }
        base = getText(); committed = ''
        window.setTimeout(() => { if (run.current === ticket) begin() }, quickEnds > 0 ? 250 : 0)
      }
    }
    const begin = () => { open(); openedAt = Date.now(); try { rec.current?.start() } catch { if (recordable) switchToRecording(ticket, base); else fail('unavailable') } }
    const switchToRecording = (t: number, from: string) => { if (run.current !== t) return; const next = ++run.current; rec.current = null; setEngine('record'); setStatus('starting'); void startRecording(next, from) }
    setEngine('live'); setStatus('listening')
    begin()
  }, [getText, setText, fail, recordable, startRecording])

  const start = useCallback(() => {
    if (status === 'listening' || status === 'starting' || status === 'transcribing') return
    if (typeof window !== 'undefined' && window.isSecureContext === false) { fail('insecure'); return }
    if (!supported) { fail('unavailable'); return }
    setKind(null)
    const ticket = ++run.current
    if (Ctor) startLive(ticket, Ctor)
    else { setEngine('record'); setStatus('starting'); void startRecording(ticket, getText()) }
  }, [status, supported, Ctor, fail, startLive, startRecording, getText])

  useEffect(() => () => { run.current++; try { rec.current?.abort() } catch { /* gone */ }; void recorder.current?.finish(false) }, [])

  const busy = status === 'listening' || status === 'starting'
  const problem = kind ? VOICE_MESSAGES[kind] : ''
  return {
    supported, status, problem, problemKind: kind,
    listening: busy, transcribing: status === 'transcribing',
    /** words appear while speaking (true) or after the phrase is sent for transcription (false) */
    live: engine === 'live',
    toggle: () => (busy ? stop() : start()), stop,
  }
}
