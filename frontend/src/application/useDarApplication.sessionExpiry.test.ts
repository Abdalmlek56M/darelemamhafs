// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import useDarApplication from './useDarApplication'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const branding = { brandName: 'دار الإمام حفص', logoDataUrl: null, facebookUrl: null, tiktokUrl: null, whatsappUrl: null }
const session = { id: 'u1', username: 'admin', displayName: 'المدير', permissionCodes: ['students.read'] }

let expired = false

function stubFetch(meStatus: number) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('/api/branding')) return json(branding)
    if (url.includes('/api/setup/status')) return json({ needsInitialAdmin: false })
    if (url.includes('/api/auth/me')) return meStatus === 200 ? json(session) : json({ message: 'Unauthorized' }, 401)
    if (url.includes('/health')) return json({ status: 'ok', database: 'connected' })
    if (url.includes('/api/students')) return expired ? json({ message: 'Unauthorized' }, 401) : json([])
    return json({})
  }))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  expired = false
  Object.defineProperty(globalThis, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }),
  })
})

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('expired admin session (401)', () => {
  it('logs out client state and returns to the login screen with a session-expired message', async () => {
    stubFetch(200)
    const { result } = renderHook(() => useDarApplication())
    await waitFor(() => expect(result.current.gate).toBe('ready'))
    await waitFor(() => expect(result.current.students).toEqual([]))

    expired = true
    await act(async () => { await result.current.loadStudents().catch(() => undefined) })

    await waitFor(() => expect(result.current.gate).toBe('login'))
    expect(result.current.session).toBeNull()
    expect(result.current.toast?.text ?? '').toMatch(/انتهت جلستك/)
  })

  it('closes every dialog and drops typed drafts so the next account cannot see them (SEC-09)', async () => {
    stubFetch(200)
    const { result } = renderHook(() => useDarApplication())
    await waitFor(() => expect(result.current.gate).toBe('ready'))
    await waitFor(() => expect(result.current.students).toEqual([]))

    act(() => {
      result.current.setStudentModal(true)
      result.current.setStudentForm({ ...result.current.studentForm, fullName: 'اسم مسودة', accountPassword: 'مسودة-سرية' })
      result.current.setPaymentModal(true)
      result.current.setPaymentForm({ ...result.current.paymentForm, amount: '999', note: 'ملاحظة مسودة' })
      result.current.setUserModal(true)
      result.current.setUserForm({ ...result.current.userForm, username: 'draft-user', password: 'draft-pass' })
      result.current.setVoidTarget({ kind: 'payment', id: 'p1', label: 'x' } as never)
      result.current.setVoidReason('سبب مسودة')
    })
    expect(result.current.studentModal).toBe(true)

    expired = true
    await act(async () => { await result.current.loadStudents().catch(() => undefined) })
    await waitFor(() => expect(result.current.gate).toBe('login'))

    expect(result.current.studentModal).toBe(false)
    expect(result.current.paymentModal).toBe(false)
    expect(result.current.userModal).toBe(false)
    expect(result.current.voidTarget).toBeNull()
    expect(result.current.voidReason).toBe('')
    expect(result.current.studentForm.fullName).toBe('')
    expect(result.current.studentForm.accountPassword ?? '').toBe('')
    expect(result.current.paymentForm.note).toBe('')
    expect(result.current.userForm.password).toBe('')
    expect(result.current.userForm.username).toBe('')
  })

  it('does not show a session-expired toast for the normal first visit without a session', async () => {
    stubFetch(401)
    const { result } = renderHook(() => useDarApplication())
    await waitFor(() => expect(result.current.gate).toBe('login'))
    expect(result.current.session).toBeNull()
    expect(result.current.toast?.text ?? '').not.toMatch(/انتهت جلستك/)
  })
})
