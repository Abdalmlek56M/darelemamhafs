import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Bot, Check, Copy, Maximize2, Minimize2, Minus, RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import { request } from '../../services/apiClient'
import { cleanQuestion, loadDraft, loadTurns, recentTurns, replyBlocks, saveDraft, saveTurns, shortcutFor, suggestionsFor, SURFACE_LABEL, tagline, TIER_LABEL, type AssistantTurn, type Surface, type Tier } from '../../lib/assistantChat'
import { useVoiceInput } from '../../lib/useVoiceInput'
import { useLocale } from '../../i18n'
import AssistantComposer, { type PendingAttachment } from './AssistantComposer'
import './assistant.css'

const storage = typeof window === 'undefined' ? undefined : window.sessionStorage
const FOCUSABLE = 'button:not([disabled]),textarea,[href],input,[tabindex]:not([tabindex="-1"])'

function Reply({ text }: { text: string }) {
  return <>{replyBlocks(text).map((block, i) => block.kind === 'p'
    ? <p key={i}>{block.text}</p>
    : block.kind === 'ul'
      ? <ul key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul>
      : <ol key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ol>)}</>
}

/** ADR-0011: asks Dar.Api, which signs and forwards to the school assistant. Answers and drafts only; it never changes data.
 *  Desktop: a small floating chat window (no backdrop, the page stays usable). Phone: a bottom sheet. "Expand" = full page. */
