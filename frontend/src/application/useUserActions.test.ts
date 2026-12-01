// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormEvent } from 'react'
import type { UserForm } from '../domain/types'

const requestMock = vi.fn()
vi.mock('../services/apiClient', () => ({ request: (...args: unknown[]) => requestMock(...args) }))
vi.mock('../components/common/confirmService', () => ({ confirmAction: vi.fn() }))

import useUserActions from './useUserActions'

const form = (over: Partial<UserForm> = {}): UserForm => ({
  username: 'sup1', displayName: 'مشرفة', password: 'secret1', isActive: true, permissionCodes: ['supervisor.read'],
  teacherId: null, isLocked: false, lockReason: '', scopeCircleIds: ['c1', 'c2', 'c3'], scopeTeacherIds: [], gender: '', ...over,
})

const run = (userForm: UserForm, editing: null | { id: string }) => {
  const setToast = vi.fn()
  const hook = renderHook(() => useUserActions({
    userForm, editingUser: editing as never, setEditingUser: vi.fn(), setUserForm: vi.fn(), setUserModal: vi.fn(),
    setSaving: vi.fn(), setToast, closeDetailLayers: vi.fn(), loadUsers: vi.fn().mockResolvedValue(undefined),
  }))
  return { hook, setToast }
}
const submit = { preventDefault: () => undefined } as FormEvent<HTMLFormElement>

describe('saving an account (SUP-02)', () => {
  beforeEach(() => { requestMock.mockReset(); requestMock.mockResolvedValue({ id: 'u1' }) })

  it('creates the account and its scope in a single request', async () => {
    const { hook } = run(form(), null)
    await act(async () => { await hook.result.current.saveUser(submit) })
    expect(requestMock).toHaveBeenCalledTimes(1)
    const [path, options] = requestMock.mock.calls[0] as [string, { method: string; body: string }]
    expect(path).toBe('/api/admin/users')
    expect(JSON.parse(options.body).scopeCircleIds).toEqual(['c1', 'c2', 'c3'])
  })

  it('edits the account and its scope in a single request', async () => {
    const { hook } = run(form(), { id: 'u1' })
    await act(async () => { await hook.result.current.saveUser(submit) })
    expect(requestMock).toHaveBeenCalledTimes(1)
    expect((requestMock.mock.calls[0] as [string])[0]).toBe('/api/admin/users/u1')
  })
})

describe('confirmation names the action (UI-30)', () => {
  it('disabling an account asks "تعطيل الحساب", not an attendance title', async () => {
    const { confirmAction } = await import('../components/common/confirmService')
    vi.mocked(confirmAction).mockResolvedValue(false)
    const { hook } = run(form(), null)
    await act(async () => { await hook.result.current.deactivateUser({ id: 'u1', displayName: 'مشرفة' } as never) })
    const options = vi.mocked(confirmAction).mock.calls.at(-1)![0]
    expect(options.title).toBe('تعطيل الحساب')
    expect(options.confirmLabel).toBe('تعطيل')
    expect(options.danger).toBe(true)
  })
})
