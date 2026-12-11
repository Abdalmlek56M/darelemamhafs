import { useCallback, useEffect, useRef, useState } from 'react'
import { joinSpeech } from './assistantChat'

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

/** Live voice typing in Egyptian Arabic: the words appear in the box while the person speaks (browser speech recognition). */
export function useVoiceInput(getText: () => string, setText: (value: string) => void) {
  const Ctor = recognitionCtor()
  const supported = Ctor !== null
  const [listening, setListening] = useState(false)
  const [problem, setProblem] = useState('')
  const rec = useRef<Recognition | null>(null)
  const want = useRef(false)

  const stop = useCallback(() => { want.current = false; setListening(false); try { rec.current?.stop() } catch { /* already stopped */ } }, [])

  const start = useCallback(() => {
    if (!Ctor || want.current) return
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
  }, [Ctor, getText, setText, stop])

  useEffect(() => stop, [stop])
  return { supported, listening, problem, toggle: () => (want.current ? stop() : start()), stop }
}
