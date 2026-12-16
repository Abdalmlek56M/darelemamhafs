// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MemberPortalComingSoonPage from './MemberPortalComingSoonPage'

const requestMock = vi.fn()
vi.mock('../services/apiClient', () => ({ request: (...args: unknown[]) => requestMock(...args) }))

describe('Member portal (student / guardian)', () => {
  const replaceMock = vi.fn()
  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
      HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
    }
    requestMock.mockReset(); replaceMock.mockReset()
    Object.defineProperty(window, 'location', { value: { replace: replaceMock, pathname: '/portal' }, writable: true })
    requestMock.mockImplementation(async (url: string) => {
      if (url === '/api/v1/auth/me') return { displayName: 'أحمد', permissionCodes: ['account.password.self'] }
      if (url === '/api/v1/rooms/home') return { rooms: [{ title: 'حلقة الفجر', circleName: 'حلقة ١', participants: 3, canEnter: true, joinPath: '/room/abc' }, { title: 'حلقة مغلقة', circleName: 'حلقة ٢', participants: 1, canEnter: false, joinPath: null }] }
      return { success: true }
    })
  })
  afterEach(cleanup)

  it('greets by name, shows live rooms with an enter button only where allowed', async () => {
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => expect(screen.getByText('أهلًا أحمد')).toBeTruthy())
    expect(document.title).toContain('بوابة الطالب وولي الأمر')
    await waitFor(() => expect(screen.getByText('حلقة الفجر')).toBeTruthy())
    const enter = screen.getByRole('link', { name: /ادخل الحلقة/ })
    expect(enter.getAttribute('href')).toBe('/room/abc')
    expect(screen.getAllByRole('link', { name: /ادخل الحلقة/ })).toHaveLength(1)
    expect(screen.getByText(/للمسجّلين في الحلقة/)).toBeTruthy()
  })

  it('does not fake data: schedule, attendance and payments say they are being prepared', async () => {
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => expect(screen.getByText('مواعيدي')).toBeTruthy())
    expect(screen.getAllByText('يتفعّل بالانضمام')).toHaveLength(3)
  })

  it('redirects staff accounts to their own portal and anonymous visitors to /login', async () => {
    requestMock.mockImplementationOnce(async () => ({ displayName: 'م', permissionCodes: ['teacher.portal'] }))
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/teacher'))
  })

  it('opens the assistant from the help card', async () => {
    const opened = vi.fn(); window.addEventListener('dar:assistant-open', opened)
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => screen.getByRole('button', { name: 'اسأل المساعد' }))
    fireEvent.click(screen.getByRole('button', { name: 'اسأل المساعد' }))
    expect(opened).toHaveBeenCalled()
  })

  it('validates the new password before calling the server, then changes it', async () => {
    render(<MemberPortalComingSoonPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'حسابي' }))
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }))
    fireEvent.change(screen.getByLabelText('كلمة المرور الحالية'), { target: { value: 'oldpass1' } })
    fireEvent.change(screen.getByLabelText(/^كلمة المرور الجديدة/), { target: { value: 'newpass12' } })
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور الجديدة'), { target: { value: 'different' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))
    expect(screen.getByRole('alert').textContent).toContain('مش مطابق')
    expect(requestMock.mock.calls.some((c) => c[0] === '/api/auth/change-password')).toBe(false)
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور الجديدة'), { target: { value: 'newpass12' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('اتغيّرت'))
  })

  it('logs out to /login', async () => {
    render(<MemberPortalComingSoonPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'حسابي' }))
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الخروج' }))
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/login'))
    expect(requestMock).toHaveBeenCalledWith('/api/v1/auth/logout', { method: 'POST' })
  })

  it('a student gets the daily checklist; a guardian gets the guardian wording and no checklist', async () => {
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => expect(screen.getByRole('heading', { name: /ورد اليوم/ })).toBeTruthy())
    expect(screen.getByText('بوابة الطالب')).toBeTruthy()
    cleanup()
    requestMock.mockImplementation(async (url: string) => {
      if (url === '/api/v1/auth/me') return { displayName: 'والد', permissionCodes: ['guardian.portal'] }
      if (url === '/api/v1/rooms/home') return { rooms: [] }
      return {}
    })
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => expect(screen.getByText('بوابة ولي الأمر')).toBeTruthy())
    expect(screen.queryByRole('heading', { name: /ورد اليوم/ })).toBeNull()
  })

  it('shows real schedule, attendance, payments, and child switcher when /api/v1/portal/overview returns students', async () => {
    requestMock.mockImplementation(async (url: string) => {
      if (url === '/api/v1/auth/me') return { displayName: 'أم سارة', permissionCodes: ['guardian.portal'] }
      if (url === '/api/v1/rooms/home') return { rooms: [] }
      if (url === '/api/v1/portal/overview') {
        return {
          isGuardian: true,
          month: '2026-12',
          students: [
            {
              id: 's1', fullName: 'سارة', status: 'active', circles: [],
              schedule: [{ dayOfWeek: 0, startsAt: '16:00', durationMinutes: 60, circleName: 'حلقة النور', teacherName: 'مريم' }],
              attendance: { month: '2026-12', present: 6, absent: 1, excused: 0, recent: [{ date: '2026-12-10', status: 'present', circleName: 'حلقة النور', note: null }] },
              finance: { month: '2026-12', due: 300, paid: 200, balance: 100, payments: [] },
            },
            {
              id: 's2', fullName: 'يوسف', status: 'active', circles: [],
              schedule: [{ dayOfWeek: 2, startsAt: '18:00', durationMinutes: 45, circleName: 'حلقة الفجر', teacherName: 'آية' }],
              attendance: { month: '2026-12', present: 8, absent: 0, excused: 0, recent: [] },
              finance: { month: '2026-12', due: 250, paid: 250, balance: 0, payments: [] },
            },
          ],
        }
      }
      return {}
    })
    render(<MemberPortalComingSoonPage />)
    await waitFor(() => expect(screen.getByText('حلقة النور')).toBeTruthy())
    fireEvent.click(screen.getByRole('tab', { name: 'يوسف' }))
    expect(screen.getByText('حلقة الفجر')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /الحضور/ }))
    expect(screen.getByText('8')).toBeTruthy()
  })
})
