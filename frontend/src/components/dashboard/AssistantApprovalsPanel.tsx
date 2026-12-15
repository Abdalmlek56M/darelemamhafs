import { useCallback, useEffect, useState } from 'react'
import { Check, CheckCircle2, Clock, Edit3, RefreshCw, Sparkles, X } from 'lucide-react'
import { request } from '../../services/apiClient'

export type AssistantActionItem = {
  id: string
  kind: 'guardian_followup' | 'dar_enroll' | string
  label: string
  state: string
  urgency?: number
  expiresAt?: string
  phone?: string
  text?: string
  reason?: string
  students?: string[]
  studentName?: string
  circleName?: string
}

type HistoryEvent = { at: string; event: string; actor: string }

const KIND_LABEL: Record<string, string> = {
  guardian_followup: 'رسالة متابعة واتساب',
  teacher_followup: 'تذكير معلمة بتسجيل الحضور',
  wa_broadcast_circle: 'رسالة جماعية للحلقة',
  dar_enroll: 'تسجيل في حلقة',
  dar_create_student: 'إضافة طالب جديد',
  dar_update_student: 'تحديث بيانات طالب',
  dar_create_circle: 'إنشاء حلقة جديدة',
  dar_assign_teacher: 'تعيين معلمة لحلقة',
  dar_create_teacher: 'إضافة معلمة جديدة',
  dar_transfer_student: 'نقل أو سحب قيد طالب',
  dar_mark_attendance: 'تسجيل حضور أو غياب',
  dar_add_note: 'إضافة ملاحظة متابعة',
  dar_record_payment: 'تسجيل دفعة مالية',
  dar_record_expense: 'تسجيل مصروف تشغيلي',
  dar_review_request: 'مراجعة طلب معلمة',
  dar_link_user: 'ربط حساب بدور أو طالب',
  dar_onboard_group: 'تسجيل مجموعة طلاب وحلقة كاملة',
  save_contact: 'حفظ جهة اتصال مشتركة',
  propose_knowledge: 'إضافة معلومة لمعرفة الدار',
}

