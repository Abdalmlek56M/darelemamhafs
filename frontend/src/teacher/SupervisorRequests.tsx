import { useCallback, useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import { teacherApi, TeacherApiError } from './teacherApi'
import type { SupervisorAttendanceRequest } from './teacherTypes'
import { dateLabel } from './supervisorFormat'
import { demoRequests } from './supervisorDemo'
import Pager from '../components/common/Pager'
import { usePagedResource } from '../hooks/usePagedResource'
import { defaultMeta } from '../lib/pagination'
import { confirmAction } from '../components/common/confirmService'
import LoadState from '../components/common/LoadState'
import CircleJoinRequestsPanel from '../circleHub/CircleJoinRequestsPanel'
import SubTabs from '../components/common/SubTabs'
import { useLocale } from '../i18n'

type Props = { demo: boolean; onReviewed?: () => void }
type Status = 'pending' | 'approved' | 'rejected' | 'all'

function parseCorrectionPayload(payload: string | null): { durationMinutes?: number; proposedNote?: string } | null {
  if (!payload) return null
  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>
    const durationMinutes = typeof parsed.durationMinutes === 'number'
      ? parsed.durationMinutes
      : typeof parsed.proposedDurationMinutes === 'number'
        ? parsed.proposedDurationMinutes
        : undefined
    const proposedNote = typeof parsed.proposedNote === 'string' ? parsed.proposedNote.trim() : undefined
    if (durationMinutes === undefined && !proposedNote) return null
    return { durationMinutes, proposedNote }
  } catch {
    return null
  }
}

