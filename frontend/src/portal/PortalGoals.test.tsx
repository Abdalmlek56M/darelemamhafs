// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PortalGoals from './PortalGoals'

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

describe('PortalGoals', () => {
  it('adds a goal, ticks it for today and remembers it for this person only', () => {
    const { unmount } = render(<PortalGoals userKey="u1" />)
    fireEvent.change(screen.getByLabelText('ورد جديد'), { target: { value: 'مراجعة صفحة' } })
    fireEvent.click(screen.getByRole('button', { name: /إضافة/ }))
    const tick = screen.getByRole('checkbox', { name: 'مراجعة صفحة' }) as HTMLInputElement
    fireEvent.click(tick)
    expect((screen.getByRole('checkbox', { name: 'مراجعة صفحة' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText(/خلصت ورد النهارده/)).toBeTruthy()
    unmount()
    render(<PortalGoals userKey="u1" />)
    expect((screen.getByRole('checkbox', { name: 'مراجعة صفحة' }) as HTMLInputElement).checked).toBe(true)
    cleanup()
    render(<PortalGoals userKey="u2" />)
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
  it('keeps the add button off for empty text, and says the list stays on the device', () => {
    render(<PortalGoals userKey="u1" />)
    expect((screen.getByRole('button', { name: /إضافة/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/محفوظ على جهازك فقط/)).toBeTruthy()
  })
  it('removes a goal', () => {
    render(<PortalGoals userKey="u1" />)
    fireEvent.change(screen.getByLabelText('ورد جديد'), { target: { value: 'ورد الحفظ' } })
    fireEvent.click(screen.getByRole('button', { name: /إضافة/ }))
    fireEvent.click(screen.getByRole('button', { name: 'حذف: ورد الحفظ' }))
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})
