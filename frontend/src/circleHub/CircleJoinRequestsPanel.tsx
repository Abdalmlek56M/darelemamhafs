import { useCallback, useEffect, useState } from 'react'
import { Check, Globe2, MessageCircle, RefreshCw, Send, UserCheck, X } from 'lucide-react'
import { maritalStatusLabel } from '../login/profileOptions'
import { circleHubApi, type CircleJoinRequest } from './circleHubApi'
import './circleHub.css'

type Props = {
  circleId?: string
  onChanged?: () => void
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  rejected: 'مرفوض',
}

export default function CircleJoinRequestsPanel({ circleId, onChanged }: Props) {
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending')
  const [rows, setRows] = useState<CircleJoinRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await circleHubApi.listJoinRequests({ status, circleId })
      setRows(data)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'تعذّر تحميل طلبات الانضمام.')
    } finally {
      setLoading(false)
    }
  }, [status, circleId])

  useEffect(() => { void load() }, [load])

  const act = async (id: string, kind: 'approve' | 'reject') => {
    setBusyId(id)
    setError(null)
    try {
      if (kind === 'approve') await circleHubApi.approveJoinRequest(id, notes[id])
      else await circleHubApi.rejectJoinRequest(id, notes[id])
      await load()
      onChanged?.()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'تعذّر تنفيذ القرار.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="ch-card" aria-label="طلبات الانضمام للحلقات">
      <div className="ch-post-head">
        <div>
          <h2><UserCheck size={19} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> طلبات الانضمام للحلقات</h2>
          <small style={{ color: 'var(--muted)' }}>
            عند القبول يُسجّل الطالب تلقائيًا في الحلقة ويحصل على وصول كامل للحضور والمحتوى والشات.
          </small>
        </div>
        <div className="ch-req-actions">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={`ch-btn ch-btn-sm ${status === s ? 'ch-btn-primary' : 'ch-btn-ghost'}`}
              onClick={() => setStatus(s)}
            >
              {s === 'all' ? 'الكل' : STATUS_LABEL[s]}
            </button>
          ))}
          <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" onClick={() => void load()} aria-label="تحديث">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && <div className="ch-status-banner is-bad" role="alert"><strong>{error}</strong></div>}

      {loading ? (
        <p role="status" style={{ color: 'var(--muted)', margin: 0 }}>جارٍ تحميل الطلبات…</p>
      ) : rows.length === 0 ? (
        <p style={{ color: 'var(--muted)', margin: 0 }}>
          {status === 'pending' ? 'لا توجد طلبات انضمام معلّقة حاليًا.' : 'لا توجد طلبات مطابقة.'}
        </p>
      ) : (
        <div className="ch-req-list">
          {rows.map((req) => (
            <article className="ch-req-card" key={req.id}>
              <div className="ch-req-top">
                <div>
                  <strong style={{ fontSize: '1.02rem' }}>{req.applicantName}</strong>
                  {!circleId && <span className="ch-pill is-gold" style={{ marginInlineStart: 8 }}>{req.circleName}</span>}
                  {req.applicantEmail && <div dir="ltr" style={{ fontSize: 12.5, color: 'var(--muted)', textAlign: 'right' }}>{req.applicantEmail}</div>}
                </div>
                <span className={`ch-pill ${req.status === 'approved' ? 'is-ok' : req.status === 'pending' ? 'is-gold' : ''}`}>
                  {STATUS_LABEL[req.status] ?? req.status}
                </span>
              </div>

              <div className="ch-req-meta">
                {(req.country || req.nationality) && (
                  <span className="ch-pill"><Globe2 size={13} /> {[req.country, req.nationality].filter(Boolean).join(' · ')}</span>
                )}
                {(req.whatsappPhone || req.phone) && (
                  <span className="ch-pill" dir="ltr"><MessageCircle size={13} /> {req.whatsappPhone || req.phone}</span>
                )}
                {req.telegramHandle && (
                  <span className="ch-pill" dir="ltr"><Send size={13} /> {req.telegramHandle}</span>
                )}
                {req.nativeLanguage && <span className="ch-pill">اللغة: {req.nativeLanguage}</span>}
                {req.maritalStatus && <span className="ch-pill">{maritalStatusLabel(req.maritalStatus)}</span>}
                {req.dateOfBirth && <span className="ch-pill">الميلاد: {req.dateOfBirth}</span>}
              </div>

              {req.note && <p className="ch-desc-box" style={{ padding: '10px 12px', fontSize: 13.5 }}>ملاحظة المتقدّم: {req.note}</p>}
              {req.reviewNote && <small style={{ color: 'var(--muted)' }}>ملاحظة المراجعة: {req.reviewNote}</small>}

              {req.status === 'pending' && (
                <div className="ch-req-actions">
                  <input
                    className="ch-input"
                    style={{ flex: '1 1 220px', minHeight: 38 }}
                    placeholder="ملاحظة قبول أو سبب رفض (اختياري)…"
                    value={notes[req.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="ch-btn ch-btn-sm ch-btn-primary"
                    disabled={busyId === req.id}
                    onClick={() => void act(req.id, 'approve')}
                  >
                    <Check size={15} /> قبول وإلحاق بالحلقة
                  </button>
                  <button
                    type="button"
                    className="ch-btn ch-btn-sm ch-btn-danger"
                    disabled={busyId === req.id}
                    onClick={() => void act(req.id, 'reject')}
                  >
                    <X size={15} /> رفض
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
