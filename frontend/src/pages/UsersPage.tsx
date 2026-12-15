import { useCallback, useMemo, useState } from 'react'
import { m as motion } from 'framer-motion'
import { LockKeyhole, Pencil, Plus, Search, ShieldCheck } from 'lucide-react'
import { inferRoleCode, roleNameAr } from '../domain/permissions'
import { maritalStatusLabel } from '../login/profileOptions'
import { formatDate } from '../lib/formatters'
import type { AdminUser, RoleCode } from '../domain/types'
import Empty from '../components/common/EmptyState'
import Pager from '../components/common/Pager'
import LoadState from '../components/common/LoadState'
import { useReloadOnChange } from '../hooks/useReloadOnChange'
import ResponsiveTable, { type ResponsiveColumn } from '../components/common/ResponsiveTable'
import { requestPage } from '../services/apiClient'
import { usePagedResource } from '../hooks/usePagedResource'
import { ADMIN_PAGE_SIZE } from '../lib/pagination'
import { buildListQuery } from '../lib/listQuery'
import type { DarApplicationContext } from '../application/useDarApplication'

type Props = { ctx: DarApplicationContext }
type RoleFilter = 'all' | RoleCode | 'unlinked'

export default function UsersPage({ ctx }: Props) {
  const session = ctx.session
  if (!session) return null

  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [search, setSearch] = useState('')

  const fetchUsers = useCallback(async (page: number, pageSize: number) => {
    const response = await requestPage<AdminUser[]>(`/api/admin/users${buildListQuery({ page, pageSize })}`, undefined, ADMIN_PAGE_SIZE)
    return { items: response.data, meta: response.meta }
  }, [])
  const usersPage = usePagedResource<AdminUser>({ fetcher: fetchUsers, deps: [], pageSize: ADMIN_PAGE_SIZE })
  useReloadOnChange(ctx.listVersions.users, usersPage.reload)

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return usersPage.items.filter((user) => {
      const role = inferRoleCode(user.permissionCodes, user.roleCode)
      if (roleFilter === 'unlinked') {
        const isMember = role === 'student' || role === 'guardian'
        const hasLink = Boolean(user.studentId) || (user.guardianStudentIds?.length ?? 0) > 0
        if (!(isMember && !hasLink)) return false
      } else if (roleFilter !== 'all' && role !== roleFilter) {
        return false
      }
      if (!q) return true
      return [user.displayName, user.username, user.email, user.phone, user.whatsappPhone, user.country]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [usersPage.items, roleFilter, search])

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
    { key: 'status', header: 'الحالة', render: (user) => <span className={`status-pill ${user.isActive && !user.isLocked ? 'status-active' : 'status-archived'}`}>{!user.isActive ? 'معطّل' : user.isLocked ? 'مقفول' : 'نشط'}</span> },
    {
      key: 'permissions', header: 'الصلاحيات',
      render: (user) => <span className="permission-count">{user.permissionCodes.length} صلاحية</span>,
    },
    { key: 'created', header: 'تاريخ الإنشاء', render: (user) => formatDate(user.createdAt) },
  ]

  return <motion.section key="users" className="students-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
    <div className="page-toolbar">
      <div className="toolbar-copy">
        <h2>الحسابات والأدوار</h2>
        <p>عيّن لكل شخص دوره الثابت بضغطة واحدة (مدير، مشرف، معلم، طالب، ولي أمر) واربط الحسابات الجديدة بالطلاب.</p>
      </div>
      <div className="toolbar-actions"><button className="primary-button" onClick={() => ctx.openUserCreate()}><Plus size={17} /> إنشاء حساب</button></div>
    </div>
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
