import { useCallback, useEffect, useMemo, useState } from 'react'
import { m as motion } from 'framer-motion'
import { GraduationCap, LockKeyhole, Search, ShieldCheck, UserCheck, UserPlus, UserRound, Users } from 'lucide-react'
import Empty from '../components/common/EmptyState'
import ResponsiveTable, { type ResponsiveColumn } from '../components/common/ResponsiveTable'
import { fetchAllPages } from '../lib/fetchAllPages'
import { loadFailureMessage } from '../lib/loadStatus'
import LoadState from '../components/common/LoadState'
import Pager from '../components/common/Pager'
import { useReloadOnChange } from '../hooks/useReloadOnChange'
import { ADMIN_PAGE_SIZE } from '../lib/pagination'
import { buildListQuery } from '../lib/listQuery'
import type { AdminUser, Student, Teacher } from '../domain/types'
import {
  buildUnifiedMembers,
  filterUnifiedMembers,
  memberKindLabels,
  type MemberKind,
  type MemberTypeFilter,
  type UnifiedMember,
} from '../domain/members'
import type { DarApplicationContext } from '../application/useDarApplication'

type Props = { ctx: DarApplicationContext }

const typeFilterOptions: { value: MemberTypeFilter; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'student', label: 'الطلاب' },
  { value: 'guardian', label: 'أولياء الأمور' },
  { value: 'teacher', label: 'المعلمات' },
  { value: 'supervisor', label: 'المشرفات' },
]

function MemberIcon({ kind }: { kind: MemberKind }) {
  if (kind === 'teacher') return <GraduationCap size={17} />
  if (kind === 'supervisor') return <ShieldCheck size={17} />
  if (kind === 'guardian') return <UserCheck size={17} />
  return <UserRound size={17} />
}

