import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Bot, Check, Copy, Mic, RotateCcw, Send, Sparkles, Square, Trash2, X } from 'lucide-react'
import { request } from '../../services/apiClient'
import { cleanQuestion, loadTurns, recentTurns, replyBlocks, saveTurns, suggestionsFor, SURFACE_LABEL, tagline, TIER_LABEL, type AssistantTurn, type Surface, type Tier } from '../../lib/assistantChat'
import { useVoiceInput } from '../../lib/useVoiceInput'
import './assistant.css'

const storage = typeof window === 'undefined' ? undefined : window.sessionStorage

function Reply({ text }: { text: string }) {
  return <>{replyBlocks(text).map((block, i) => block.kind === 'p'
    ? <p key={i}>{block.text}</p>
    : block.kind === 'ul'
      ? <ul key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul>
      : <ol key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ol>)}</>
}

/** ADR-0011: asks Dar.Api, which signs and forwards to the school assistant. Answers and drafts only; it never changes data. */
export default function AssistantDrawer({ surface }: { surface: Surface }) {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<AssistantTurn[]>(() => loadTurns(storage))
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [copied, setCopied] = useState<number | null>(null)
  const [tier, setTier] = useState<Tier | null>(null) // who the server says is asking (it decides from the real session)
  const endRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const textRef = useRef(text)
  textRef.current = text
  const getText = useCallback(() => textRef.current, [])
  const voice = useVoiceInput(getText, setText)

  useEffect(() => { saveTurns(storage, turns) }, [turns])
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [turns, busy, open])
  useEffect(() => { if (open) boxRef.current?.focus() }, [open])
  useEffect(() => {
    const box = boxRef.current
    if (box) { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 140) + 'px' }
  }, [text, open])

  const close = useCallback(() => { voice.stop(); setOpen(false); fabRef.current?.focus() }, [voice])

  async function ask(raw: string) {
    const question = cleanQuestion(raw)
    if (!question || busy) return
    voice.stop()
    const history = recentTurns(turns)
    setTurns((all) => [...all, { from: 'user', text: question }])
    setText(''); setError(''); setBusy(true); setLastQuestion(question)
    try {
      const answer = await request<{ reply: string; tier?: Tier }>('/api/v1/assistant/ask', { method: 'POST', body: JSON.stringify({ question, history, surface }) })
      setTurns((all) => [...all, { from: 'assistant', text: answer.reply }])
      if (answer.tier) setTier(answer.tier)
      setLastQuestion('')
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'المساعد مش متاح دلوقتي، جرّب تاني بعد شوية.')
    } finally { setBusy(false) }
  }

  function submit(event: FormEvent) { event.preventDefault(); void ask(text) }
  function keys(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(text) }
    if (event.key === 'Escape') close()
  }
  function retry() {
    // The failed question is already in the log: drop it and send it again.
    setTurns((all) => (all[all.length - 1]?.from === 'user' ? all.slice(0, -1) : all))
    void ask(lastQuestion)
  }
  async function copy(index: number, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(index); setTimeout(() => setCopied(null), 1500) } catch { /* clipboard blocked */ }
  }
  function reset() { voice.stop(); setTurns([]); setError(''); setLastQuestion(''); boxRef.current?.focus() }

  return <>
    <button ref={fabRef} type="button" className="assistant-fab" aria-label="اسأل مساعد الدار" title="اسأل مساعد الدار" onClick={() => setOpen(true)}>
      <Bot size={24} /><span>اسأل المساعد</span>
    </button>
    {open && <>
      <div className="assistant-scrim" onClick={close} aria-hidden="true" />
      <aside className="assistant-drawer" role="dialog" aria-modal="true" aria-label="مساعد الدار" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
        <header>
          <span className="assistant-avatar" aria-hidden="true"><Sparkles size={20} /></span>
          <div><strong>مساعد الدار</strong><span className="assistant-where" title="البوابة اللي إنت فيها">{SURFACE_LABEL[surface]}{tier && <b>{TIER_LABEL[tier]}</b>}</span><small>{tagline(tier, surface)}</small></div>
          {turns.length > 0 && <button type="button" className="assistant-icon" aria-label="محادثة جديدة" title="محادثة جديدة" onClick={reset}><Trash2 size={18} /></button>}
          <button type="button" className="assistant-icon" aria-label="إغلاق" title="إغلاق" onClick={close}><X size={20} /></button>
        </header>
        <div className="assistant-log" aria-live="polite">
          {turns.length === 0 && <div className="assistant-welcome">
            <h2>{tier === 'public' || (!tier && (surface === 'home' || surface === 'login')) ? 'أهلًا بيك في دار الإمام حفص 👋' : 'أهلًا بيك 👋'}</h2>
            <p>{tier === 'public' || (!tier && (surface === 'home' || surface === 'login')) ? 'اسألني عن برامج الدار والتسجيل والتواصل. تقدر تكتب أو تتكلم بالمايك.' : 'اسألني عن الغياب والمتأخرات والحلقات، أو خليني أجهّز لك رسالة. تقدر تكتب أو تتكلم بالمايك.'}</p>
            <div className="assistant-chips">{suggestionsFor(surface, tier).map((q) => <button key={q} type="button" onClick={() => void ask(q)}>{q}</button>)}</div>
          </div>}
          {turns.map((turn, i) => <div key={i} className={'assistant-turn ' + turn.from}>
            {turn.from === 'assistant' ? <Reply text={turn.text} /> : <p>{turn.text}</p>}
            {turn.from === 'assistant' && <button type="button" className="assistant-copy" aria-label="نسخ الرد" onClick={() => void copy(i, turn.text)}>{copied === i ? <><Check size={14} /> اتنسخ</> : <><Copy size={14} /> نسخ</>}</button>}
          </div>)}
          {busy && <div className="assistant-turn assistant assistant-typing" role="status" aria-label="المساعد بيكتب"><i /><i /><i /></div>}
          {error && <div className="assistant-error" role="alert"><span>{error}</span>{lastQuestion && <button type="button" onClick={retry}><RotateCcw size={14} /> حاول تاني</button>}</div>}
          <div ref={endRef} />
        </div>
        {voice.problem && <p className="assistant-voice-note" role="alert">{voice.problem}</p>}
        <form onSubmit={submit}>
          <textarea ref={boxRef} value={text} maxLength={2000} rows={1} aria-label="سؤالك للمساعد" onChange={(e) => setText(e.target.value)} onKeyDown={keys}
            placeholder={voice.transcribing ? 'بكتب كلامك…' : voice.listening ? (voice.live ? 'بسمعك… اتكلم وهتشوف الكلام بيتكتب' : 'بسجّل… اتكلم ثم اضغط إيقاف') : 'اكتب سؤالك أو اضغط المايك…'} />
          {voice.supported && <button type="button" className={'assistant-mic' + (voice.listening ? ' on' : '')} aria-pressed={voice.listening} aria-label={voice.listening ? 'إيقاف الاستماع' : 'اتكلم'} title={voice.listening ? 'اضغط عشان توقف' : 'اضغط واتكلم'} onClick={voice.toggle} disabled={voice.transcribing}>{voice.listening ? <Square size={18} /> : <Mic size={20} />}</button>}
          <button type="submit" className="assistant-send" disabled={busy || !text.trim()} aria-label="إرسال"><Send size={18} /></button>
        </form>
        <p className="assistant-hint">Enter للإرسال، Shift+Enter لسطر جديد</p>
      </aside>
    </>}
  </>
}
