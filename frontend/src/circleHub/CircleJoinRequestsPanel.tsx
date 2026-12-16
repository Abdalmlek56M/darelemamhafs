import { useCallback, useEffect, useState } from 'react'
import { Check, Globe2, MessageCircle, RefreshCw, Send, UserCheck, X } from 'lucide-react'
import { maritalStatusLabel } from '../login/profileOptions'
import { useLocale } from '../i18n'
import { circleHubApi, type CircleJoinRequest } from './circleHubApi'
import './circleHub.css'

type Props = {
  circleId?: string
  onChanged?: () => void
}

export default function CircleJoinRequestsPanel({ circleId, onChanged }: Props) {
  const { locale, tr } = useLocale()
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending')
  const [rows, setRows] = useState<CircleJoinRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const statusLabel = (s: string) => {
    if (s === 'pending') return tr('قيد المراجعة', 'Pending')
    if (s === 'approved') return tr('مقبول', 'Approved')
    if (s === 'rejected') return tr('مرفوض', 'Declined')
    return s
  }

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError(null)
    try {
      const data = await circleHubApi.listJoinRequests({ status, circleId })
      setRows(data)
    } catch (e) {
      if (!silent) setError(e instanceof Error && e.message ? e.message : tr('تعذّر تحميل طلبات الانضمام.', 'Could not load join requests.'))
    } finally {
      if (!silent) setLoading(false)
    }
  }, [status, circleId, tr])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void load(true) }
    const timer = window.setInterval(refresh, 20_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  const act = async (id: string, kind: 'approve' | 'reject') => {
    setBusyId(id)
    setError(null)
    try {
      if (kind === 'approve') await circleHubApi.approveJoinRequest(id, notes[id])
      else await circleHubApi.rejectJoinRequest(id, notes[id])
      await load()
      onChanged?.()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : tr('تعذّر تنفيذ القرار.', 'Could not complete action.'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="ch-card" aria-label={tr('طلبات الانضمام للحلقات', 'Circle Join Requests')}>
      <div className="ch-post-head">
        <div>
          <h2><UserCheck size={19} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> {tr('طلبات الانضمام للحلقات', 'Circle Join Requests')}</h2>
          <small style={{ color: 'var(--muted)' }}>
            {tr(
              'عند القبول يُسجّل الطالب تلقائيًا في الحلقة ويحصل على وصول كامل للحضور والمحتوى والشات.',
              'Approving automatically enrolls the student in the circle with full access to attendance, content, and chat.',
            )}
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
              {s === 'all' ? tr('الكل', 'All') : statusLabel(s)}
            </button>
          ))}
          <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" onClick={() => void load()} aria-label={tr('تحديث', 'Refresh')}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && <div className="ch-status-banner is-bad" role="alert"><strong>{error}</strong></div>}

      {loading ? (
        <p role="status" style={{ color: 'var(--muted)', margin: 0 }}>{tr('جارٍ تحميل الطلبات…', 'Loading requests…')}</p>
      ) : rows.length === 0 ? (
        <p style={{ color: 'var(--muted)', margin: 0 }}>
          {status === 'pending' ? tr('لا توجد طلبات انضمام معلّقة حاليًا.', 'No pending join requests right now.') : tr('لا توجد طلبات مطابقة.', 'No matching requests found.')}
        </p>
      ) : (
        <div className="ch-req-list">
          {rows.map((req) => (
            <article className="ch-req-card" key={req.id}>
              <div className="ch-req-top">
                <div>
                  <strong style={{ fontSize: '1.02rem' }}>{req.applicantName}</strong>
                  {!circleId && <span className="ch-pill is-gold" style={{ marginInlineStart: 8 }}>{req.circleName}</span>}
                  {req.applicantEmail && <div dir="ltr" style={{ fontSize: 12.5, color: 'var(--muted)', textAlign: 'start' }}>{req.applicantEmail}</div>}
                </div>
                <span className={`ch-pill ${req.status === 'approved' ? 'is-ok' : req.status === 'pending' ? 'is-gold' : ''}`}>
                  {statusLabel(req.status)}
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
                {req.nativeLanguage && <span className="ch-pill">{tr('اللغة:', 'Language:')} {req.nativeLanguage}</span>}
                {req.maritalStatus && <span className="ch-pill">{maritalStatusLabel(req.maritalStatus, locale)}</span>}
                {req.dateOfBirth && <span className="ch-pill">{tr('الميلاد:', 'DOB:')} {req.dateOfBirth}</span>}
              </div>

              {req.note && <p className="ch-desc-box" style={{ padding: '10px 12px', fontSize: 13.5 }}>{tr('ملاحظة المتقدّم:', 'Applicant note:')} {req.note}</p>}
              {req.reviewNote && <small style={{ color: 'var(--muted)' }}>{tr('ملاحظة المراجعة:', 'Review note:')} {req.reviewNote}</small>}

              {req.status === 'pending' && (
                <div className="ch-req-actions">
                  <input
                    className="ch-input"
                    style={{ flex: '1 1 220px', minHeight: 38 }}
                    placeholder={tr('ملاحظة قبول أو سبب رفض (اختياري)…', 'Approval note or decline reason (optional)…')}
                    value={notes[req.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="ch-btn ch-btn-sm ch-btn-primary"
                    disabled={busyId === req.id}
                    onClick={() => void act(req.id, 'approve')}
                  >
                    <Check size={15} /> {tr('قبول وإلحاق بالحلقة', 'Approve & Enroll')}
                  </button>
                  <button
                    type="button"
                    className="ch-btn ch-btn-sm ch-btn-danger"
                    disabled={busyId === req.id}
                    onClick={() => void act(req.id, 'reject')}
                  >
                    <X size={15} /> {tr('رفض', 'Decline')}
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