export default function MembersPage({ ctx }: Props) {
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<MemberTypeFilter>('all')
  const [students, setStudents] = useState<Student[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [page, setPage] = useState(1)

  const canReadStudents = ctx.has('students.read')
  const canReadTeachers = ctx.has('teachers.read')
  const canManageUsers = ctx.has('users.manage')
  const canReadAny = canReadStudents || canReadTeachers || canManageUsers

  const loadMembers = useCallback(async () => {
    if (!canReadAny) return
    setLoading(true)
    setError(null)
    try {
      const searchQuery = (page: number, size: number) => buildListQuery({ page, pageSize: size, search: appliedSearch })
      const [studentsRes, teachersRes, usersRes] = await Promise.all([
        canReadStudents ? fetchAllPages<Student>((page, size) => `/api/students${searchQuery(page, size)}`) : null,
        canReadTeachers ? fetchAllPages<Teacher>((page, size) => `/api/teachers${searchQuery(page, size)}`) : null,
        canManageUsers ? fetchAllPages<AdminUser>((page, size) => `/api/admin/users${buildListQuery({ page, pageSize: size })}`) : null,
      ])
      setStudents(studentsRes?.items ?? [])
      setTeachers(teachersRes?.items ?? [])
      setUsers(usersRes?.items ?? [])
      setTruncated(Boolean(studentsRes?.truncated || teachersRes?.truncated || usersRes?.truncated))
    } catch (failure) {
      setError(loadFailureMessage(failure))
    } finally {
      setLoading(false)
    }
  }, [appliedSearch, canManageUsers, canReadAny, canReadStudents, canReadTeachers])

  useEffect(() => {
    void loadMembers()
  }, [loadMembers])
  useReloadOnChange(ctx.listVersions.students, () => void loadMembers())
  useReloadOnChange(ctx.listVersions.teachers ?? 0, () => void loadMembers())

  const allMembers = useMemo(
    () => buildUnifiedMembers(students, teachers, users),
    [students, teachers, users],
  )
  const filteredMembers = useMemo(
    () => filterUnifiedMembers(allMembers, typeFilter, appliedSearch),
    [allMembers, typeFilter, appliedSearch],
  )

  const pageCountValue = Math.max(1, Math.ceil(filteredMembers.length / ADMIN_PAGE_SIZE))
  const safePage = Math.min(page, pageCountValue)
  const visibleMembers = useMemo(() => filteredMembers.slice((safePage - 1) * ADMIN_PAGE_SIZE, safePage * ADMIN_PAGE_SIZE), [filteredMembers, safePage])
  useEffect(() => { setPage(1) }, [appliedSearch, typeFilter])

  const openProfile = (member: UnifiedMember) => {
    if (member.target.kind === 'student') {
      void ctx.openHistory(member.target.student.id)
      return
    }
    if (member.target.kind === 'guardian') {
      void ctx.openHistory(member.target.studentId)
      return
    }
    if (member.target.kind === 'teacher') {
      void ctx.openTeacherDetails(member.target.teacher)
      return
    }
    ctx.openUserEdit(member.target.user)
  }

  const columns: ResponsiveColumn<UnifiedMember>[] = [
    {
      key: 'member',
      header: 'العضو',
      primary: true,
      render: (member) => (
        <button type="button" className="text-link student-name-link" onClick={() => openProfile(member)}>
          <span className="student-avatar"><MemberIcon kind={member.kind} /></span>
          <span><strong>{member.name}</strong><small>{member.codeOrUsername}</small></span>
        </button>
      ),
    },
    {
      key: 'kind',
      header: 'النوع',
      render: (member) => <span className="status-pill">{memberKindLabels[member.kind]}</span>,
    },
    {
      key: 'phone',
      header: 'الهاتف',
      ltr: true,
      render: (member) => member.phone || '—',
    },
    {
      key: 'details',
      header: 'التفاصيل',
      render: (member) => <span>{member.subtitle}</span>,
    },
    {
      key: 'status',
      header: 'الحالة',
      render: (member) => <span className={`status-pill ${member.statusClass}`}>{member.statusLabel}</span>,
    },
  ]

  return (
    <motion.section key="members" className="students-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
      <div className="page-toolbar">
        <div className="toolbar-copy">
          <h2>دليل الأعضاء الموحد</h2>
          <p>عرض موحد للطلاب وأولياء الأمور والمعلمات والمشرفات مع فتح ملف كل عضو مباشرة.</p>
        </div>
      </div>
      <div className="student-filters glass">
        <label className="search-field">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') setAppliedSearch(search.trim()) }}
            placeholder="ابحث بالاسم أو الكود أو الهاتف…"
          />
        </label>
        <button type="button" className="secondary-button" onClick={() => setAppliedSearch(search.trim())}>بحث</button>
        <div className="status-filters">
          {typeFilterOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={typeFilter === option.value ? 'filter-chip selected' : 'filter-chip'}
              onClick={() => setTypeFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="table-card glass">
        <div className="table-heading">
          <div>
            <h3>قائمة الأعضاء</h3>
            <span>{error || (loading && allMembers.length === 0) ? 'الطلاب وأولياء الأمور والمعلمات والمشرفات' : `${filteredMembers.length} عضو`}{truncated ? ' · القائمة مقطوعة عند الحد الأقصى، استخدم البحث لتضييقها' : ''}</span>
          </div>
        </div>
        <LoadState what="الأعضاء" loading={canReadAny && loading} error={canReadAny ? error : null} hasData={allMembers.length > 0} onRetry={() => void loadMembers()}>
        <ResponsiveTable cardsBelow="laptop"
          caption="قائمة الأعضاء الموحدة"
          rows={visibleMembers}
          columns={columns}
          rowKey={(member) => member.key}
          empty={canReadAny
            ? <Empty icon={<Users size={25} />} title="لا توجد نتائج مطابقة" text="جرّب تغيير البحث أو نوع العضو." />
            : <Empty icon={<LockKeyhole size={22} />} title="عرض الأعضاء غير مسموح" text="تحتاج صلاحية عرض الطلاب أو المعلمات أو إدارة الحسابات." />}
          actions={(member) => (
            <>
              <button type="button" className="secondary-button" onClick={() => openProfile(member)}>
                فتح الملف
              </button>
              {canManageUsers && member.target.kind === 'student' && (
                <button
                  type="button"
                  className="small-icon-button"
                  title="إنشاء / ربط حساب للطالب"
                  onClick={() => ctx.openUserCreate({
                    roleCode: 'student',
                    displayName: member.target.kind === 'student' ? member.target.student.fullName : member.name,
                    studentId: member.target.kind === 'student' ? member.target.student.id : null,
                  })}
                >
                  <UserPlus size={14} />
                </button>
              )}
              {canManageUsers && member.target.kind === 'teacher' && (
                <button
                  type="button"
                  className="small-icon-button"
                  title="إنشاء / ربط حساب للمعلم/ة"
                  onClick={() => ctx.openUserCreate({
                    roleCode: 'teacher',
                    displayName: member.target.kind === 'teacher' ? member.target.teacher.fullName : member.name,
                    teacherId: member.target.kind === 'teacher' ? member.target.teacher.id : null,
                  })}
                >
                  <UserPlus size={14} />
                </button>
              )}
            </>
          )}
        />
        </LoadState>
        <Pager page={safePage} pageSize={ADMIN_PAGE_SIZE} total={filteredMembers.length} onPageChange={setPage} label="عضو" />
      </div>
    </motion.section>
  )
}
