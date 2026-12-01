// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import useDarDataLoaders, { type WantedLists } from './useDarDataLoaders'

const requestMock = vi.fn()
vi.mock('../services/apiClient', () => ({ request: (...args: unknown[]) => requestMock(...args) }))

const session = { id: 'u1', username: 'a', displayName: 'A', permissionCodes: ['students.read', 'teachers.read', 'circles.read', 'schedule.read', 'finance.read', 'attendance.read', 'users.manage'] }

function setup(wanted: WantedLists) {
  const noop = vi.fn()
  const ref = { current: wanted }
  const hook = renderHook(() => useDarDataLoaders({
    session, currentMonthValue: '2026-12', busy: false, setBusy: noop, setToast: noop, setHealth: noop,
    setStudents: noop, setTeachers: noop, setCircles: noop, setScheduleSlots: noop, setAttendanceRows: noop,
    setStudentAttendanceSummaries: noop, setAdvertisingExpenses: noop, setOperatingExpenses: noop,
    setCollections: noop, setReports: noop, setUsers: noop, setPermissions: noop, wanted: ref,
  }))
  return { ...hook, ref }
}
const urls = () => requestMock.mock.calls.map((call) => String(call[0]))

beforeEach(() => { requestMock.mockReset(); requestMock.mockResolvedValue([]) })

describe('sign-in loads only what every screen needs (UI-36)', () => {
  it('loadBase asks for health, teachers, circles and slots: no students, collections, expenses, reports, users or attendance', async () => {
    const { result } = setup({})
    await act(async () => { await result.current.loadBase() })
    const called = urls()
    expect(called).toEqual(expect.arrayContaining(['/health', '/api/teachers', '/api/circles', '/api/schedule-slots']))
    for (const heavy of ['/api/students', '/api/collections', '/api/advertising-expenses', '/api/operating-expenses', '/api/collection-reports', '/api/admin/users', '/api/teacher-attendance']) {
      expect(called.some((url) => url.startsWith(heavy))).toBe(false)
    }
  })

  it('a save signal on an unwanted list costs no request but still tells the open page to reload', async () => {
    const { result } = setup({})
    const before = result.current.listVersions.students
    await act(async () => { await result.current.loadStudents() })
    expect(requestMock).not.toHaveBeenCalled()
    expect(result.current.listVersions.students).toBe(before + 1)
  })

  it('a wanted list is fetched, and a quiet screen-driven fetch does not signal the pages', async () => {
    const { result } = setup({ students: true })
    await act(async () => { await result.current.loadStudents(true) })
    expect(urls()).toEqual(['/api/students'])
    expect(result.current.listVersions.students).toBe(0)
  })

  it('a failed list is recorded as failed, not as an empty list', async () => {
    requestMock.mockRejectedValue(new Error('503'))
    const { result } = setup({})
    await act(async () => { await result.current.loadCircles().catch(() => undefined) })
    expect(result.current.loadStatus.circles.error).toBe('503')
    expect(result.current.loadStatus.circles.loadedOnce).toBe(false)
  })
})
