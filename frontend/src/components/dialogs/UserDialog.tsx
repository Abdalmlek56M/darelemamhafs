import { useMemo, useState, type FormEvent } from 'react'
import { GraduationCap, ShieldCheck, UserCheck, Users, BookOpen, ChevronDown, Eye, EyeOff, Search } from 'lucide-react'
import Modal from '../common/Modal'
import SupervisorScopePicker from './SupervisorScopePicker'
import { scopeError, scopeMode, type ScopeMode } from '../../domain/supervisorScope'
import Field from '../common/Field'
import { permissionGroups, knownPermissionNames, SYSTEM_ROLES, inferRoleCode } from '../../domain/permissions'
import ModalActions from '../common/ModalActions'
import type { Gender, RoleCode } from '../../domain/types'
import { genderLabels } from '../../domain/labels'
import type { DarApplicationContext } from '../../application/useDarApplication'
import { MIN_PASSWORD_LENGTH, passwordHint } from '../../lib/passwordRules'

type Props = { ctx: DarApplicationContext }

const ROLE_ICONS: Record<RoleCode, typeof ShieldCheck> = {
  admin: ShieldCheck,
  supervisor: UserCheck,
  teacher: BookOpen,
  student: GraduationCap,
  guardian: Users,
}

export default function UserDialog({ ctx }: Props) {
  const editing = ctx.editingUser
  const form = ctx.userForm
  const update = (patch: Partial<typeof form>) => ctx.setUserForm((current) => ({ ...current, ...patch }))
  const activeTeachers = ctx.teachers.filter((teacher) => teacher.status === 'active' || teacher.id === form.teacherId)
  const activeStudents = ctx.students.filter((student) => student.status !== 'archived' || student.id === form.studentId || (form.guardianStudentIds ?? []).includes(student.id))
  const currentRole: RoleCode = form.roleCode ?? inferRoleCode(form.permissionCodes)

  const selectRole = (code: RoleCode) => {
    const def = SYSTEM_ROLES.find((r) => r.code === code)
    if (!def) return
    update({
      roleCode: code,
      permissionCodes: [...def.defaultPermissions],
      ...(code !== 'teacher' ? { teacherId: null } : {}),
      ...(code !== 'student' ? { studentId: null } : {}),
      ...(code !== 'guardian' ? { guardianStudentIds: [] } : {}),
      ...(code !== 'supervisor' ? { scopeCircleIds: [], scopeTeacherIds: [] } : {}),
    })
  }

  const showScope = currentRole === 'supervisor'
    || form.permissionCodes.some((code) => code.startsWith('supervisor.'))
    || form.scopeCircleIds.length > 0 || form.scopeTeacherIds.length > 0
  const [mode, setMode] = useState<ScopeMode>(() => scopeMode(form.scopeCircleIds, form.scopeTeacherIds))
  const [submitted, setSubmitted] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [entityQuery, setEntityQuery] = useState('')
  const normalizedQuery = entityQuery.trim().toLowerCase()
  const filteredTeachers = useMemo(() => {
    if (!normalizedQuery) return activeTeachers
    return activeTeachers.filter((t) =>
      t.id === form.teacherId
      || t.fullName.toLowerCase().includes(normalizedQuery)
      || t.teacherCode.toLowerCase().includes(normalizedQuery),
    )
  }, [activeTeachers, form.teacherId, normalizedQuery])
  const filteredStudents = useMemo(() => {
    if (!normalizedQuery) return activeStudents
    const selectedIds = new Set(form.guardianStudentIds ?? [])
    return activeStudents.filter((s) =>
      s.id === form.studentId
      || selectedIds.has(s.id)
      || s.fullName.toLowerCase().includes(normalizedQuery)
      || s.studentCode.toLowerCase().includes(normalizedQuery),
    )
  }, [activeStudents, form.studentId, form.guardianStudentIds, normalizedQuery])
  const problem = !showScope ? null : scopeError(mode, form.scopeCircleIds.length, form.scopeTeacherIds.length)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    if (problem) { event.preventDefault(); setSubmitted(true); return }
    return ctx.saveUser(event)
  }

  const toggleGuardianStudent = (studentId: string) => {
    const cur = form.guardianStudentIds ?? []
    update({
      guardianStudentIds: cur.includes(studentId)
        ? cur.filter((id) => id !== studentId)
        : [...cur, studentId],
    })
  }

  return (
    <Modal
      title={editing ? 'تعديل الحساب والدور' : 'إنشاء حساب جديد'}
      subtitle="اختر الدور الثابت للحساب ليحصل على صلاحياته تلقائيًا، ويمكن تخصيص الصلاحيات المتقدمة عند الحاجة."
      wide
      close={() => !ctx.saving && ctx.setUserModal(false)}
    >
      <form onSubmit={submit}>
        <div className="role-picker-section">
          <strong className="role-picker-title">1. اختر دور الحساب</strong>
          <div className="role-picker-grid" role="radiogroup" aria-label="دور الحساب">
            {SYSTEM_ROLES.map((role) => {
              const Icon = ROLE_ICONS[role.code]
              const active = currentRole === role.code
              return (
                <button
                  key={role.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`role-card ${active ? 'is-selected' : ''}`}
                  onClick={() => selectRole(role.code)}
                >
                  <span className="role-card-icon"><Icon size={18} /></span>
                  <strong>{role.nameAr}</strong>
                  <small>{role.descriptionAr}</small>
                </button>
              )
            })}
          </div>
        </div>

        <div className="form-grid">
          <Field label="اسم المستخدم *">
            <input required minLength={3} maxLength={100} autoComplete="off" value={form.username} onChange={(event) => update({ username: event.target.value })} />
          </Field>
          <Field label="اسم العرض *">
            <input required maxLength={160} value={form.displayName} onChange={(event) => update({ displayName: event.target.value })} />
          </Field>
          <Field label="البريد الإلكتروني (لتسجيل الدخول بـ Google)">
            <input type="email" dir="ltr" maxLength={200} placeholder="name@example.com" value={form.email ?? ''} onChange={(event) => update({ email: event.target.value })} />
          </Field>
          <Field label="الجنس">
            <select value={form.gender ?? ''} onChange={(event) => update({ gender: event.target.value as '' | Gender })}>
              <option value="">غير محدد</option>
              {Object.entries(genderLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label={`كلمة المرور ${editing ? '(اتركها فارغة دون تغيير)' : `(${passwordHint()})`} ${editing ? '' : '*'}`} wide={!editing}>
            <div className="password-input-wrap" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required={!editing}
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={200}
                style={{ width: '100%', paddingInlineEnd: 38 }}
                value={form.password}
                onChange={(event) => update({ password: event.target.value })}
              />
              <button
                type="button"
                className="small-icon-button"
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                onClick={() => setShowPassword((prev) => !prev)}
                style={{ position: 'absolute', insetInlineEnd: 6 }}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {editing && <small className="sub-cell password-reset-hint">اتركه فارغًا للإبقاء على الحالية (6 أحرف على الأقل للتغيير).</small>}
          </Field>

          {(currentRole === 'teacher' || form.teacherId) && (
            <Field label="ربط بسجل المعلم/ة" wide>
              {activeTeachers.length > 6 && (
                <div className="search-field" style={{ marginBottom: 6 }}>
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="ابحث بالاسم أو الكود لتصفية القائمة…"
                    value={entityQuery}
                    onChange={(event) => setEntityQuery(event.target.value)}
                  />
                </div>
              )}
              <select value={form.teacherId ?? ''} onChange={(event) => update({ teacherId: event.target.value || null })}>
                <option value="">بدون ربط</option>
                {filteredTeachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>{teacher.fullName} — {teacher.teacherCode}</option>
                ))}
              </select>
            </Field>
          )}

          {(currentRole === 'student' || form.studentId) && (
            <Field label="ربط بسجل الطالب/ة" wide>
              {activeStudents.length > 6 && (
                <div className="search-field" style={{ marginBottom: 6 }}>
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="ابحث باسم الطالب أو الكود…"
                    value={entityQuery}
                    onChange={(event) => setEntityQuery(event.target.value)}
                  />
                </div>
              )}
              <select value={form.studentId ?? ''} onChange={(event) => update({ studentId: event.target.value || null })}>
                <option value="">بانتظار الربط لاحقًا</option>
                {filteredStudents.map((student) => (
                  <option key={student.id} value={student.id}>{student.fullName} — {student.studentCode}</option>
                ))}
              </select>
            </Field>
          )}

          {currentRole === 'guardian' && (
            <Field label={`ربط الأبناء (الطلاب) — المختار: ${(form.guardianStudentIds ?? []).length}`} wide>
              {activeStudents.length > 6 && (
                <div className="search-field" style={{ marginBottom: 8 }}>
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="ابحث باسم الطالب أو الكود…"
                    value={entityQuery}
                    onChange={(event) => setEntityQuery(event.target.value)}
                  />
                </div>
              )}
              <div className="guardian-students-list">
                {filteredStudents.length === 0 ? (
                  <small className="sub-cell">{activeStudents.length === 0 ? 'لا يوجد طلاب نشطون بعد.' : 'لا توجد نتائج مطابقة للبحث.'}</small>
                ) : filteredStudents.map((student) => (
                  <label key={student.id} className="permission-option">
                    <input
                      type="checkbox"
                      checked={(form.guardianStudentIds ?? []).includes(student.id)}
                      onChange={() => toggleGuardianStudent(student.id)}
                    />
                    <span>{student.fullName} <small>({student.studentCode})</small></span>
                  </label>
                ))}
              </div>
            </Field>
          )}

          {editing && (
            <Field label="حالة الحساب">
              <select value={form.isActive ? 'active' : 'inactive'} onChange={(event) => update({ isActive: event.target.value === 'active' })}>
                <option value="active">نشط</option>
                <option value="inactive">معطّل</option>
              </select>
            </Field>
          )}

          {editing && (
            <Field label="قفل الدخول" wide>
              <span className="lock-toggle-row">
                <input type="checkbox" checked={!!form.isLocked} onChange={(event) => update({ isLocked: event.target.checked })} />
                <span>قفل الحساب مؤقتًا (يمنع الدخول والتصرفات فورًا)</span>
              </span>
              {form.isLocked && (
                <input
                  required
                  maxLength={300}
                  placeholder="سبب القفل — يظهر في سجل التدقيق"
                  value={form.lockReason ?? ''}
                  onChange={(event) => update({ lockReason: event.target.value })}
                />
              )}
            </Field>
          )}

          {showScope && (
            <Field label="نطاق الإشراف" wide>
              <SupervisorScopePicker
                mode={mode}
                onModeChange={setMode}
                circles={ctx.circles.map((circle) => ({ id: circle.id, name: circle.name }))}
                teachers={ctx.teachers.map((teacher) => ({ id: teacher.id, name: teacher.fullName }))}
                circleIds={form.scopeCircleIds}
                teacherIds={form.scopeTeacherIds}
                permissionCodes={form.permissionCodes}
                error={submitted ? problem : null}
                onChange={update}
              />
            </Field>
          )}
        </div>

        <details className="permission-editor advanced-permissions-box">
          <summary className="permission-editor-summary">
            <ChevronDown size={16} />
            <strong>تخصيص الصلاحيات المتقدمة (اختياري)</strong>
            <span className="permission-count">{form.permissionCodes.length} صلاحية محددة</span>
          </summary>
          <div className="permission-editor-heading">
            <small>تُعيَّن الصلاحيات تلقائيًا حسب الدور المختار أعلاه؛ افتح هذا القسم فقط لو احتجت تعديلًا خاصًا.</small>
            <div>
              <button type="button" className="text-link" onClick={() => update({ permissionCodes: ctx.permissions.map((permission) => permission.code) })}>تحديد الكل</button>
              <span>·</span>
              <button type="button" className="text-link" onClick={() => update({ permissionCodes: [] })}>إلغاء الكل</button>
            </div>
          </div>
          <div className="permission-groups">
            {permissionGroups.map((group) => (
              <fieldset key={group.label} className="permission-group">
                <legend>{group.label}</legend>
                {group.codes.map((code) => (
                  <label key={code} className="permission-option">
                    <input
                      type="checkbox"
                      checked={form.permissionCodes.includes(code)}
                      onChange={(event) => update({
                        permissionCodes: event.target.checked
                          ? [...form.permissionCodes, code]
                          : form.permissionCodes.filter((item) => item !== code),
                      })}
                    />
                    <span>{knownPermissionNames[code] ?? code}</span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </details>

        <ModalActions saving={ctx.saving} onCancel={() => ctx.setUserModal(false)} saveLabel={editing ? 'حفظ التعديلات' : 'إنشاء الحساب'} />
      </form>
    </Modal>
  )
}
