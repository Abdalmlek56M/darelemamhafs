// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolvePortalPath, resolvePostLoginPath } from './roleRedirect'
import HomePage from '../home/HomePage'

afterEach(cleanup)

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

  it('honors requested portal when an admin or multi-role user selects supervisor or teacher from outside', () => {
    expect(resolvePostLoginPath(['dashboard.read', 'users.manage'], null, 'supervisor')).toBe('/supervisor')
    expect(resolvePostLoginPath(['dashboard.read', 'users.manage'], null, 'teacher')).toBe('/teacher')
    expect(resolvePostLoginPath(['dashboard.read', 'supervisor.portal'], null, 'supervisor')).toBe('/supervisor')
    expect(resolvePostLoginPath(['teacher.portal'], null, 'admin')).toBe('/teacher')
  })
})

describe('HomePage', () => {
  it('renders about section and unified login button without Google sign-in', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    render(<HomePage />)
    expect(screen.getByRole('heading', { name: 'عن الدار' })).toBeTruthy()
    const loginLinks = screen.getAllByRole('link', { name: /تسجيل الدخول/ })
    expect(loginLinks.length).toBeGreaterThan(0)
    expect(loginLinks[0].getAttribute('href')).toBe('/login')
    expect(screen.queryByText(/Google/i)).toBeNull()
  })

  it('offers the same signup path in the steps as in the hero and closes the menu with Escape', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    const { container } = render(<HomePage />)
    const menu = screen.getByRole('button', { name: 'فتح القائمة' })
    fireEvent.click(menu)
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelector('#start a[href="/login?mode=register"]')).toBeTruthy()
    expect(container.textContent).not.toContain('الإدارة تنشئ لك حسابًا')
  })

  it('offers a door for every kind of member, including adult students', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    const { container } = render(<HomePage />)
    const doors = Array.from(container.querySelectorAll('a[data-portal]')).map((a) => [a.getAttribute('data-portal'), a.getAttribute('href')])
    expect(doors).toEqual([['student', '/login?portal=student'], ['guardian', '/login?portal=guardian'], ['teacher', '/login?portal=teacher'], ['supervisor', '/login?portal=supervisor']])
    expect(screen.getAllByText(/لكل المشتركين من أي عمر/).length).toBeGreaterThan(0)
  })
})
