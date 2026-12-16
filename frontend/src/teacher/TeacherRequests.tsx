import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { dayKeyWeekday } from '../lib/cairoDate'
import { formatTime12 } from '../lib/dates'
import { CalendarPlus, RefreshCw, XCircle } from 'lucide-react'
import { teacherApi, TeacherApiError } from './teacherApi'
import type { AttendanceRequest, Slot, TodayResponse } from './teacherTypes'
import { dateLabel } from './supervisorFormat'
import Pager from '../components/common/Pager'
import { usePagedResource } from '../hooks/usePagedResource'

type Props = { today: TodayResponse | null; canCalendar?: boolean }
type RequestType = 'absence' | 'cancellation' | 'correction'

export default function TeacherRequests({ today, canCalendar = false }: Props) {
  const [type, setType] = useState<RequestType>('absence')
  const [slotId, setSlotId] = useState('')
  const [selectedDate, setDate] = useState<string | null>(null)
  const date = selectedDate ?? today?.date ?? ''
  const [schedule, setSchedule] = useState<{ date: string; slots: Pick<Slot, 'id' | 'circleName' | 'startsAt' | 'attendanceId'>[]; failed?: boolean } | null>(null)
  const [retry, setRetry] = useState(0)
  const [reason, setReason] = useState('')
  const [duration, setDuration] = useState('60')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const fetchRequests = useCallback(async (page: number, pageSize: number) => {
    const response = await teacherApi.teacherRequestsPage({ page, pageSize })
    return { items: response.data.requests, meta: response.meta }
  }, [])
  const requestsPage = usePagedResource<AttendanceRequest>({ fetcher: fetchRequests, deps: [] })
  const requests = requestsPage.items

  const correction = type === 'correction'
  const needsCalendar = !!date && !!today && canCalendar && date !== today.date
  const loadingSlots = needsCalendar && schedule?.date !== date
  const failed = needsCalendar && schedule?.date === date && schedule.failed
  const sameWeekday = !!date && today && dayKeyWeekday(date) === today.dayOfWeek
  const slots = needsCalendar
    ? (schedule?.date === date ? schedule.slots : [])
    : (date === today?.date || (!correction && sameWeekday) ? today?.slots ?? [] : [])
  const choices = correction ? slots.filter((item) => item.attendanceId) : slots
  const chosen = choices.find((item) => item.id === slotId)

  useEffect(() => {
    if (!needsCalendar) return
    let active = true
    setSchedule(null)
    void teacherApi.teacherCalendar(date, 1).then(({ days }) => {
      const day = days.find((item) => item.date === date)
      if (!active) return
      setSchedule({ date, slots: (day?.sessions ?? []).map(({ slotId, circleName, startsAt, attendanceId }) =>
        ({ id: slotId, circleName, startsAt, attendanceId })) })
    }).catch(() => { if (active) setSchedule({ date, slots: [], failed: true }) })
    return () => { active = false }
  }, [needsCalendar, date, retry])

  const changeDate = (next: string | null) => {
    setDate(next)
    setSlotId('')
    setSchedule(null)
    setNotice(null)
    setError(null)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!chosen || !date || saving) { setError('اختر الحلقة أولًا.'); return }
    if (reason.trim().length < 3) { setError('اكتب سببًا واضحًا.'); return }
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      if (type === 'correction') {
        if (!chosen.attendanceId) throw new Error('هذه الحلقة لا تحتوي على سجل حضور للتصحيح.')
        await teacherApi.createTeacherRequest({
          type, attendanceId: chosen.attendanceId, reason: reason.trim(),
          proposedDurationMinutes: Number(duration), proposedNote: reason.trim(),
        })
      } else {
        await teacherApi.createTeacherRequest({
          type, scheduleSlotId: chosen.id, date, reason: reason.trim(),
        })
      }
      setReason('')
      setNotice('تم إرسال الطلب إلى الإشراف بنجاح.')
      requestsPage.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب.')
    } finally {
      setSaving(false)
    }
  }

  const cancel = async (id: string) => {
    try {
      await teacherApi.cancelTeacherRequest(id)
      requestsPage.reload()
    } catch (err) {
      setError(err instanceof TeacherApiError ? err.message : 'تعذر إلغاء الطلب.')
    }
  }

  return (
    <div className="t-page">
      <header className="t-subheader">
        <span className="t-icon-button"><CalendarPlus size={20} /></span>
        <div><span className="t-eyebrow">طلبات الحضور</span><h1>طلباتي</h1></div>
        <button className="t-icon-button" aria-label="تحديث" onClick={requestsPage.reload} disabled={requestsPage.loading}><RefreshCw size={18} /></button>
      </header>

      <form className="t-note-form" onSubmit={submit}>
        <label className="t-label" htmlFor="request-type">نوع الطلب</label>
        <select id="request-type" className="t-input" value={type} onChange={(event) => { setType(event.target.value as RequestType); changeDate(null) }}>
          <option value="absence">غياب</option>
          <option value="cancellation">إلغاء حلقة</option>
          <option value="correction">تصحيح حضور</option>
        </select>

        <label className="t-label" htmlFor="request-date">تاريخ الحصة</label>
        <input id="request-date" className="t-input" type="date" required
          min={correction ? undefined : today?.date} max={correction ? today?.date : undefined}
          disabled={!today || (correction && !canCalendar)}
          value={date} onChange={(event) => changeDate(event.target.value)} />
        {!canCalendar && !correction && <p className="t-muted">يمكنك اختيار موعد اليوم أو نفس اليوم من أسبوع لاحق.</p>}

        <label className="t-label" htmlFor="request-slot">الحلقة</label>
        <select id="request-slot" className="t-input" value={chosen?.id ?? ''} disabled={loadingSlots || !choices.length} onChange={(event) => setSlotId(event.target.value)} required>
          <option value="">اختر الحلقة</option>
          {choices.map((slot) => (
            <option key={slot.id} value={slot.id}>{slot.circleName} · {formatTime12(slot.startsAt)}{type === 'correction' ? ' · مسجلة' : ''}</option>
          ))}
        </select>
        {loadingSlots && <p role="status" className="t-muted">جارٍ تحميل حلقات هذا اليوم…</p>}
        {failed && <p role="alert" className="t-error">تعذّر تحميل الحلقات. <button type="button" className="t-text-button" onClick={() => setRetry((value) => value + 1)}>إعادة المحاولة</button></p>}
        {!loadingSlots && !failed && date && today && !choices.length &&
          <p className="t-hint">{correction ? 'لا يوجد حضور مسجّل لتصحيحه في هذا التاريخ.' : 'لا توجد حلقات متاحة في هذا التاريخ.'}</p>}

        {type === 'correction' && (
          <>
            <label className="t-label" htmlFor="request-duration">المدة الصحيحة (دقيقة)</label>
            <input id="request-duration" className="t-input" type="number" required min={1} max={360} value={duration} onChange={(event) => setDuration(event.target.value)} />
          </>
        )}

        <label className="t-label" htmlFor="request-reason">السبب</label>
        <textarea id="request-reason" className="t-textarea" rows={3} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="اكتب سبب الطلب بوضوح…" required />

        {error && <p className="t-error" role="alert">{error}</p>}
        {notice && <p className="t-hint" role="status">{notice}</p>}
        <button className="t-primary" type="submit" disabled={saving || !chosen}>{saving ? 'جارٍ الإرسال…' : 'إرسال الطلب'}</button>
      </form>

      <div className="t-section-title"><strong>طلباتي السابقة</strong><span>{requestsPage.meta.total}</span></div>
      <div className="t-list">
        {requestsPage.loading && requests.length === 0 && <div className="t-empty">جارٍ تحميل الطلبات…</div>}
        {!requestsPage.loading && requests.length === 0 && <div className="t-empty">لا توجد طلبات بعد.</div>}
        {requestsPage.error && <p className="t-error">{requestsPage.error}</p>}
        {requests.map((request) => (
          <article className="t-row" key={request.id}>
            <div className="t-row-copy">
              <strong>{request.type === 'absence' ? 'غياب' : request.type === 'cancellation' ? 'إلغاء حلقة' : 'تصحيح حضور'} · {request.circleName}</strong>
              <small>{request.date ? dateLabel(request.date) : dateLabel(request.createdAt)} · {request.reason}</small>
              {request.reviewNote && <small>ملاحظة المراجعة: {request.reviewNote}</small>}
            </div>
            <div className="t-row-actions">
              <span className={`t-badge ${request.status === 'approved' ? 't-badge-ok' : request.status === 'rejected' ? 't-badge-bad' : request.status === 'cancelled' ? 't-badge-muted' : 't-badge-gold'}`}>
                {request.status === 'approved' ? 'معتمد' : request.status === 'rejected' ? 'مرفوض' : request.status === 'cancelled' ? 'ملغي' : 'قيد المراجعة'}
              </span>
              {request.status === 'pending' && <button className="t-text-button" onClick={() => void cancel(request.id)}><XCircle size={13} /> إلغاء</button>}
            </div>
          </article>
        ))}
      </div>

      <Pager
        page={requestsPage.page}
        pageSize={requestsPage.pageSize}
        total={requestsPage.meta.total}
        onPageChange={requestsPage.setPage}
        buttonClassName="t-secondary"
        label="طلب"
      />

      <p className="t-footnote">الطلبات يراجعها الإشراف. التصحيح يحتاج موافقة قبل تطبيقه.</p>
    </div>
  )
}
