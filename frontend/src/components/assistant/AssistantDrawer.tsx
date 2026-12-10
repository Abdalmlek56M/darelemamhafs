import { useRef, useState, type FormEvent } from 'react'
import { Bot, Send, X } from 'lucide-react'
import { request } from '../../services/apiClient'
import { cleanQuestion, recentTurns, type AssistantTurn } from '../../lib/assistantChat'
import './assistant.css'

/** ADR-0011: asks Dar.Api, which signs and forwards to the school assistant. Read-only answers. */
export default function AssistantDrawer() {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<AssistantTurn[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const question = cleanQuestion(text)
    if (!question || busy) return
    const history = recentTurns(turns)
    setTurns((all) => [...all, { from: 'user', text: question }])
    setText(''); setError(''); setBusy(true)
    try {
      const answer = await request<{ reply: string }>('/api/v1/assistant/ask', { method: 'POST', body: JSON.stringify({ question, history }) })
      setTurns((all) => [...all, { from: 'assistant', text: answer.reply }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'المساعد مش متاح دلوقتي.')
    } finally {
      setBusy(false)
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: 'end' }))
    }
  }

  return <>
    <button type="button" className="assistant-fab" aria-label="اسأل المساعد" title="اسأل المساعد" onClick={() => setOpen(true)}><Bot size={22} /></button>
    {open && <aside className="assistant-drawer" role="dialog" aria-label="مساعد الدار">
      <header><strong>مساعد الدار</strong><span>للقراءة والإجابة فقط، لا يغيّر أي بيانات</span><button type="button" aria-label="إغلاق" onClick={() => setOpen(false)}><X size={18} /></button></header>
      <div className="assistant-log" aria-live="polite">
        {turns.length === 0 && <p className="assistant-empty">اسألني عن الرسائل والردود والمعلومات المعتمدة.</p>}
        {turns.map((turn, i) => <p key={i} className={'assistant-turn ' + turn.from}>{turn.text}</p>)}
        {busy && <p className="assistant-turn assistant">جارٍ التفكير…</p>}
        {error && <p className="assistant-error" role="alert">{error}</p>}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit}><textarea value={text} maxLength={2000} rows={2} placeholder="اكتب سؤالك…" aria-label="سؤالك للمساعد" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(e) }} /><button type="submit" disabled={busy || !text.trim()} aria-label="إرسال"><Send size={18} /></button></form>
    </aside>}
  </>
}
