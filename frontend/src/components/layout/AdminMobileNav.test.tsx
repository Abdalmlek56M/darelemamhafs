// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AdminMobileNav from './AdminMobileNav'
import { navItems } from '../../domain/navigation'

afterEach(cleanup)
const account = { displayName: 'مدير', username: 'admin', avatarUrl: null, initial: 'م', theme: 'dark' }

function setup(waiting = {}) {
  const onNavigate = vi.fn()
  render(<AdminMobileNav pages={navItems} page="dashboard" waiting={waiting} account={account} onNavigate={onNavigate} onPassword={vi.fn()} onTheme={vi.fn()} onLogout={vi.fn()} />)
  return onNavigate
}

describe('AdminMobileNav (11.1)', () => {
  it('shows five bottom items and no drawer button', () => {
    setup()
    const bar = screen.getByRole('navigation', { name: 'التنقل السريع' })
    expect(bar.querySelectorAll('button')).toHaveLength(5)
    expect(screen.queryByLabelText('فتح قائمة الأقسام')).toBeNull()
  })
  it('badge on more adds requests and notifications; the sheet lists them and opens a page', () => {
    const onNavigate = setup({ requests: 2, notifications: 3 })
    expect(screen.getByText('5 تنبيه ينتظرك')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /المزيد/ }))
    fireEvent.click(screen.getByRole('button', { name: 'الطلبات' }))
    expect(onNavigate).toHaveBeenCalledWith('requests')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('no badge when nothing waits', () => {
    setup()
    expect(screen.queryByText(/تنبيه ينتظرك/)).toBeNull()
  })
})
