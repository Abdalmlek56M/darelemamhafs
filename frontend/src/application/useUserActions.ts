import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { AdminUser, Notice, UserForm } from '../domain/types'
import { SYSTEM_ROLES, inferRoleCode } from '../domain/permissions'
import { request } from '../services/apiClient'
import { confirmAction } from '../components/common/confirmService'

type Options = {
  userForm: UserForm
  editingUser: AdminUser | null
  setEditingUser: (user: AdminUser | null) => void
  setUserForm: Dispatch<SetStateAction<UserForm>>
  setUserModal: (open: boolean) => void
  setSaving: (saving: boolean) => void
  setToast: (notice: Notice) => void
  closeDetailLayers: () => void
  loadUsers: () => Promise<unknown>
}

export default function useUserActions({
  userForm, editingUser, setEditingUser, setUserForm, setUserModal,
  setSaving, setToast, closeDetailLayers, loadUsers,
}: Options) {
  const openUserCreate = (prefill?: Partial<UserForm>) => {
    closeDetailLayers()
    setEditingUser(null)
    const targetRoleCode = prefill?.roleCode ?? 'teacher'
    const defaultRole = SYSTEM_ROLES.find(r => r.code === targetRoleCode) ?? SYSTEM_ROLES.find(r => r.code === 'teacher')!
    setUserForm({
      username: '', displayName: '', password: '', isActive: true,
      roleCode: defaultRole.code,
      permissionCodes: [...defaultRole.defaultPermissions],
      teacherId: null, isLocked: false, lockReason: '',
      scopeCircleIds: [], scopeTeacherIds: [], gender: '',
      email: '', studentId: null, guardianStudentIds: [],
      ...prefill,
    })
    setUserModal(true)
  }

  const openUserEdit = (user: AdminUser) => {
    closeDetailLayers()
    setEditingUser(user)
    setUserForm({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      password: '',
      isActive: user.isActive,
      roleCode: inferRoleCode(user.permissionCodes, user.roleCode),
      permissionCodes: [...user.permissionCodes],
      teacherId: user.teacherId,
      isLocked: user.isLocked,
      lockReason: user.lockReason ?? '',
      scopeCircleIds: [...(user.scopeCircleIds ?? [])],
      scopeTeacherIds: [...(user.scopeTeacherIds ?? [])],
      gender: user.gender ?? '',
      email: user.email ?? '',
      studentId: user.studentId ?? null,
      guardianStudentIds: [...(user.guardianStudentIds ?? [])],
    })
    setUserModal(true)
  }

  const saveUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    try {
      const payload = {
        ...userForm,
        password: userForm.password || null,
        teacherId: userForm.teacherId || null,
        studentId: userForm.studentId || null,
        guardianStudentIds: userForm.roleCode === 'guardian' ? (userForm.guardianStudentIds ?? []) : [],
        email: userForm.email?.trim() || null,
        roleCode: userForm.roleCode ?? inferRoleCode(userForm.permissionCodes),
        gender: userForm.gender || null,
        isLocked: !!userForm.isLocked,
        lockReason: userForm.isLocked ? userForm.lockReason || null : null,
      }
      // One request: account, permissions, lock, teacher link and scope are saved together or not at all.
      if (editingUser) {
        await request(`/api/admin/users/${editingUser.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        await request('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) })
      }
      setUserModal(false)
      await loadUsers()
      setToast({ tone: 'success', text: editingUser ? 'تم تحديث الحساب وصلاحياته وحالة الوصول.' : 'تم إنشاء الحساب بالصلاحيات المحددة.' })
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : 'تعذر حفظ الحساب.' })
    } finally {
      setSaving(false)
    }
  }

  const deactivateUser = async (user: AdminUser) => {
    if (!(await confirmAction({ title: 'تعطيل الحساب', danger: true, message: `تعطيل حساب «${user.displayName}»؟ لن يستطيع تسجيل الدخول بعد ذلك.`, confirmLabel: 'تعطيل' }))) return
    try {
      await request(`/api/admin/users/${user.id}`, { method: 'DELETE' })
      await loadUsers()
      setToast({ tone: 'success', text: 'تم تعطيل الحساب.' })
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : 'تعذر تعطيل الحساب.' })
    }
  }

  return { openUserCreate, openUserEdit, saveUser, deactivateUser }
}