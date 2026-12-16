import { useCallback, useRef, useState } from 'react'
import { Bell, CheckCircle2, RefreshCw, X } from 'lucide-react'
import { teacherApi, TeacherApiError } from './teacherApi'
import type { AppNotification } from './teacherTypes'
import { dateLabel } from './supervisorFormat'
import { notificationCategories as categories } from './notificationFilters'
import Pager from '../components/common/Pager'
import LoadState from '../components/common/LoadState'
import { usePagedResource } from '../hooks/usePagedResource'

type Props = {
  open: boolean
  canResolve: boolean
  unread: number
  onClose: () => void
  onUnreadChange: (value: number) => void
}

export default function SupervisorNotificationsDrawer({ open, canResolve, unread, onClose, onUnreadChange }: Props) {
  const [actionError, setActionError] = useState<string | null>(null)
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState<'open' | 'resolved' | 'all'>('all')
  const [resolving, setResolving] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const unreadChange = useRef(onUnreadChange)
  unreadChange.current = onUnreadChange
  // Status and category are filtered by the server and the list is paged, so the drawer never holds "everything".
  const fetchNotifications = useCallback(async (page: number, pageSize: number) => {
    const response = await teacherApi.notificationsPage({ status, category, page, pageSize })
    unreadChange.current(response.data.counts.unread)
    return { items: response.data.notifications, meta: response.meta }
  }, [status, category])
  const notificationsPage = usePagedResource<AppNotification>({ fetcher: fetchNotifications, deps: [status, category], enabled: open })
  const items = notificationsPage.items
  const loading = notificationsPage.loading
  const error = actionError ?? notificationsPage.error
  const load = notificationsPage.reload

  const markRead = async (item: AppNotification) => {
    if (item.readAt) return
    try {
      await teacherApi.read(item.id)
      load()
    } catch { /* the list can be refreshed */ }
  }

  const markAll = async () => {
    setBusy(true)
    setActionError(null)
    try {
      await teacherApi.readAll()
      load()
    } catch (err) {
      setActionError(err instanceof TeacherApiError ? err.message : 'تعذر تحديد الكل كمقروء.')
    } finally {
      setBusy(false)
    }
  }

  const resolve = async (item: AppNotification) => {
    if (!note.trim()) return
    setBusy(true)
    try {
      await teacherApi.resolve(item.id, note.trim())
      setResolving(null)
      setNote('')
      load()
    } catch (err) {
      setActionError(err instanceof TeacherApiError ? err.message : 'تعذر إغلاق التنبيه.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  return (
    <div className="sup-drawer-backdrop" onClick={onClose}>
      <aside role="dialog" className="sup-drawer" onClick={(event) => event.stopPropagation()} aria-label="مركز التنبيهات">
        <header className="sup-drawer-head">
          <div><span className="sup-eyebrow">مركز التنبيهات</span><h2>التنبيهات <small>{unread} غير مقروء</small></h2></div>
          <div>
            <button className="sup-icon-button" onClick={() => void load()} disabled={loading} aria-label="تحديث"><RefreshCw size={17} /></button>
            <button className="sup-icon-button" onClick={onClose} aria-label="إغلاق"><X size={18} /></button>
          </div>
        </header>

        <div className="sup-drawer-filters">
          {categories.map((item) => <button key={item.id} aria-pressed={category === item.id} className={category === item.id ? 'active' : ''} onClick={() => setCategory(item.id)}>{item.label}</button>)}
        </div>
        <div className="sup-drawer-filters">
          {(['open', 'resolved', 'all'] as const).map((value) => (
            <button key={value} aria-pressed={status === value} className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>{value === 'open' ? 'مفتوح' : value === 'resolved' ? 'تم الحل' : 'الكل'}</button>
          ))}
          <button onClick={() => void markAll()} disabled={busy}>تحديد الكل كمقروء</button>
        </div>

        <LoadState what="التنبيهات" loading={loading} error={error} hasData={items.length > 0} onRetry={() => { setActionError(null); load() }}>
        {!loading && !error && items.length === 0 && <div className="t-empty">لا توجد تنبيهات في هذا التصنيف. ستظهر هنا فور وصولها.</div>}

        <div className="sup-drawer-list">
          {items.map((item) => (
            <article key={item.id} className={`sup-notification ${item.readAt ? '' : 'unread'} ${item.status === 'resolved' ? 'resolved' : ''}`}>
              <div className="sup-notification-head">
                <strong>{item.title}</strong>
                <span className={item.status === 'resolved' ? 't-badge t-badge-ok' : 't-badge t-badge-gold'}>{item.status === 'resolved' ? 'تم الحل' : 'مفتوح'}</span>
              </div>
              <p>{item.body}</p>
              <small>{dateLabel(item.createdAt)} · {categories.find((row) => row.id === item.category)?.label ?? item.category}</small>
              {item.resolutionNote && <p className="t-note">الإغلاق: {item.resolutionNote}</p>}
              <div className="sup-notification-actions">
                {!item.readAt && <button className="sup-text-button" onClick={() => void markRead(item)}>تحديد كمقروء</button>}
                {canResolve && item.status === 'open' && item.category !== 'payment' && (
                  <button className="sup-text-button" onClick={() => setResolving(resolving === item.id ? null : item.id)}>إغلاق المشكلة</button>
                )}
              </div>
              {resolving === item.id && (
                <div className="sup-resolve">
                  <textarea className="t-textarea" rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="سبب الإغلاق أو نتيجة المتابعة" />
                  <div className="sup-resolve-actions">
                    <button className="t-primary" onClick={() => void resolve(item)} disabled={busy || !note.trim()}><CheckCircle2 size={15} /> حفظ الإغلاق</button>
                    <button className="t-secondary" onClick={() => setResolving(null)}>إلغاء</button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
        </LoadState>
        <Pager page={notificationsPage.page} pageSize={notificationsPage.pageSize} total={notificationsPage.meta.total} onPageChange={notificationsPage.setPage} buttonClassName="t-secondary" label="تنبيه" />
      </aside>
    </div>
  )
}
