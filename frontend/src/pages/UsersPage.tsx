import { useCallback, useEffect, useState } from 'react'
import { m as motion } from 'framer-motion'
import { LockKeyhole, Pencil, Plus, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { inferRoleCode, roleNameAr } from '../domain/permissions'
import { maritalStatusLabel } from '../login/profileOptions'
import { formatDate } from '../lib/formatters'
import type { AdminUser, RoleCode } from '../domain/types'
import ReviewButton from '../components/accounts/ReviewButton'
import Empty from '../components/common/EmptyState'
import Pager from '../components/common/Pager'
import LoadState from '../components/common/LoadState'
import { useReloadOnChange } from '../hooks/useReloadOnChange'
import ResponsiveTable, { type ResponsiveColumn } from '../components/common/ResponsiveTable'
import { confirmAction } from '../components/common/ConfirmSheet'
import { request, requestPage } from '../services/apiClient'
import { usePagedResource } from '../hooks/usePagedResource'
import { ADMIN_PAGE_SIZE } from '../lib/pagination'
import { buildListQuery } from '../lib/listQuery'
import type { DarApplicationContext } from '../application/useDarApplication'

type Props = { ctx: DarApplicationContext }
type RoleFilter = 'all' | RoleCode | 'unlinked'

export default function UsersPage({ ctx }: Props) {
  const session = ctx.session
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [search, setSearch] = useState('')
  const [bulkReviewing, setBulkReviewing] = useState(false)
  const [bulkNotice, setBulkNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)

  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const fetchUsers = useCallback(async (page: number, pageSize: number) => {
    const params = new URLSearchParams(buildListQuery({ page, pageSize, search: query }))
    if (roleFilter !== 'all') params.set('role', roleFilter)
    const response = await requestPage<AdminUser[]>(`/api/admin/users?${params}`, undefined, ADMIN_PAGE_SIZE)
    return { items: response.data, meta: response.meta }
  }, [query, roleFilter])
  const usersPage = usePagedResource<AdminUser>({ fetcher: fetchUsers, deps: [query, roleFilter], pageSize: ADMIN_PAGE_SIZE, enabled: Boolean(session) })
  useReloadOnChange(ctx.listVersions.users, usersPage.reload)

  if (!session) return null
  const rows = usersPage.items

  const columns: ResponsiveColumn<AdminUser>[] = [
    {
      key: 'account', header: 'الحساب', primary: true,
      render: (user) => <div className="student-name-cell">
        <span className="student-avatar"><ShieldCheck size={16} /></span>
        <span>
          <strong>{user.displayName}</strong>
          <small dir="ltr">@{user.username}{user.email ? ` · ${user.email}` : ''}</small>
        </span>
      </div>,
    },
    {
      key: 'role', header: 'الدور',
      render: (user) => {
        const role = inferRoleCode(user.permissionCodes, user.roleCode)
        const unlinked = (role === 'student' || role === 'guardian') && !user.studentId && !(user.guardianStudentIds?.length)
        return (
          <div className="role-cell">
            <span className={`role-badge role-${role}`}>{roleNameAr(role)}</span>
            {user.googleLinked && <span className="google-mini-badge" title="مربوط بحساب Google">Google</span>}
            {unlinked && <small className="sub-cell warn-text">بانتظار الربط</small>}
          </div>
        )
      },
    },
    {
      key: 'contact', header: 'البلد والتواصل',
      render: (user) => {
        const wa = user.whatsappPhone || (user.isWhatsappConfirmed ? user.phone : null)
        const location = [user.country, user.nationality].filter(Boolean).join(' · ')
        const meta = [user.nativeLanguage, user.maritalStatus ? maritalStatusLabel(user.maritalStatus) : null].filter(Boolean).join(' · ')
        if (!location && !wa && !user.phone && !user.telegramHandle && !meta) return <span className="muted">—</span>
        return (
          <div style={{ display: 'grid', gap: 2, fontSize: 12.5 }}>
            {location && <strong>{location}</strong>}
            {(wa || user.phone) && <small dir="ltr">{wa ? `WA: ${wa}` : user.phone}{user.telegramHandle ? ` · TG: ${user.telegramHandle}` : ''}</small>}
            {meta && <small className="muted">{meta}{user.dateOfBirth ? ` · ${user.dateOfBirth}` : ''}</small>}
          </div>
        )
      },
    },
    {
      key: 'review', header: 'بيانات الحساب',
      render: (user) => <div className="review-cell">
        <small>{user.profileCompleted === false ? 'بيانات ناقصة' : 'بيانات مكتملة'}</small>
        {user.id !== session.id && <ReviewButton key={user.id} user={user} onSent={usersPage.reload} />}
      </div>,
    },
    { key: 'status', header: 'الحالة', render: (user) => <span className={`status-pill ${user.isActive && !user.isLocked ? 'status-active' : 'status-archived'}`}>{!user.isActive ? 'معطّل' : user.isLocked ? 'مقفول' : 'نشط'}</span> },
    {
      key: 'permissions', header: 'الصلاحيات',
      render: (user) => <span className="permission-count">{user.permissionCodes.length} صلاحية</span>,
    },
    { key: 'created', header: 'تاريخ الإنشاء', render: (user) => formatDate(user.createdAt) },
  ]

  const roleTargetLabel = roleFilter === 'all' || roleFilter === 'unlinked'
    ? 'جميع الحسابات النشطة في المنصة'
    : `جميع حسابات «${roleNameAr(roleFilter)}» النشطة`

  async function requestReviewForAll() {
    if (bulkReviewing) return
    const ok = await confirmAction({
      title: 'إرسال طلب تحديث البيانات للجميع',
      message: `سيظهر إشعار مراجعة وتحديث البيانات عند دخول ${roleTargetLabel} (ما عدا حسابك الحالي والحسابات المعطّلة أو المقفولة). هل تريد المتابعة؟`,
      confirmLabel: 'إرسال الطلب للجميع',
      cancelLabel: 'إلغاء',
    })
    if (!ok) return
    setBulkReviewing(true)
    setBulkNotice(null)
    try {
      const payload = roleFilter === 'all' || roleFilter === 'unlinked' ? {} : { role: roleFilter }
      const res = await request<{ updatedCount: number; alreadyPendingCount: number; message: string }>(
        '/api/admin/users/profile-review-all',
        { method: 'POST', body: JSON.stringify(payload) },
      )
      setBulkNotice({ tone: 'ok', text: res.message })
      usersPage.reload()
    } catch {
      setBulkNotice({ tone: 'err', text: 'تعذّر إرسال طلب التحديث الجماعي. تحقّق من الصلاحيات وحاول مرة أخرى.' })
    } finally {
      setBulkReviewing(false)
    }
  }

  return <motion.section key="users" className="students-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
    <div className="page-toolbar">
      <div className="toolbar-copy">
        <h2>الحسابات والأدوار</h2>
        <p>عيّن لكل شخص دوره الثابت بضغطة واحدة (مدير، مشرف، معلم، طالب، ولي أمر) واربط الحسابات الجديدة بالطلاب.</p>
      </div>
      <div className="toolbar-actions">
        <button type="button" className="secondary-button" disabled={bulkReviewing} onClick={() => void requestReviewForAll()}>
          <RefreshCw size={16} /> {bulkReviewing ? 'جارٍ الإرسال…' : 'طلب تحديث للجميع'}
        </button>
        <button className="primary-button" onClick={() => ctx.openUserCreate()}><Plus size={17} /> إنشاء حساب</button>
      </div>
    </div>
    {bulkNotice && (
      <div role="status" className={bulkNotice.tone === 'ok' ? 'notice-banner' : 'error-inline'} style={{ marginBottom: '0.75rem' }}>
        {bulkNotice.text}
      </div>
    )}
    <div className="filters-row glass">
      <label className="search-field">
        <Search size={17} />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالاسم أو اسم المستخدم أو البريد أو الرقم…" />
      </label>
    </div>
    <div className="role-filter-bar" role="tablist" aria-label="تصفية حسب الدور">
      {([
        ['all', 'الكل'],
        ['admin', 'الإدارة'],
        ['supervisor', 'الإشراف'],
        ['teacher', 'المعلمون'],
        ['student', 'الطلاب'],
        ['guardian', 'أولياء الأمور'],
        ['unlinked', 'بانتظار الربط'],
      ] as [RoleFilter, string][]).map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={roleFilter === key}
          className={`role-filter-pill ${roleFilter === key ? 'is-on' : ''}`}
          onClick={() => setRoleFilter(key)}
        >
          {label}
        </button>
      ))}
    </div>
    <div className="table-card glass">
      <div className="table-heading"><div><h3>حسابات الدار</h3><span>{usersPage.error || (usersPage.loading && rows.length === 0) ? 'الحسابات' : `${rows.length} من ${usersPage.meta.total} حساب`}</span></div></div>
      <LoadState what="الحسابات" loading={usersPage.loading} error={usersPage.error} hasData={rows.length > 0} onRetry={usersPage.reload}>
      <ResponsiveTable cardsBelow="laptop"
        caption="قائمة حسابات الدار"
        rows={rows}
        columns={columns}
        rowKey={(user) => user.id}
        empty={<Empty icon={<ShieldCheck size={25} />} title="لا توجد حسابات مطابقة" text="أنشئ حسابًا جديدًا واختر دوره الثابت بسهولة." action={<button type="button" className="primary-button" onClick={() => ctx.openUserCreate()}><Plus size={17} /> إنشاء حساب</button>} />}
        actions={(user) => <>
          <button className="small-icon-button" title="تعديل الدور والصلاحيات" onClick={() => ctx.openUserEdit(user)}><Pencil size={15} /></button>
          {user.isActive && user.id !== session.id && <button className="small-icon-button danger-action" title="تعطيل الحساب" onClick={() => void ctx.deactivateUser(user)}><LockKeyhole size={15} /></button>}
        </>}
      />
      </LoadState>
      <Pager
        page={usersPage.page}
        pageSize={usersPage.pageSize}
        total={usersPage.meta.total}
        onPageChange={usersPage.setPage}
        label="حساب"
      />
    </div>
  </motion.section>
}