export default function AssistantDrawer({ surface }: { surface: Surface }) {
  const { dir, tr } = useLocale()
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [turns, setTurns] = useState<AssistantTurn[]>(() => loadTurns(storage))
  const [text, setText] = useState(() => loadDraft(storage))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [copied, setCopied] = useState<number | null>(null)
  const [tier, setTier] = useState<Tier | null>(null) // who the server says is asking (it decides from the real session)
  const [attachments, setAttachments] = useState<PendingAttachment[]>([])
  const [notes, setNotes] = useState<string[]>([])
  const [proposalCount, setProposalCount] = useState(0)
  const endRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const micRef = useRef<HTMLButtonElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const winRef = useRef<HTMLElement>(null)
  const textRef = useRef(text)
  textRef.current = text
  const getText = useCallback(() => textRef.current, [])
  const voice = useVoiceInput(getText, setText)
  const stopVoice = voice.stop

  useEffect(() => { saveTurns(storage, turns) }, [turns])
  useEffect(() => { saveDraft(storage, text) }, [text])
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' }) }, [turns, busy, open, expanded])
  useEffect(() => { const openIt = () => setOpen(true); window.addEventListener('dar:assistant-open', openIt); return () => window.removeEventListener('dar:assistant-open', openIt) }, [])
  const wasOpen = useRef(false)
  useEffect(() => { if (open) boxRef.current?.focus(); else if (wasOpen.current) (document.querySelector<HTMLButtonElement>('[data-member-assistant]') ?? fabRef.current)?.focus(); wasOpen.current = open }, [open])
  useEffect(() => {
    const box = boxRef.current
    if (box) { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 140) + 'px'; box.style.overflowY = box.scrollHeight > 140 ? 'auto' : 'hidden' }
  }, [text, open])

  const close = useCallback(() => { stopVoice(); setOpen(false); setExpanded(false) }, [stopVoice])

  async function ask(raw: string, starterId?: string) {
    const question = cleanQuestion(raw)
    const sendingFiles = attachments
    if (!question && !starterId && sendingFiles.length === 0) return
    if (busy) return
    stopVoice()
    const history = recentTurns(turns)
    const displayPrompt = question || (sendingFiles.length > 0 ? `📎 ${sendingFiles.map((f) => f.name).join('، ')}` : '')
    if (displayPrompt) setTurns((all) => [...all, { from: 'user', text: displayPrompt }])
    setText(''); setAttachments([]); setError(''); setNotes([]); setBusy(true); setLastQuestion(question)
    try {
      const payload: Record<string, unknown> = { question, history, surface }
      if (starterId) payload.starter = starterId
      if (sendingFiles.length > 0) payload.attachments = sendingFiles
      const answer = await request<{ reply: string; tier?: Tier; notes?: string[]; proposals?: unknown[] }>('/api/v1/assistant/ask', { method: 'POST', body: JSON.stringify(payload) })
      setTurns((all) => [...all, { from: 'assistant', text: answer.reply }])
      if (answer.tier) setTier(answer.tier)
      if (Array.isArray(answer.notes) && answer.notes.length > 0) setNotes(answer.notes)
      if (Array.isArray(answer.proposals) && answer.proposals.length > 0) setProposalCount((c) => c + answer.proposals!.length)
      setLastQuestion('')
    } catch (e) {
      setText((current) => current || question) // the question comes back to the box so nothing typed is lost
      if (sendingFiles.length > 0) setAttachments(sendingFiles)
      setError(e instanceof Error && e.message ? e.message : 'المساعد مش متاح دلوقتي، جرّب تاني بعد شوية.')
    } finally { setBusy(false) }
  }

  function act(kind: ReturnType<typeof shortcutFor>, event: { preventDefault(): void }) {
    if (!kind) return false
    event.preventDefault()
    if (kind === 'toggle') { if (open) close(); else setOpen(true) }
    else if (kind === 'close') { if (expanded) setExpanded(false); else close() }
    else if (kind === 'expand') setExpanded((v) => !v)
    else if (kind === 'mic') voice.toggle()
    else if (kind === 'send') void ask(text)
    return true
  }
  // Global keys work anywhere on the page (Alt+A to open); the rest only when the window is open.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const kind = shortcutFor(event, open, false)
      if (kind === 'send') return
      act(kind, event)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  function boxKey(event: KeyboardEvent) { // only Enter is handled here: every other shortcut bubbles to the window listener
    if (shortcutFor({ key: event.key, shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, isComposing: event.nativeEvent.isComposing }, true, true) === 'send') { event.preventDefault(); void ask(text) }
  }
  // Small screens and the expanded view are modal: keep Tab inside the window.
  function trapTab(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !winRef.current) return
    const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width:760px)').matches
    if (!expanded && !phone) return // the small desktop window is not modal: Tab may leave it
    const items = Array.from(winRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (items.length === 0) return
    const [first, last] = [items[0], items[items.length - 1]]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  function retry() {
    // The failed question is already in the log: drop it and send it again.
    setTurns((all) => (all[all.length - 1]?.from === 'user' ? all.slice(0, -1) : all))
    void ask(lastQuestion)
  }
  async function copy(index: number, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(index); setTimeout(() => setCopied(null), 1500) } catch { /* clipboard blocked */ }
  }
  function reset() { stopVoice(); setTurns([]); setAttachments([]); setNotes([]); setProposalCount(0); setError(''); setLastQuestion(''); boxRef.current?.focus() }
  const visitor = tier === 'public' || (!tier && (surface === 'home' || surface === 'login'))
  const allowFiles = surface === 'teacher' || surface === 'supervisor' || surface === 'admin' || tier === 'teacher' || tier === 'supervisor' || tier === 'admin'

  return <>
    {!open && <button ref={fabRef} type="button" className="assistant-fab" data-nav={surface === 'teacher' || surface === 'supervisor' || surface === 'admin' ? '' : undefined} aria-label={tr('اسأل مساعد الدار', 'Ask Dar Assistant')} title={tr('اسأل مساعد الدار (Alt+A)', 'Ask Dar Assistant (Alt+A)')} onClick={() => setOpen(true)}>
      <Bot size={24} /><span>{tr('اسأل المساعد', 'Ask Assistant')}</span>
    </button>}
    {open && <>
      <div className="assistant-scrim" onClick={close} aria-hidden="true" data-expanded={expanded || undefined} />
      <section ref={winRef} dir={dir} className={'assistant-window' + (expanded ? ' expanded' : '')} role="dialog" aria-modal="false" aria-label={tr('مساعد الدار', 'Dar Assistant')} onKeyDown={trapTab}>
        <div className="assistant-grip" aria-hidden="true" />
        <header>
          <span className="assistant-avatar" aria-hidden="true"><Sparkles size={20} /></span>
          <div><strong>{tr('مساعد الدار', 'Dar Assistant')}</strong><span className="assistant-where" title={tr('البوابة اللي إنت فيها', 'Current portal')}>{SURFACE_LABEL[surface]}{tier && <b>{TIER_LABEL[tier]}</b>}</span><small>{tagline(tier, surface)}</small></div>
          {turns.length > 0 && <button type="button" className="assistant-icon" aria-label={tr('محادثة جديدة', 'New conversation')} title={tr('محادثة جديدة', 'New conversation')} onClick={reset}><Trash2 size={18} /></button>}
          <button type="button" className="assistant-icon assistant-expand" aria-label={expanded ? tr('تصغير', 'Minimize') : tr('تكبير لصفحة كاملة', 'Expand to full screen')} title={(expanded ? tr('تصغير', 'Minimize') : tr('تكبير', 'Expand')) + ' (Alt+E)'} aria-pressed={expanded} onClick={() => setExpanded((v) => !v)}>{expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
          <button type="button" className="assistant-icon" aria-label={tr('إغلاق', 'Close')} title={tr('إغلاق (Esc)', 'Close (Esc)')} onClick={close}><Minus size={20} /></button>
        </header>
        <div className="assistant-log" role="log" aria-live="polite" aria-busy={busy}>
          {turns.length === 0 && <div className="assistant-welcome">
            <h2>{visitor ? tr('أهلًا بيك في دار الإمام حفص 👋', 'Welcome to Dar Al-Imam Hafs 👋') : tr('أهلًا بيك 👋', 'Welcome 👋')}</h2>
            <p>{visitor ? tr('اسألني عن برامج الدار والتسجيل والتواصل. تقدر تكتب أو تتكلم بالمايك.', 'Ask me about academy programs, enrollment, or contact info. Type or speak with the mic.') : surface === 'portal' ? tr('اسألني عن مواعيد الحلقة أو خطوات متابعة الحفظ والحضور. لو بتتابع أكتر من ابن، حدّد اسمه في السؤال.', 'Ask about classes, progress or attendance. Include the child’s name if you follow several students.') : tr('اسألني عن الغياب والمتأخرات والحلقات، أو خليني أجهّز لك رسالة. تقدر تكتب أو تتكلم بالمايك.', 'Ask me about attendance, overdue dues, circles, or drafting messages. Type or speak with the mic.')}</p>
            <div className="assistant-chips">{suggestionsFor(surface, tier).map((q) => <button key={q} type="button" onClick={() => void ask(q)}>{q}</button>)}</div>
          </div>}
          {turns.map((turn, i) => <div key={i} className={'assistant-turn ' + turn.from}>
            {turn.from === 'assistant' ? <Reply text={turn.text} /> : <p>{turn.text}</p>}
            {turn.from === 'assistant' && <button type="button" className="assistant-copy" aria-label={tr('نسخ الرد', 'Copy reply')} onClick={() => void copy(i, turn.text)}>{copied === i ? <><Check size={14} /> {tr('اتنسخ', 'Copied')}</> : <><Copy size={14} /> {tr('نسخ', 'Copy')}</>}</button>}
          </div>)}
          {busy && <div className="assistant-turn assistant assistant-typing" role="status" aria-label={tr('المساعد بيكتب', 'Assistant is typing')}><i /><i /><i /></div>}
          {notes.length > 0 && <div className="assistant-notes" role="status">{notes.map((n, i) => <p key={i}>{n}</p>)}</div>}
          {proposalCount > 0 && <div className="assistant-proposal-banner" role="status">{tr(`تمت إضافة ${proposalCount} اقتراح لقائمة الموافقات في لوحة الإدارة للمراجعة قبل التنفيذ.`, `Added ${proposalCount} proposal(s) to the Admin Approvals queue for review.`)}</div>}
          {error && <div className="assistant-error" role="alert"><span>{error}</span>{lastQuestion && <button type="button" onClick={retry}><RotateCcw size={14} /> {tr('حاول تاني', 'Try again')}</button>}</div>}
          <div ref={endRef} />
        </div>
        <AssistantComposer
          ref={boxRef}
          micRef={micRef}
          text={text}
          setText={setText}
          busy={busy}
          voice={voice}
          onSend={() => void ask(text)}
          onKey={boxKey}
          canAttach={!visitor}
          allowFiles={allowFiles}
          attachments={attachments}
          onAddAttachments={(items) => setAttachments((prev) => [...prev, ...items].slice(0, allowFiles ? 3 : 2))}
          onRemoveAttachment={(idx) => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
        />
        <p className="assistant-hint">{tr('Enter للإرسال · Shift+Enter سطر جديد · Alt+E تكبير · Esc إغلاق', 'Enter Send · Shift+Enter New line · Alt+E Expand · Esc Close')}</p>
      </section>
    </>}
  </>
}
