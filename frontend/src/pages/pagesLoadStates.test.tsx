// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudentsPage from './StudentsPage'
import UsersPage from './UsersPage'
import * as apiClient from '../services/apiClient'
import type { DarApplicationContext } from '../application/useDarApplication'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function ctxWith(codes: string[]): DarApplicationContext {
  return {
    has: (code: string) => codes.includes(code),
    listVersions: { students: 0, teachers: 0, circles: 0, collections: 0, users: 0 }, session: { id: 'u1', permissionCodes: codes },
    openStudentCreate: vi.fn(), openUserCreate: vi.fn(),
  } as unknown as DarApplicationContext
}
const meta = { page: 1, pageSize: 50, total: 0, truncated: false }

describe('admin lists tell failure and loading from empty (10.1)', () => {
  it('students: an injected 503 shows the error and retry, not "no students"', async () => {
    const spy = vi.spyOn(apiClient, 'requestPage').mockRejectedValueOnce(new Error('الخادم غير متاح مؤقتًا (503).'))
    render(<StudentsPage ctx={ctxWith(['students.read', 'students.create'])} />)
    expect((await screen.findByRole('alert')).textContent).toContain('تعذر تحميل الطلاب')
    expect(screen.queryByText('لا يوجد طلاب حتى الآن')).toBeNull()
    spy.mockResolvedValueOnce({ data: [], meta })
    fireEvent.click(screen.getByRole('button', { name: 'حاول تاني' }))
    await waitFor(() => expect(screen.getAllByText('لا يوجد طلاب حتى الآن').length).toBeGreaterThan(0))
    expect(screen.getAllByRole('button', { name: /إضافة طالب/ }).length).toBeGreaterThan(0)
  })
  it('students: while the request is pending it shows loading, not the empty state', async () => {
    vi.spyOn(apiClient, 'requestPage').mockReturnValue(new Promise(() => undefined))
    render(<StudentsPage ctx={ctxWith(['students.read'])} />)
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('جارٍ تحميل الطلاب'))
    expect(screen.queryByText('لا يوجد طلاب حتى الآن')).toBeNull()
  })
  it('users: failure shows the error with retry', async () => {
    vi.spyOn(apiClient, 'requestPage').mockRejectedValue(new Error('تعذر الاتصال'))
    render(<UsersPage ctx={ctxWith(['users.manage'])} />)
    expect((await screen.findByRole('alert')).textContent).toContain('تعذر تحميل الحسابات')
    expect(screen.queryByText('لا توجد حسابات')).toBeNull()
  })
})