export default function AssistantApprovalsPanel({ enabled }: { enabled: boolean }) {
  const [items, setItems] = useState<AssistantActionItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftText, setDraftText] = useState('')
  const [feedback, setFeedback] = useState('')
  const [historyMap, setHistoryMap] = useState<Record<string, HistoryEvent[]>>({})

  const load = useCallback(async () => {
    if (!enabled) return
    try {
      const res = await request<{ items?: AssistantActionItem[] }>('/api/v1/assistant/actions')
      setItems(Array.isArray(res.items) ? res.items : [])
      setUnavailable(false)
    } catch {
      setUnavailable(true)
    } finally {
      setLoaded(true)
    }
  }, [enabled])

  useEffect(() => { void load() }, [load])

  if (!enabled || unavailable || (!loaded && items.length === 0) || items.length === 0) return null

  async function saveEdit(id: string) {
    if (!draftText.trim() || busyId) return
    setBusyId(id); setFeedback('')
    try {
      await request('/api/v1/assistant/actions/edit', { method: 'POST', body: JSON.stringify({ id, text: draftText.trim() }) })
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, text: draftText.trim() } : it)))
      setEditingId(null)
      setFeedback('تم حفظ تعديل النص.')
    } catch {
      setFeedback('تعذّر حفظ التعديل الآن.')
    } finally { setBusyId(null) }
  }

  async function confirm(id: string) {
    if (busyId) return
    setBusyId(id); setFeedback('')
    try {
      await request('/api/v1/assistant/actions/confirm', { method: 'POST', body: JSON.stringify({ id }) })
      setItems((prev) => prev.filter((it) => it.id !== id))
      setFeedback('تم اعتماد الإجراء وتنفيذه.')
    } catch {
      setFeedback('تعذّر تنفيذ الإجراء الآن.')
    } finally { setBusyId(null) }
  }

  async function cancel(id: string) {
    if (busyId) return
    setBusyId(id); setFeedback('')
    try {
      await request('/api/v1/assistant/actions/cancel', { method: 'POST', body: JSON.stringify({ id }) })
      setItems((prev) => prev.filter((it) => it.id !== id))
      setFeedback('تم رفض الإجراء وإلغاؤه.')
    } catch {
      setFeedback('تعذّر إلغاء الإجراء الآن.')
    } finally { setBusyId(null) }
  }

  async function toggleHistory(id: string) {
    if (historyMap[id]) {
      setHistoryMap((prev) => { const next = { ...prev }; delete next[id]; return next })
      return
    }
    try {
      const res = await request<{ events?: HistoryEvent[] }>('/api/v1/assistant/actions/history', { method: 'POST', body: JSON.stringify({ id }) })
      setHistoryMap((prev) => ({ ...prev, [id]: Array.isArray(res.events) ? res.events : [] }))
    } catch { /* ignore */ }
  }

  return <section className="panel glass approvals-panel" aria-label="قائمة موافقات المساعد">
    <div className="panel-heading">
      <div>
        <span className="eyebrow">اقتراحات المساعد بانتظار موافقتك</span>
        <h3>قائمة الموافقات ({items.length})</h3>
      </div>
      <button type="button" className="secondary-button" onClick={() => void load()} aria-label="تحديث قائمة الموافقات">
        <RefreshCw size={15} /> تحديث
      </button>
    </div>
    {feedback && <p className="approvals-feedback" role="status"><CheckCircle2 size={15} /> {feedback}</p>}
    <div className="approvals-list">
      {items.map((item) => {
        const isEditing = editingId === item.id
        const busy = busyId === item.id
        return <article key={item.id} className="approval-card">
          <div className="approval-head">
            <span className="approval-badge"><Sparkles size={13} /> {KIND_LABEL[item.kind] ?? item.kind}</span>
            {item.phone && <span className="approval-meta" dir="ltr">{item.phone}</span>}
          </div>
          <h4>{item.label}</h4>
          {item.text && !isEditing && <p className="approval-text">{item.text}</p>}
          {isEditing && <div className="approval-edit">
            <label className="sr-only" htmlFor={`edit-${item.id}`}>تعديل نص الرسالة</label>
            <textarea id={`edit-${item.id}`} rows={3} value={draftText} onChange={(e) => setDraftText(e.target.value)} />
            <div className="approval-actions">
              <button type="button" className="primary-button" disabled={busy || !draftText.trim()} onClick={() => void saveEdit(item.id)}>حفظ النص</button>
              <button type="button" className="secondary-button" onClick={() => setEditingId(null)}>إلغاء</button>
            </div>
          </div>}
          <div className="approval-actions">
            <button type="button" className="primary-button" disabled={busy} onClick={() => void confirm(item.id)}>
              <Check size={15} /> موافقة وتنفيذ
            </button>
            {(item.kind === 'guardian_followup' || item.kind === 'teacher_followup' || item.kind === 'wa_broadcast_circle' || item.kind === 'dar_add_note' || item.kind === 'propose_knowledge') && !isEditing && <button type="button" className="secondary-button" disabled={busy} onClick={() => { setEditingId(item.id); setDraftText(item.text ?? '') }}>
              <Edit3 size={15} /> تعديل النص
            </button>}
            <button type="button" className="secondary-button danger-outline" disabled={busy} onClick={() => void cancel(item.id)}>
              <X size={15} /> رفض
            </button>
            <button type="button" className="text-link" onClick={() => void toggleHistory(item.id)}>
              <Clock size={14} /> السجل
            </button>
          </div>
          {historyMap[item.id] && <ul className="approval-history">
            {historyMap[item.id].map((ev, i) => <li key={i}><strong>{ev.event}</strong> — {ev.actor}</li>)}
          </ul>}
        </article>
      })}
    </div>
  </section>
}
