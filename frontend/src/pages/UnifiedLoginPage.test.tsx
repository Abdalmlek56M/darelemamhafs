// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import TutorialVideoCard from '../login/TutorialVideoCard'
import UnifiedLoginPage, { loginDescription } from './UnifiedLoginPage'

const requestMock = vi.fn()

vi.mock('../services/apiClient', () => ({
  request: (...args: unknown[]) => requestMock(...args),
}))

vi.mock('../security/TurnstileWidget', () => ({
  default: () => null,
}))

afterEach(cleanup)

describe('UnifiedLoginPage F1 session compatibility', () => {
  const replaceMock = vi.fn()

  beforeEach(() => {
    requestMock.mockReset()
    replaceMock.mockReset()
    Object.defineProperty(window, 'location', {
      value: { replace: replaceMock, pathname: '/login' },
      writable: true,
    })
  })

  it('keeps the five optional portal shortcuts behind a disclosure', async () => {
    requestMock.mockImplementation(async (url: string) => {
      if (url === '/api/v1/auth/me') throw new Error('401')
      return { needsInitialAdmin: false }
    })
    const { container } = render(<UnifiedLoginPage />)
    await screen.findByLabelText(/اسم المستخدم/)
    const show = vi.fn()
    window.addEventListener('dar:assistant-open', show, { once: true })
    fireEvent.click(screen.getByRole('button', { name: 'اسأل مساعد الدار' }))
    expect(show).toHaveBeenCalledOnce()
    const disclosure = container.querySelector('[role="radiogroup"]')?.closest('details')
    expect(disclosure?.open).toBe(false)
    fireEvent.click(disclosure!.querySelector('summary')!)
    expect(screen.getAllByRole('radio')).toHaveLength(5)
  })

  it.each(['pill', 'card'] as const)('keeps the %s tutorial usable when both thumbnails fail', (variant) => {
    const { container } = render(<TutorialVideoCard variant={variant} />)
    fireEvent.error(container.querySelector('img')!)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('button')).toBeTruthy()
  })

  it('signs in teachers via /api/v1/auth/password so dar_session and teacherId are issued, then redirects to /teacher', async () => {
    requestMock.mockImplementation(async (url: string) => {
      if (url === '/api/branding') return { brandName: 'دار الإمام حفص' }
      if (url === '/api/setup/status') return { needsInitialAdmin: false }
      if (url === '/api/v1/auth/me') throw new Error('401')
      if (url === '/api/v1/auth/password') {
        return {
          id: 'u-1',
          username: 't_fatima',
          displayName: 'فاطمة',
          permissions: ['teacher.portal', 'teacher.attendance'],
          teacherId: 't-1',
        }
      }
      return {}
    })

    render(<UnifiedLoginPage />)

    await waitFor(() => {
      expect(screen.getByLabelText(/اسم المستخدم/)).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText(/اسم المستخدم/), { target: { value: 't_fatima' } })
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'Secret123!' } })
    fireEvent.click(screen.getByRole('button', { name: /تسجيل الدخول/ }))

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/teacher')
    })

    expect(requestMock).toHaveBeenCalledWith('/api/v1/auth/password', expect.objectContaining({ method: 'POST' }))
    expect(requestMock).not.toHaveBeenCalledWith('/api/auth/login', expect.anything())
  })
})

import { loginEyebrow } from './UnifiedLoginPage'
describe('loginEyebrow', () => {
  it('labels the portal the visitor chose on the home page', () => {
    expect(loginEyebrow('?portal=guardian')).toBe('دخول بوابة ولي الأمر')
    expect(loginEyebrow('?portal=hacker')).toBe('تسجيل الدخول')
    expect(loginEyebrow('')).toBe('تسجيل الدخول')
  })
})

describe('loginDescription', () => {
  it('never calls the shared sign-in an admin-only panel', () => {
    for (const search of ['', '?portal=student', '?portal=guardian', '?portal=teacher', '?portal=supervisor', '?portal=zzz']) {
      expect(loginDescription(search)).not.toMatch(/لوحة إدارة خاصة|وليست الموقع العام/)
    }
  })
  it('speaks to the door the person came through', () => {
    expect(loginDescription('?portal=student')).toContain('الطالب')
    expect(loginDescription('?portal=guardian')).toContain('ولي الأمر')
  })
})
