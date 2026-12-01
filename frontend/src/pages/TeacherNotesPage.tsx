import { useCallback, useEffect, useMemo, useState } from 'react'
import { Megaphone, MessageSquareText, RefreshCw } from 'lucide-react'
import { api } from '../system/api'
import { requestPage } from '../services/apiClient'
import ResponsiveTable, { type ResponsiveColumn } from '../components/common/ResponsiveTable'
import LoadState from '../components/common/LoadState'
import Pager from '../components/common/Pager'
import { ADMIN_PAGE_SIZE } from '../lib/pagination'
import { formatDate } from '../lib/formatters'
import type { AdminTeacherNote, AdminTeacherNotesResponse } from '../system/types'

type Kind = 'all' | 'session' | 'student'

export default function TeacherNotesPage() {
  const [data, setData] = useState<AdminTeacherNotesResponse | null>(null)
  const [kind, setKind] = useState<Kind>('all')
  const [teacherId, setTeacherId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)

  const load = useCallback(async (nextKind: Kind, nextTeacherId: string, requestedPage = page) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (nextKind !== 'all') params.set('kind', nextKind)
      if (nextTeacherId) params.set('teacherId', nextTeacherId)
      params.set('page', String(requestedPage))
      params.set('pageSize', String(ADMIN_PAGE_SIZE))
      const response = await requestPage<AdminTeacherNotesResponse>(`/api/admin/teacher-notes?${params.toString()}`, undefined, ADMIN_PAGE_SIZE)
      setData(response.data)
      setTotal(response.meta.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل ملاحظات المعلمات.')
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => { void load(kind, teacherId, page) }, [kind, teacherId, page, load])

  const notes = data?.notes ?? []
  const teachers = data?.teachers ?? []
  const teacherOptions = useMemo(() => [...teachers].sort((a, b) => a.name.localeCompare(b.name, 'ar')), [teachers])

  const columns: ResponsiveColumn<AdminTeacherNote>[] = [
    { key: 'date', header: 'التاريخ', render: (item) => formatDate(item.date) },
    { key: 'teacher', header: 'المعلمة', primary: true, render: (item) => <strong>{item.teacherName}</strong> },
    { key: 'circle', header: 'الحلقة', render: (item) => item.circleName },
    { key: 'kind', header: 'النوع', render: (item) => <span className={`admin-note-kind kind-${item.kind}`}><MessageSquareText size={12} /> {item.kind === 'session' ? 'حصة' : 'طالبة'}</span> },
    { key: 'student', header: 'الطالبة', render: (item) => item.studentName ? <>{item.studentName}<small className="sub-cell">{item.studentCode}</small></> : '—' },
    { key: 'note', header: 'الملاحظة', className: 'admin-note-text', render: (item) => item.note },
  ]

  return (
    <section className="admin-insights-page">
      <div className="page-toolbar">
        <div className="toolbar-copy">
          <h2>ملاحظات المعلمات</h2>
          <p>ملاحظات الحصص وملاحظات الطالبات التي كتبتها المعلمات أثناء الحضور، مع إمكانية التصفية حسب النوع أو المعلمة.</p>
        </div>
        <div className="toolbar-actions">
          <button className="secondary-button" onClick={() => void load(kind, teacherId)} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : undefined} /> تحديث
          </button>
        </div>
      </div>

      {data?.banner && <div className="admin-notes-banner"><Megaphone size={17} /><div><strong>الرسالة المنشورة للمشرفات</strong><p>{data.banner}</p></div></div>}

      <div className="admin-insight-toolbar">
        <div className="admin-insight-segment">
          {(['all', 'session', 'student'] as const).map((value) => (
            <button key={value} className={kind === value ? 'active' : ''} onClick={() => setKind(value)}>
              {value === 'all' ? 'الكل' : value === 'session' ? 'ملاحظات الحصص' : 'ملاحظات الطالبات'}
            </button>
          ))}
        </div>
        <label className="admin-notes-teacher-filter">
          <span>المعلمة</span>
          <select value={teacherId} onChange={(event) => setTeacherId(event.target.value)}>
            <option value="">كل المعلمات</option>
            {teacherOptions.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
          </select>
        </label>
        <span className="admin-insight-count">{notes.length} ملاحظة</span>
      </div>

      <LoadState what="ملاحظات المعلمات" loading={loading} error={error} hasData={notes.length > 0} onRetry={() => void load(kind, teacherId)}>
        <div className="system-panel glass admin-notes-panel">
          <ResponsiveTable cardsBelow="laptop"
            caption="ملاحظات المعلمات"
            tableClassName="students-table wide-table admin-notes-table"
            rows={notes}
            columns={columns}
            rowKey={(item) => `${item.date}-${item.teacherId}-${item.kind}-${item.studentCode ?? ''}-${item.note.slice(0, 24)}`}
            empty={<div className="empty-inline">لا توجد ملاحظات في هذا التصنيف.</div>}
          />
        </div>
      </LoadState>

      <Pager page={page} pageSize={ADMIN_PAGE_SIZE} total={total} onPageChange={setPage} label="ملاحظة" />
    </section>
  )
}