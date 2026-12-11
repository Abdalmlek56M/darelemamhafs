// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { resolvePortalPath, resolvePostLoginPath } from './roleRedirect'
import HomePage from '../home/HomePage'

describe('resolvePortalPath', () => {
  it('routes admin users to /management', () => {
    expect(resolvePortalPath(['dashboard.read'])).toBe('/management')
    expect(resolvePortalPath(['users.manage', 'supervisor.portal'])).toBe('/management')
  })

  it('routes supervisors to /supervisor', () => {
    expect(resolvePortalPath(['supervisor.portal', 'supervisor.live'])).toBe('/supervisor')
  })

  it('routes teachers to /teacher', () => {
    expect(resolvePortalPath(['teacher.portal', 'teacher.attendance'])).toBe('/teacher')
  })

  it('routes guardian/student accounts (only account.password.self) to /portal', () => {
    expect(resolvePortalPath(['account.password.self'])).toBe('/portal')
    expect(resolvePortalPath([])).toBe('/portal')
  })

  it('honors safe relative /room/ next redirects and rejects external or non-room redirects', () => {
    expect(resolvePostLoginPath(['account.password.self'], '/room/abc123')).toBe('/room/abc123')
    expect(resolvePostLoginPath(['account.password.self'], '//evil.com/room/1')).toBe('/portal')
    expect(resolvePostLoginPath(['teacher.portal'], 'https://evil.com')).toBe('/teacher')
  })
})

describe('HomePage', () => {
  it('renders about section and unified login button without Google sign-in', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    render(<HomePage />)
    expect(screen.getByRole('heading', { name: 'عن الدار وبرامجها' })).toBeTruthy()
    const loginLinks = screen.getAllByRole('link', { name: /تسجيل الدخول/ })
    expect(loginLinks.length).toBeGreaterThan(0)
    expect(loginLinks[0].getAttribute('href')).toBe('/login')
    expect(screen.queryByText(/Google/i)).toBeNull()
  })

  it('offers a door for every kind of member, including adult students', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    const { container } = render(<HomePage />)
    const doors = Array.from(container.querySelectorAll('a[data-portal]')).map((a) => [a.getAttribute('data-portal'), a.getAttribute('href')])
    expect(doors).toEqual([['student', '/login?portal=student'], ['guardian', '/login?portal=guardian'], ['teacher', '/login?portal=teacher'], ['supervisor', '/login?portal=supervisor']])
    expect(screen.getAllByText(/لكل المشتركين من أي عمر/).length).toBeGreaterThan(0)
  })
})
