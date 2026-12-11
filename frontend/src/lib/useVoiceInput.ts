import { useCallback, useEffect, useRef, useState } from 'react'
import { joinSpeech } from './assistantChat'
import { request } from '../services/apiClient'
import { mergeChunks, wavBase64 } from './wavEncode'

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type RecognitionEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }
type Ctor = new () => Recognition

function recognitionCtor(): Ctor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const MAX_RECORD_MS = 60_000

function canRecordAudio(): boolean {
  if (typeof window === 'undefined') return false
  const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }
  return typeof navigator.mediaDevices?.getUserMedia === 'function' && Boolean(w.AudioContext ?? w.webkitAudioContext)
}

/** Voice typing in Egyptian Arabic. Chrome/Edge/Safari: live words while speaking. Elsewhere: record, then the assistant transcribes the phrase. */
export function useVoiceInput(getText: () => string, setText: (value: string) => void) {
  const Ctor = recognitionCtor()
  const recordable = canRecordAudio()
  const supported = Ctor !== null || recordable
  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const recorder = useRef<{ stop: () => Promise<void> } | null>(null)
  const [problem, setProblem] = useState('')
  const rec = useRef<Recognition | null>(null)
  const want = useRef(false)

  const stop = useCallback(() => {
    want.current = false; setListening(false)
    try { rec.current?.stop() } catch { /* already stopped */ }
    void recorder.current?.stop()
  }, [])

  // Fallback engine: capture the phrase, then send it once to the assistant (through Dar.Api) for transcription.
  const startRecording = useCallback(async () => {
    setProblem('')
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }) }
    catch { setProblem('اسمح للمتصفح باستخدام الميكروفون من أيقونة القفل جنب العنوان.'); want.current = false; setListening(false); return }
    const Audio = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
    const ctx = new (Audio.AudioContext ?? Audio.webkitAudioContext!)()
    await ctx.resume?.()
    const source = ctx.createMediaStreamSource(stream)
    const node = ctx.createScriptProcessor(4096, 1, 1)
    const mute = ctx.createGain(); mute.gain.value = 0
    const chunks: Float32Array[] = []
    node.onaudioprocess = (event) => { chunks.push(new Float32Array(event.inputBuffer.getChannelData(0))) }
    source.connect(node); node.connect(mute); mute.connect(ctx.destination)
    const base = getText()
    let finished = false
    const timer = window.setTimeout(() => stop(), MAX_RECORD_MS)
    recorder.current = {
      stop: async () => {
        if (finished) return
        finished = true; window.clearTimeout(timer); recorder.current = null
        try { node.disconnect(); source.disconnect() } catch { /* gone */ }
        stream.getTracks().forEach((track) => track.stop())
        const rate = ctx.sampleRate
        void ctx.close?.()
        const samples = mergeChunks(chunks)
        if (samples.length < rate * 0.4) return // too short to be speech
        setTranscribing(true)
        try {
          const { text } = await request<{ text: string }>('/api/v1/assistant/transcribe', { method: 'POST', body: JSON.stringify({ audio: wavBase64(samples, rate), interim: false }) })
          if (text) setText(joinSpeech(base, text))
          else setProblem('ما سمعتش كلام واضح، جرّب تاني.')
        } catch (error) { setProblem(error instanceof Error && error.message ? error.message : 'الكتابة بالصوت مش متاحة دلوقتي، اكتب سؤالك.') }
        finally { setTranscribing(false) }
      }
    }
  }, [getText, setText, stop])

  const start = useCallback(() => {
    if (want.current || transcribing) return
    if (!Ctor) { if (recordable) { want.current = true; setListening(true); void startRecording() } return }
    setProblem(''); want.current = true; setListening(true)
    let base = getText(), committed = ''
    const open = () => {
      const r = new Ctor(); rec.current = r
      r.lang = 'ar-EG'; r.continuous = true; r.interimResults = true
      r.onresult = (event) => {
        let interim = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i]
          if (piece.isFinal) committed = joinSpeech(committed, piece[0].transcript); else interim += piece[0].transcript
        }
        setText(joinSpeech(base, committed, interim))
      }
      r.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') { setProblem('اسمح للمتصفح باستخدام الميكروفون من أيقونة القفل جنب العنوان.'); stop() }
        else if (event.error === 'network' || event.error === 'audio-capture' || event.error === 'language-not-supported') { setProblem('الكتابة بالصوت مش شغالة دلوقتي، اكتب سؤالك.'); stop() }
      }
      // Browsers end a session after a pause: continue from what is already in the box until the person stops it.
      r.onend = () => { if (want.current) { base = getText(); committed = ''; try { open(); rec.current?.start() } catch { stop() } } }
    }
    open()
    try { rec.current?.start() } catch { stop() }
  }, [Ctor, recordable, transcribing, startRecording, getText, setText, stop])

  useEffect(() => stop, [stop])
  return { supported, listening, transcribing, live: Ctor !== null, problem, toggle: () => (want.current ? stop() : start()), stop }
}