export default function SupervisorRequests({ demo, onReviewed }: Props) {
  const { tr } = useLocale()
  const [reqTab, setReqTab] = useState<'teacher' | 'join'>('teacher')
  const [status, setStatus] = useState<Status>('pending')
  const [appliedStatus, setAppliedStatus] = useState<Status>('pending')
  const [busy, setBusy] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [actionError, setActionError] = useState<string | null>(null)
  // Kept apart from the paged list so switching tabs never replaces a real pending count with a placeholder.
  const [pendingTotal, setPendingTotal] = useState<number | null>(null)

  const fetchRequests = useCallback(async (page: number, pageSize: number) => {
    if (demo) {
      const rows = appliedStatus === 'all'
        ? demoRequests
        : demoRequests.filter((item) => item.status === appliedStatus)
      const meta = defaultMeta(rows.length, 1, pageSize)
      if (appliedStatus === 'pending') setPendingTotal(meta.total)
      return { items: rows, meta }
    }
    const response = await teacherApi.supervisorRequestsPage({ status: appliedStatus, page, pageSize })
    if (appliedStatus === 'pending') setPendingTotal(response.meta.total)
    return { items: response.data.requests, meta: response.meta }
  }, [demo, appliedStatus])
  const requestsPage = usePagedResource<SupervisorAttendanceRequest>({ fetcher: fetchRequests, deps: [demo, appliedStatus] })
  const requests = requestsPage.items

  const changeStatus = (next: Status) => {
    setStatus(next)
    setAppliedStatus(next)
  }

  const review = async (request: SupervisorAttendanceRequest, approve: boolean) => {
    if (demo) { setActionError('الوضع التجريبي للعرض فقط — المراجعة معطلة.'); return }
    const customNote = (notes[request.id] ?? '').trim()
    const confirmed = await confirmAction(approve
      ? { title: 'اعتماد الطلب', message: `اعتماد طلب ${request.teacherName} (${request.circleName})؟ سيتغير سجل الحضور حسب نوع الطلب.`, confirmLabel: 'اعتماد' }
      : { title: 'رفض الطلب', message: `رفض طلب ${request.teacherName} (${request.circleName})؟ ستصل النتيجة لصاحب الطلب.`, confirmLabel: 'رفض الطلب', danger: true })
    if (!confirmed) return
    setBusy(request.id)
    setActionError(null)
    try {
      await teacherApi.reviewRequest(request.id, approve, customNote || (approve ? 'تمت المراجعة والاعتماد.' : 'تم رفض الطلب.'))
      setNotes((cur) => { const next = { ...cur }; delete next[request.id]; return next })
      requestsPage.reload()
      onReviewed?.()
    } catch (err) {
      setActionError(err instanceof TeacherApiError ? err.message : 'تعذر مراجعة الطلب.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="sup-page">
      <div className="sup-page-head">
        <div><span className="sup-eyebrow">{tr('متابعة الطلبات', 'Request Queue')}</span><h1>{tr('الطلبات والموافقات', 'Requests & Approvals')}</h1><p>{tr('طلبات المعلمين والمعلمات، وطلبات انضمام الطلاب الجدد للحلقات في مكان واحد.', 'Teacher attendance requests and new student circle join requests in one place.')}</p></div>
        {reqTab === 'teacher' && <button className="sup-icon-button" onClick={requestsPage.reload} disabled={requestsPage.loading} aria-label={tr('تحديث', 'Refresh')}><RefreshCw size={18} /></button>}
      </div>

      {!demo && (
        <SubTabs
          label={tr('نوع الطلبات', 'Request category')}
          value={reqTab}
          onChange={setReqTab}
          tabs={[
            { id: 'teacher', label: tr(`طلبات المعلمين${pendingTotal === null ? '' : ` (${pendingTotal})`}`, `Teacher Requests${pendingTotal === null ? '' : ` (${pendingTotal})`}`) },
            { id: 'join', label: tr('طلبات الانضمام للحلقات', 'Circle Join Requests') },
          ]}
        />
      )}

      {!demo && reqTab === 'join' ? (
        <CircleJoinRequestsPanel onChanged={onReviewed} />
      ) : (
        <>
          <div className="sup-segment">
            <button className={status === 'pending' ? 'active' : ''} onClick={() => changeStatus('pending')}>{tr('قيد المراجعة', 'Pending')}{pendingTotal === null ? '' : ` (${pendingTotal})`}</button>
            <button className={status === 'approved' ? 'active' : ''} onClick={() => changeStatus('approved')}>{tr('المعتمدة', 'Approved')}</button>
            <button className={status === 'rejected' ? 'active' : ''} onClick={() => changeStatus('rejected')}>{tr('المرفوضة', 'Rejected')}</button>
            <button className={status === 'all' ? 'active' : ''} onClick={() => changeStatus('all')}>{tr('الكل', 'All')}</button>
          </div>

      {actionError && <div className="t-error-card"><p>{actionError}</p></div>}
      <LoadState what="الطلبات" loading={requestsPage.loading} error={requestsPage.error} hasData={requests.length > 0} onRetry={requestsPage.reload}>
      {requests.length === 0 && !requestsPage.loading && !requestsPage.error && <div className="t-empty">{status === 'pending' ? 'لا توجد طلبات تنتظر المراجعة الآن. ستظهر هنا فور وصولها.' : 'لا توجد طلبات في هذا التصنيف.'}</div>}

      <div className="sup-list">
        {requests.map((request) => {
          const details = request.type === 'correction' ? parseCorrectionPayload(request.payload) : null
          return (
            <article className="sup-panel" key={request.id}>
              <div className="sup-panel-head">
                <div><h2>{request.type === 'absence' ? 'طلب غياب' : request.type === 'cancellation' ? 'طلب إلغاء حلقة' : 'طلب تصحيح حضور'}</h2><span>{dateLabel(request.date ?? request.createdAt)}</span></div>
                <span className={`t-badge ${request.status === 'approved' ? 't-badge-ok' : request.status === 'rejected' ? 't-badge-bad' : request.status === 'cancelled' ? 't-badge-muted' : 't-badge-gold'}`}>
                  {request.status === 'approved' ? 'معتمد' : request.status === 'rejected' ? 'مرفوض' : request.status === 'cancelled' ? 'ملغي' : 'قيد المراجعة'}
                </span>
              </div>
              <p className="sup-muted">{request.teacherName} · {request.circleName}</p>
              <p className="sup-request-reason">{request.reason}</p>
              {details && (
                <div className="t-chip-row">
                  {details.durationMinutes !== undefined && <span className="t-chip t-chip-warn">المدة المطلوبة: {details.durationMinutes} دقيقة</span>}
                  {details.proposedNote && details.proposedNote !== request.reason && <span className="t-chip">ملاحظة مقترحة: {details.proposedNote}</span>}
                </div>
              )}
              {request.reviewNote && <p className="sup-muted">ملاحظة المراجعة: {request.reviewNote}</p>}
              {request.status === 'pending' && (
                <div className="sup-request-review-box">
                  <input
                    className="t-input"
                    type="text"
                    maxLength={400}
                    value={notes[request.id] ?? ''}
                    onChange={(event) => setNotes((cur) => ({ ...cur, [request.id]: event.target.value }))}
                    placeholder="ملاحظة اختيارية للإدارة أو سبب الرفض…"
                    aria-label="ملاحظة المراجعة"
                  />
                  <div className="sup-request-actions">
                    <button className="sup-primary" disabled={busy === request.id} onClick={() => void review(request, true)}><CheckCircle2 size={15} /> اعتماد</button>
                    <button className="sup-danger" disabled={busy === request.id} onClick={() => void review(request, false)}><XCircle size={15} /> رفض</button>
                  </div>
                </div>
              )}
            </article>
          )
        })}
      </div>
      </LoadState>

      <Pager
        page={requestsPage.page}
        pageSize={requestsPage.pageSize}
        total={requestsPage.meta.total}
        onPageChange={requestsPage.setPage}
        buttonClassName="t-secondary"
        label="طلب"
      />
        </>
      )}
    </div>
  )
}
