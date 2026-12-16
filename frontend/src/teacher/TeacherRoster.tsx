import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BookOpen, Check, Search } from 'lucide-react'
import StudentHifzPanel from '../portal/StudentHifzPanel'
import Modal from '../components/common/Modal'
import type { EndResponse, RosterResponse, RosterStudent, Slot } from './teacherTypes'
import { enrollmentStatusLabel, money } from './teacherFormat'
import { roomApi } from '../room/roomApi'

type Status = 'present' | 'excused' | 'absent'
type Props = {
  roster: RosterResponse | null
  slot: Slot | null
  endResult: EndResponse | null
  hourlyRate: number
  loading: boolean
  busy: boolean
  error: string | null
  canEarnings: boolean
  canWriteHifz?: boolean
  canAttend?: boolean
  onBack: () => void
  onSubmit: (marks: { enrollmentId: string; status: Status; note?: string }[]) => Promise<{ present: number; excused: number; absent: number; total: number; queued?: boolean }>
  onDone: () => void
}

const statusLabel: Record<Status, string> = { present: 'حاضر', excused: 'بعذر', absent: 'غائب' }

function ineligibilityReasonLabel(student: RosterStudent): string {
  if (student.status) {
    const label = student.status === 'present' ? 'حاضر' : student.status === 'absent' ? 'غائب' : 'غائب بعذر'
    return `سجل محفوظ: ${label}`
  }
  if (student.eligibilityReason === 'paused') return 'لا يمكن تسجيل حضور خلال فترة الإيقاف'
  if (student.eligibilityReason === 'before-circle-start') return 'الحلقة لم تبدأ في هذا التاريخ'
  if (student.eligibilityReason === 'after-enrollment-end') return 'التاريخ بعد نهاية الالتحاق'
  if (student.eligibilityReason === 'before-enrollment-start') return 'يتطلب تفعيل الإدخال التاريخي'
  return 'الالتحاق لم يكن نشطًا في هذا التاريخ'
}

