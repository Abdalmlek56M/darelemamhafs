import { forwardRef, type FormEvent, type KeyboardEvent } from 'react'
import { Loader2, Mic, Send, Square } from 'lucide-react'
import type { useVoiceInput } from '../../lib/useVoiceInput'

type Voice = ReturnType<typeof useVoiceInput>
type Props = { text: string; setText: (v: string) => void; busy: boolean; voice: Voice; onSend: () => void; onKey: (e: KeyboardEvent) => void; micRef: React.Ref<HTMLButtonElement> }

/** What the voice state means to the person, in one line under the box. */
function voiceLine(voice: Voice): { text: string; tone: 'on' | 'wait' | 'err' } | null {
  if (voice.status === 'starting') return { text: 'بفتح المايك… اسمح للمتصفح لو سأل.', tone: 'wait' }
  if (voice.status === 'listening') return { text: voice.live ? 'بسمعك… اتكلم وهتشوف الكلام بيتكتب.' : 'بسجّل… اتكلم، وهوقف لوحدي لما تسكت.', tone: 'on' }
  if (voice.status === 'transcribing') return { text: 'بكتب كلامك…', tone: 'wait' }
  if (voice.problem) return { text: voice.problem, tone: 'err' }
  return null
}

const AssistantComposer = forwardRef<HTMLTextAreaElement, Props>(function AssistantComposer({ text, setText, busy, voice, onSend, onKey, micRef }, boxRef) {
  const line = voiceLine(voice)
  const submit = (event: FormEvent) => { event.preventDefault(); onSend() }
  return <div className="assistant-composer">
    {line && <p className={'assistant-voice-line ' + line.tone} role={line.tone === 'err' ? 'alert' : 'status'}>
      {line.tone === 'wait' && <Loader2 size={14} className="assistant-spin" aria-hidden="true" />}{line.text}
    </p>}
    <form onSubmit={submit}>
      <label className="sr-only" htmlFor="assistant-box">سؤالك للمساعد</label>
      <textarea id="assistant-box" ref={boxRef} value={text} maxLength={2000} rows={1} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
        enterKeyHint="send" autoComplete="off" placeholder={voice.listening ? 'اتكلم…' : 'اكتب سؤالك أو اضغط المايك…'} />
      {voice.supported && <button ref={micRef} type="button" className={'assistant-mic' + (voice.listening ? ' on' : '')} aria-pressed={voice.listening}
        aria-label={voice.listening ? 'إيقاف المايك' : 'اتكلم'} title={(voice.listening ? 'إيقاف المايك' : 'اتكلم بالمايك') + ' (Alt+M)'} onClick={voice.toggle} disabled={voice.transcribing}>
        {voice.transcribing ? <Loader2 size={20} className="assistant-spin" /> : voice.listening ? <Square size={18} /> : <Mic size={20} />}
      </button>}
      <button type="submit" className="assistant-send" disabled={busy || !text.trim()} aria-label="إرسال" title="إرسال (Enter)"><Send size={18} /></button>
    </form>
  </div>
})
export default AssistantComposer
