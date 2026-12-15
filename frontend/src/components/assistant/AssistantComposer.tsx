import { forwardRef, useRef, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { Loader2, Mic, Paperclip, Send, Square, X } from 'lucide-react'
import type { useVoiceInput } from '../../lib/useVoiceInput'
import { useLocale } from '../../i18n'

export type PendingAttachment = { kind: 'image' | 'file'; name: string; data: string }

type Voice = ReturnType<typeof useVoiceInput>
type Props = {
  text: string
  setText: (v: string) => void
  busy: boolean
  voice: Voice
  onSend: () => void
  onKey: (e: KeyboardEvent) => void
  micRef: React.Ref<HTMLButtonElement>
  canAttach?: boolean
  allowFiles?: boolean
  attachments?: PendingAttachment[]
  onAddAttachments?: (items: PendingAttachment[]) => void
  onRemoveAttachment?: (index: number) => void
}

/** What the voice state means to the person, in one line under the box. */
function voiceLine(voice: Voice, tr: (ar: string, en: string) => string): { text: string; tone: 'on' | 'wait' | 'err' } | null {
  if (voice.status === 'starting') return { text: tr('بفتح المايك… اسمح للمتصفح لو سأل.', 'Opening mic… allow browser permission if prompted.'), tone: 'wait' }
  if (voice.status === 'listening') return { text: voice.live ? tr('بسمعك… اتكلم وهتشوف الكلام بيتكتب.', 'Listening… speak and watch your words appear.') : tr('بسجّل… اتكلم، وهوقف لوحدي لما تسكت.', 'Recording… speak now and I’ll stop when you pause.'), tone: 'on' }
  if (voice.status === 'transcribing') return { text: tr('بكتب كلامك…', 'Transcribing…'), tone: 'wait' }
  if (voice.problem) return { text: voice.problem, tone: 'err' }
  return null
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : ''
      const comma = raw.indexOf(',')
      resolve(comma >= 0 ? raw.slice(comma + 1) : raw)
    }
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

const AssistantComposer = forwardRef<HTMLTextAreaElement, Props>(function AssistantComposer(
  { text, setText, busy, voice, onSend, onKey, micRef, canAttach, allowFiles, attachments = [], onAddAttachments, onRemoveAttachment },
  boxRef,
) {
  const { tr } = useLocale()
  const fileRef = useRef<HTMLInputElement>(null)
  const line = voiceLine(voice, tr)
  const submit = (event: FormEvent) => { event.preventDefault(); onSend() }
  const maxFiles = allowFiles ? 3 : 2

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []).slice(0, Math.max(0, maxFiles - attachments.length))
    event.target.value = ''
    if (picked.length === 0 || !onAddAttachments) return
    const next: PendingAttachment[] = []
    for (const file of picked) {
      const isImage = file.type.startsWith('image/')
      const limit = isImage ? 4 * 1024 * 1024 : 6 * 1024 * 1024
      if (file.size > limit) continue
      if (!isImage && !allowFiles) continue
      try {
        const data = await readAsBase64(file)
        if (data) next.push({ kind: isImage ? 'image' : 'file', name: file.name.slice(0, 80), data })
      } catch { /* ignore unreadable file */ }
    }
    if (next.length > 0) onAddAttachments(next)
  }

  return <div className="assistant-composer">
    {line && <p className={'assistant-voice-line ' + line.tone} role={line.tone === 'err' ? 'alert' : 'status'}>
      {line.tone === 'wait' && <Loader2 size={14} className="assistant-spin" aria-hidden="true" />}{line.text}
    </p>}
    {attachments.length > 0 && <div className="assistant-attach-list" aria-label="المرفقات">
      {attachments.map((item, idx) => <span key={`${item.name}-${idx}`} className="assistant-attach-chip">
        <span>{item.kind === 'image' ? '🖼️' : '📄'} {item.name}</span>
        {onRemoveAttachment && <button type="button" aria-label={`حذف ${item.name}`} onClick={() => onRemoveAttachment(idx)}><X size={13} /></button>}
      </span>)}
    </div>}
    <form onSubmit={submit} className="assistant-form-card">
      <label className="sr-only" htmlFor="assistant-box">{tr('سؤالك للمساعد', 'Your question for the assistant')}</label>
      <textarea id="assistant-box" ref={boxRef} value={text} maxLength={2000} rows={1} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
        enterKeyHint="send" autoComplete="off" placeholder={voice.listening ? tr('بسمعك… اتكلم دلوقتي', 'Listening… speak now') : tr('اكتب سؤالك هنا أو اضغط المايك…', 'Type your question or tap the mic…')} />
      <div className="assistant-form-bar">
        <div className="assistant-form-tools">
          {canAttach && <>
            <input ref={fileRef} type="file" hidden multiple accept={allowFiles ? 'image/*,.pdf,.doc,.docx,.txt' : 'image/*'} onChange={(e) => void onPick(e)} />
            <button type="button" className="assistant-attach-btn" aria-label={tr('إرفاق صورة أو ملف', 'Attach image or file')} title={tr('إرفاق صورة أو ملف', 'Attach image or file')}
              disabled={busy || attachments.length >= maxFiles} onClick={() => fileRef.current?.click()}>
              <Paperclip size={18} />
            </button>
          </>}
          {voice.supported && <button ref={micRef} type="button" className={'assistant-mic' + (voice.listening ? ' on' : '')} aria-pressed={voice.listening}
            aria-label={voice.listening ? tr('إيقاف المايك', 'Stop microphone') : tr('اتكلم', 'Speak')} title={(voice.listening ? tr('إيقاف المايك', 'Stop microphone') : tr('اتكلم بالمايك', 'Speak with microphone')) + ' (Alt+M)'} onClick={voice.toggle} disabled={voice.transcribing}>
            {voice.transcribing ? <Loader2 size={18} className="assistant-spin" /> : voice.listening ? <Square size={16} /> : <Mic size={18} />}
          </button>}
        </div>
        <button type="submit" className="assistant-send" disabled={busy || (!text.trim() && attachments.length === 0)} aria-label={tr('إرسال', 'Send')} title={tr('إرسال (Enter)', 'Send (Enter)')}><Send size={17} /></button>
      </div>
    </form>
  </div>
})
export default AssistantComposer