export default function TeacherRoster({ roster, slot, endResult, hourlyRate, loading, busy, error, canEarnings, canWriteHifz = false, canAttend = true, onBack, onSubmit, onDone }: Props) {
  const sessionStatus = roster?.sessionStatus ?? slot?.sessionStatus
  const editable = canAttend && sessionStatus === 'awaiting_attendance'
  const circleId = roster?.circleId ?? slot?.circleId
  const circleName = roster?.circleName ?? slot?.circleName
  const [selectedStudent, selectStudent] = useState<RosterStudent | null>(null)
  const [individual, setIndividual] = useState<Record<string, Status>>({})
  const [marks, setMarks] = useState<Record<string, Status>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [success, setSuccess] = useState<{ present: number; excused: number; absent: number; total: number; queued?: boolean } | null>(null)
  const [suggestions, setSuggestions] = useState<Map<string, { attendedMinutes: number; suggestedStatus: 'present' | 'absent' }>>(new Map())

  useEffect(() => {
    const sid = roster?.sessionId
    if (!sid || !editable) { setSuggestions(new Map()); return }
    let active = true
    void roomApi.sessionSuggestedAttendance(sid)
      .then((res) => {
        if (!active) return
        const map = new Map<string, { attendedMinutes: number; suggestedStatus: 'present' | 'absent' }>()
        for (const s of res.students) map.set(s.studentId, { attendedMinutes: s.attendedMinutes, suggestedStatus: s.suggestedStatus })
        setSuggestions(map)
      })
      .catch(() => { if (active) setSuggestions(new Map()) })
    return () => { active = false }
  }, [roster?.sessionId, editable])

  const students = roster?.students ?? []
  const eligibleStudents = useMemo(() => students.filter((student) => student.eligibleForDate), [students])
  const ineligibleStudents = useMemo(() => students.filter((student) => !student.eligibleForDate), [students])

  useEffect(() => {
    if (!roster) return
    const nextNotes: Record<string, string> = {}
    for (const student of roster.students) {
      if (student.note) nextNotes[student.enrollmentId] = student.note
    }
    setMarks({})
    setIndividual({})
    setNotes(nextNotes)
  }, [roster])

  const filtered = useMemo(() => {
    const value = query.trim()
    if (!value) return eligibleStudents
    return eligibleStudents.filter((student) => student.studentName.includes(value) || student.studentCode.includes(value))
  }, [eligibleStudents, query])

  const ineligibleFiltered = useMemo(() => {
    const value = query.trim()
    if (!value) return ineligibleStudents
    return ineligibleStudents.filter((student) => student.studentName.includes(value) || student.studentCode.includes(value))
  }, [ineligibleStudents, query])

  function statusOf(student: RosterStudent) {
    if (!editable) return student.status
    return individual[student.enrollmentId] ?? student.status ?? marks[student.enrollmentId] ?? 'present'
  }

  const counts = { present: 0, excused: 0, absent: 0, unmarked: 0, total: eligibleStudents.length }
  for (const student of eligibleStudents) counts[statusOf(student) ?? 'unmarked']++
  const bulkTargets = filtered.filter((student) => !student.status && !individual[student.enrollmentId])
  const hasSuggestions = bulkTargets.some((student) => suggestions.has(student.studentId))
  const applyBulk = (status?: Status) => {
    if (!editable || busy) return
    setMarks((current) => {
      const next = { ...current }
      for (const student of bulkTargets) {
        const value = status ?? suggestions.get(student.studentId)?.suggestedStatus
        if (value) next[student.enrollmentId] = value
      }
      return next
    })
  }

  const submit = async () => {
    if (!editable || busy || loading || success) return
    try {
      const payload = eligibleStudents.map((student) => {
        const trimmed = (notes[student.enrollmentId] ?? '').trim()
        return {
          enrollmentId: student.enrollmentId,
          status: statusOf(student)!,
          ...(trimmed ? { note: trimmed } : {}),
        }
      })
      const result = await onSubmit(payload)
      setSuccess(result)
    } catch { /* the parent shows the error */ }
  }

  const actual = endResult?.actualDurationMinutes ?? slot?.actualDurationMinutes ?? 0
  const payable = endResult?.payableDurationMinutes ?? slot?.payableDurationMinutes ?? 0
  const amount = endResult?.payableAmount ?? (payable * hourlyRate / 60)

  if (loading && !roster) return <div className="t-empty">جارٍ تحميل قائمة الطلاب…</div>
  if (!roster) return <div className="t-error-card"><p>{error ?? 'تعذر تحميل قائمة الطلاب.'}</p><button className="t-secondary" onClick={onBack}>رجوع</button></div>

  return (
    <div className="t-page">
      <header className="t-subheader">
        <button className="t-icon-button" aria-label="رجوع" onClick={onBack}><ArrowRight size={20} /></button>
        <div><span className="t-eyebrow">{circleName ?? 'الحلقة'} · <bdi>{roster.date}</bdi></span><h1>حضور الطلاب</h1></div>
      </header>

      {!editable && <p className="t-hint">{sessionStatus === 'completed'
        ? 'تم تسليم الحضور. السجل للعرض فقط.'
        : sessionStatus === 'in_progress' ? 'الحلقة جارية. يمكنك تسجيل الحضور بعد إنهائها.' : 'سجل الحضور للعرض فقط.'}</p>}
      <div className="t-summary-row" aria-live="polite">
        <span className="t-pill t-pill-ok">{counts.present} حاضر</span>
        <span className="t-pill t-pill-gold">{counts.excused} بعذر</span>
        <span className="t-pill t-pill-bad">{counts.absent} غائب</span>
        {counts.unmarked > 0 && <span className="t-pill">{counts.unmarked} بلا تسجيل</span>}
        <span className="t-pill">الإجمالي {counts.total}</span>
      </div>

      <div className="t-search">
        <Search size={17} />
        <input type="search" aria-label="بحث الطلاب" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم الطالب أو الكود" />
      </div>
      {editable && <>
        <div className="t-bulk" role="group" aria-label="تحديد الحضور للطلاب الظاهرين">
          {(['present', 'excused', 'absent'] as Status[]).map((status) => (
            <button key={status} onClick={() => applyBulk(status)} disabled={busy || !bulkTargets.length}>
              {bulkTargets.length === counts.total ? 'الكل' : `تحديد (${bulkTargets.length})`} {statusLabel[status]}
            </button>
          ))}
          {suggestions.size > 0 && <button type="button" disabled={busy || !hasSuggestions} onClick={() => applyBulk()}>تطبيق اقتراحات الغرفة</button>}
        </div>
        <p className="t-muted">التحديد الجماعي يشمل النتائج الظاهرة فقط ويحافظ على الحالات المحفوظة واختياراتك الفردية.</p>
      </>}

      <div className="t-roster">
        {filtered.map((student) => {
          const status = statusOf(student)
          const suggestion = suggestions.get(student.studentId)
          return (
            <div className="t-student" key={student.enrollmentId}>
              <span className="t-avatar">{student.studentName.slice(0, 1)}</span>
              <div className="t-student-copy">
                <strong>{student.studentName}</strong>
                <small>
                  {student.studentCode} · {enrollmentStatusLabel(student.enrollmentStatus)}
                  {suggestion && ` · ${suggestion.attendedMinutes} د في الغرفة`}
                </small>
              </div>
              {circleId && <button className="t-text-button" aria-label={`متابعة الحفظ – ${student.studentName}`} onClick={() => selectStudent(student)}>
                <BookOpen size={16} /> متابعة الحفظ
              </button>}
              {editable ? <>
              <div className="t-status-toggle" role="group" aria-label={`حالة ${student.studentName}`}>
                {(['present', 'excused', 'absent'] as Status[]).map((value) => (
                  <button key={value} className={`${value} ${status === value ? 'selected' : ''}`} disabled={busy} onClick={() => setIndividual((previous) => ({ ...previous, [student.enrollmentId]: value }))} aria-pressed={status === value}>
                    {statusLabel[value]}
                  </button>
                ))}
              </div>
              <input
                className="t-input t-student-note-input"
                type="text"
                disabled={busy} maxLength={240}
                value={notes[student.enrollmentId] ?? ''}
                onChange={(event) => setNotes((cur) => ({ ...cur, [student.enrollmentId]: event.target.value }))}
                placeholder="ملاحظة الحضور (اختياري)…"
                aria-label={`ملاحظة ${student.studentName}`}
              />
              </> : <div className="t-recorded-mark"><strong>{status ? statusLabel[status] : 'بلا تسجيل'}</strong>{student.note && <p>{student.note}</p>}</div>}
            </div>
          )
        })}
      </div>

      {ineligibleFiltered.length > 0 && (
        <section className="t-roster t-roster-ineligible" aria-label="طلاب خارج نطاق التسجيل">
          <div className="t-section-label">خارج نطاق التسجيل ({ineligibleFiltered.length})</div>
          {ineligibleFiltered.map((student) => (
            <div className="t-student t-student-disabled" aria-disabled="true" key={student.enrollmentId}>
              <span className="t-avatar">{student.studentName.slice(0, 1)}</span>
              <div className="t-student-copy">
                <strong>{student.studentName}</strong>
                <small>{student.studentCode} · {enrollmentStatusLabel(student.enrollmentStatus)}</small>
                <small className="t-ineligible-reason">{ineligibilityReasonLabel(student)}</small>
              </div>
            </div>
          ))}
        </section>
      )}

      {filtered.length === 0 && ineligibleFiltered.length === 0 && <div className="t-empty">لا توجد نتائج.</div>}
      {error && <p className="t-error">{error}</p>}

      {editable && <div className="t-sticky">
        <button className="t-primary" onClick={() => void submit()} disabled={busy || loading || !!success || counts.total === 0}>
          <Check size={18} /> {busy ? 'جارٍ التسليم…' : `تسجيل الحضور للقائمة كاملة (${counts.total})`}
        </button>
      </div>}

      {selectedStudent && circleId && (
        <Modal wide title={selectedStudent.studentName} subtitle={circleName} close={() => selectStudent(null)}>
          <StudentHifzPanel studentId={selectedStudent.studentId} studentName={selectedStudent.studentName}
            circleId={circleId} canWrite={canWriteHifz} />
        </Modal>
      )}

      {success && (
        <Modal title={success.queued ? 'تم حفظ الحضور على الجهاز' : 'تم تسجيل الحلقة'} subtitle={success.queued ? 'لا يوجد اتصال الآن؛ سيُرسل الحضور تلقائيًا عند عودة الشبكة.' : `${slot?.circleName ?? 'الحلقة'} · تم حفظ الحضور والأجر.`} close={onDone}>
          <div className="t-sheet-body">
            <div className="t-mini-grid">
              <div><span>حاضر</span><strong>{success.present}</strong></div>
              <div><span>بعذر</span><strong>{success.excused}</strong></div>
              <div><span>غائب</span><strong>{success.absent}</strong></div>
              {canEarnings && !success.queued && <div><span>الأجر</span><strong>{money(amount)}</strong></div>}
              {!success.queued && <div><span>الفعلية</span><strong>{actual} د</strong></div>}
              {!success.queued && <div><span>المحتسبة</span><strong>{payable} د</strong></div>}
            </div>
            {success.queued && <p className="t-note">سيُحسب الأجر والحضور على الخادم بعد الإرسال.</p>}
            {endResult?.message && <p className="t-note">{endResult.message}</p>}
            {endResult?.note && <p className="t-note">ملاحظة الإنهاء: {endResult.note}</p>}
            <button className="t-primary" onClick={onDone}>تم</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
