import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BookOpen, MessageSquare, Plus, Search, Users } from 'lucide-react'
import Modal from '../components/common/Modal'
import { teacherApi, TeacherApiError } from './teacherApi'
import type { SupervisorCircle, SupervisorCircleDetailResponse, SupervisorStudent } from './teacherTypes'
import Pager from '../components/common/Pager'
import { usePagedResource, type PagedPage } from '../hooks/usePagedResource'
import { defaultMeta } from '../lib/pagination'
import { dateLabel, dayNames, statusLabel, statusTone, formatTime12 } from './supervisorFormat'
import { demoCircleDetail, demoCircles, demoStudents } from './supervisorDemo'

type Props = { demo?: boolean; onOpenTeacher?: (id: string) => void; focusId?: string; onFocusConsumed?: () => void; canAddStudents?: boolean }

export default function SupervisorCircles({ demo = false, onOpenTeacher, focusId, onFocusConsumed, canAddStudents = false }: Props) {
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [selected, setSelected] = useState<SupervisorCircle | null>(null)

  const fetchCircles = useCallback(async (page: number, pageSize: number): Promise<PagedPage<SupervisorCircle>> => {
    if (demo) {
      const needle = appliedSearch.trim().toLowerCase()
      const rows = demoCircles.filter((circle) => !needle
        || circle.name.toLowerCase().includes(needle)
        || (circle.teacherName ?? '').toLowerCase().includes(needle))
      return { items: rows, meta: defaultMeta(rows.length, 1, pageSize) }
    }
    const response = await teacherApi.supervisorCirclesPage({ search: appliedSearch, page, pageSize })
    return { items: response.data.circles, meta: response.meta }
  }, [demo, appliedSearch])
  const circlesPage = usePagedResource({ fetcher: fetchCircles, deps: [demo, appliedSearch] })
  const circles = circlesPage.items

  useEffect(() => {
    if (!focusId || selected) return
    const found = circles.find((item) => item.id === focusId)
    if (found) { setSelected(found); onFocusConsumed?.() }
  }, [focusId, circles, selected, onFocusConsumed])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAppliedSearch(search.trim())
  }

  if (selected) {
    return <CircleDetail circle={selected} demo={demo} onOpenTeacher={onOpenTeacher} canAddStudents={canAddStudents} onBack={() => setSelected(null)} />
  }

  return (
    <div className="t-page t-page-embedded">
      <form className="t-search" onSubmit={submit} role="search">
        <Search size={16} />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث باسم الحلقة أو المعلم" aria-label="بحث الحلقات" />
        <button className="t-text-button" type="submit">بحث</button>
      </form>

      {circlesPage.error && <div className="t-error-card"><p>{circlesPage.error}</p><button className="t-secondary" onClick={circlesPage.reload}>إعادة المحاولة</button></div>}
      {circlesPage.loading && circles.length === 0 && <div className="t-empty">جارٍ تحميل الحلقات…</div>}
      {!circlesPage.loading && !circlesPage.error && circles.length === 0 && <div className="t-empty">لا توجد حلقات في نطاقك.</div>}

      <div className="sup-table-wrap">
        <table className="sup-table">
          <thead><tr><th>الحلقة</th><th>المعلم/ة</th><th>الطلاب</th><th>المواعيد</th><th>البداية</th><th>الحالة</th></tr></thead>
          <tbody>
            {circles.map((circle) => (
              <tr key={circle.id} onClick={() => setSelected(circle)} tabIndex={0} onKeyDown={(event) => event.key === 'Enter' && setSelected(circle)}>
                <td><span className="sup-person"><span className="sup-person-avatar">{circle.name.slice(0, 1)}</span><strong>{circle.name}</strong>{circle.circleType === 'individual' && <small className="sub-cell">فردية</small>}{circle.isChildren && <small className="sub-cell">أطفال</small>}</span></td>
                <td>{circle.teacherId && circle.teacherName ? <button className="sup-link" onClick={(event) => { event.stopPropagation(); onOpenTeacher?.(circle.teacherId!) }}>{circle.teacherName}</button> : '—'}</td>
                <td>{circle.studentCount}</td>
                <td>{circle.schedule.map((slot) => `${dayNames[slot.dayOfWeek]} ${formatTime12(slot.startsAt)}`).join(' · ') || '—'}</td>
                <td>{dateLabel(circle.startsOn)}</td>
                <td><span className={statusTone(circle.isActive ? 'active' : 'inactive')}>{circle.isActive ? 'نشطة' : 'غير نشطة'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sup-card-list">
        {circles.map((circle) => (
          <button className="sup-card" key={circle.id} onClick={() => setSelected(circle)}>
            <span className="sup-person-avatar"><BookOpen size={16} /></span>
            <div className="sup-row-copy">
              <strong>{circle.name}</strong>
              <small>{circle.teacherName ?? 'بدون معلم'} · {circle.studentCount} طالب/ة</small>
              <small className="sup-phone">{circle.schedule.slice(0, 3).map((slot) => `${dayNames[slot.dayOfWeek]} ${formatTime12(slot.startsAt)}`).join(' · ') || 'بدون مواعيد'}</small>
            </div>
            <span className={statusTone(circle.isActive ? 'active' : 'inactive')}>{circle.isActive ? 'نشطة' : 'غير نشطة'}</span>
          </button>
        ))}
      </div>

      <Pager
        page={circlesPage.page}
        pageSize={circlesPage.pageSize}
        total={circlesPage.meta.total}
        onPageChange={circlesPage.setPage}
        buttonClassName="t-secondary"
        label="حلقة"
      />

      <p className="t-footnote">تظهر الحلقات التي تشرف عليها فقط. المبالغ تظهر بصلاحية المالية.</p>
    </div>
  )
}

function CircleDetail({ circle, demo, onOpenTeacher, canAddStudents, onBack }: { circle: SupervisorCircle; demo: boolean; onOpenTeacher?: (id: string) => void; canAddStudents: boolean; onBack: () => void }) {
  const [detail, setDetail] = useState<SupervisorCircleDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [available, setAvailable] = useState<SupervisorStudent[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [addSearch, setAddSearch] = useState('')
  const [addBusy, setAddBusy] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (demo) { setDetail(demoCircleDetail(circle.id)); setLoading(false); setError(null); return }
    setLoading(true)
    setError(null)
    try {
      setDetail(await teacherApi.supervisorCircle(circle.id))
    } catch (err) {
      setError(err instanceof TeacherApiError ? err.message : 'تعذر تحميل الحلقة.')
    } finally {
      setLoading(false)
    }
  }, [circle.id, demo])

  useEffect(() => { void load() }, [load])

  const openAdd = async () => {
    setAddError(null)
    setSelectedIds([])
    setAddSearch('')
    setAddOpen(true)
    if (demo) {
      const existing = new Set(detail?.roster.map((row) => row.id) ?? [])
      setAvailable(demoStudents.filter((student) => !existing.has(student.id)))
      return
    }
    try {
      const data = await teacherApi.supervisorStudents('')
      const existing = new Set((detail?.roster ?? []).map((row) => row.id))
      setAvailable(data.students.filter((student) => !existing.has(student.id)))
    } catch (err) {
      setAddError(err instanceof TeacherApiError ? err.message : 'تعذر تحميل الطلاب المتاحين.')
    }
  }

  const addStudents = async () => {
    if (selectedIds.length === 0) { setAddError('اختر طالبًا واحدًا على الأقل.'); return }
    if (demo) { setAddError('الإضافة غير متاحة في وضع الديمو.'); return }
    setAddBusy(true)
    setAddError(null)
    try {
      await teacherApi.addCircleStudents(circle.id, selectedIds)
      setAddOpen(false)
      await load()
    } catch (err) {
      setAddError(err instanceof TeacherApiError ? err.message : 'تعذر إضافة الطلاب.')
    } finally {
      setAddBusy(false)
    }
  }

  const filteredAvailable = available.filter((student) => {
    const term = addSearch.trim()
    return !term || student.fullName.includes(term) || student.studentCode.includes(term)
  })

  return (
    <div className="t-page t-page-embedded">
      <header className="t-subheader">
        <button className="t-icon-button" aria-label="رجوع" onClick={onBack}><ArrowRight size={20} /></button>
        <div><span className="t-eyebrow">ملف الحلقة</span><h1>{circle.name}</h1></div>
        {!demo && (
          <a className="t-secondary" href={`/circle/${circle.id}`} style={{ marginInlineStart: 'auto', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <MessageSquare size={15} /> مساحة الحلقة والدعوة
          </a>
        )}
      </header>

      {loading && !detail && <div className="t-empty">جارٍ تحميل الحلقة…</div>}
      {error && <div className="t-error-card"><p>{error}</p><button className="t-secondary" onClick={() => void load()}>إعادة المحاولة</button></div>}

      {detail && (
        <>
          <div className="t-supervisor-card">
            <div className="t-supervisor-total">
              <Users size={16} />
              <span>الطلاب</span>
              <strong>{detail.studentCount}</strong>
              <span className={statusTone(detail.circle.isActive ? 'active' : 'inactive')}>{detail.circle.isActive ? 'نشطة' : 'غير نشطة'}</span>
            </div>
            <div className="t-mini-grid">
              <div><span>المعلم/ة</span><strong>{detail.circle.teacherId && detail.circle.teacherName ? <button className="sup-link" onClick={() => onOpenTeacher?.(detail.circle.teacherId!)}>{detail.circle.teacherName}</button> : '—'}</strong></div>
              <div><span>بداية الحلقة</span><strong>{dateLabel(detail.circle.startsOn)}</strong></div>
              <div><span>المواعيد</span><strong>{detail.schedule.length}</strong></div>
              <div><span>آخر حصة</span><strong>{detail.sessions[0] ? dateLabel(detail.sessions[0].date) : '—'}</strong></div>
            </div>
          </div>

          <div className="t-section-title"><strong>المواعيد</strong><span>{detail.schedule.length} موعد</span></div>
          <div className="t-chip-row">
            {detail.schedule.length === 0 && <span className="t-muted">لا توجد مواعيد.</span>}
            {detail.schedule.map((slot, index) => (
              <span className="t-chip" key={`${slot.dayOfWeek}-${formatTime12(slot.startsAt)}-${index}`}>{dayNames[slot.dayOfWeek]} · {formatTime12(slot.startsAt)} · {slot.durationMinutes} د</span>
            ))}
          </div>

          <div className="t-section-title"><strong>الطلاب</strong><span>{detail.roster.length}</span>{canAddStudents && <button type="button" className="t-secondary" onClick={() => void openAdd()}><Plus size={14} /> إضافة طلاب</button>}</div>
          <div className="t-list">
            {detail.roster.length === 0 && <div className="t-empty">لا يوجد طلاب مسجلون.</div>}
            {detail.roster.map((student) => (
              <div className="t-row" key={student.id}>
                <div className="t-row-copy">
                  <strong>{student.fullName}</strong>
                  <small>{student.studentCode} · {student.guardianName ?? 'بدون ولي أمر'}</small>
                  {student.guardianPhone && <small className="t-row-meta" dir="ltr">{student.guardianPhone}</small>}
                </div>
                <span className={statusTone(student.enrollmentStatus)}>{statusLabel(student.enrollmentStatus)}</span>
              </div>
            ))}
          </div>

          <div className="t-section-title"><strong>آخر الحصص</strong><span>{detail.sessions.length}</span></div>
          <div className="t-list">
            {detail.sessions.length === 0 && <div className="t-empty">لا توجد حصص مسجلة.</div>}
            {detail.sessions.map((session, index) => (
              <div className="t-row" key={`${session.date}-${index}`}>
                <div className="t-row-copy">
                  <strong>{dateLabel(session.date)} · {formatTime12(session.startsAt)}</strong>
                  <small>حضور {session.presentStudents} · غياب {session.missingStudents}</small>
                  {session.note && <small>{session.note}</small>}
                  {session.studentAttendance.length > 0 && (
                    <details className="sup-attendance-details">
                      <summary>تفصيل حضور الطلاب ({session.studentAttendance.length})</summary>
                      <div className="sup-attendance-list">
                        {session.studentAttendance.map((student) => (
                          <div className="sup-attendance-row" key={`${student.studentCode}-${student.studentName}`}>
                            <span>{student.studentName}</span>
                            <span className={statusTone(student.status)}>{statusLabel(student.status)}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
                <span className={statusTone(session.status)}>{statusLabel(session.status)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {addOpen && (
        <Modal title={`إضافة طلاب إلى ${circle.name}`} subtitle="اختر الطلاب من قائمة الطلاب المتاحين في نطاقك." close={() => !addBusy && setAddOpen(false)}>
          <div className="t-sheet-body">
            <div className="t-search"><Search size={16} /><input value={addSearch} onChange={(event) => setAddSearch(event.target.value)} placeholder="ابحث بالاسم أو الكود" /></div>
            {addError && <p className="t-error">{addError}</p>}
            <div className="sup-add-student-list">
              {filteredAvailable.length === 0 && <div className="t-empty">لا يوجد طلاب متاحون للإضافة.</div>}
              {filteredAvailable.map((student) => (
                <label className="sup-add-student" key={student.id}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(student.id)}
                    onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, student.id] : current.filter((value) => value !== student.id))}
                  />
                  <span><strong>{student.fullName}</strong><small>{student.studentCode} · {student.circles.join('، ') || 'بدون حلقة'}</small></span>
                </label>
              ))}
            </div>
            <div className="t-sheet-actions">
              <button type="button" className="t-primary" onClick={() => void addStudents()} disabled={addBusy || selectedIds.length === 0}>{addBusy ? 'جارٍ الإضافة…' : `إضافة المحدد (${selectedIds.length})`}</button>
              <button type="button" className="t-secondary" onClick={() => setAddOpen(false)} disabled={addBusy}>إلغاء</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
