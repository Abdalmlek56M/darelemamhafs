import { describe, expect, it } from 'vitest'
import { badgeLabel, splitMobilePages } from './mobileNav'
import { navItems } from './navigation'

const ids = (list: { id: string }[]) => list.map((item) => item.id)

describe('phone bottom bar (11.1)', () => {
  it('full access: home, attendance, students, payments in the bar and the rest under more', () => {
    const { bar, more } = splitMobilePages(navItems)
    expect(ids(bar)).toEqual(['dashboard', 'schedule', 'students', 'payments'])
    expect(ids(more)).toContain('requests')
    expect(ids(more)).toContain('notifications')
    expect(ids(more)).toContain('system')
    expect(bar.length + more.length).toBe(navItems.length)
  })
  it('missing permission: the next permitted page fills the bar, nothing duplicated', () => {
    const visible = navItems.filter((item) => item.id !== 'payments' && item.id !== 'schedule')
    const { bar, more } = splitMobilePages(visible)
    expect(bar).toHaveLength(4)
    expect(ids(bar).slice(0, 2)).toEqual(['dashboard', 'students'])
    expect(new Set([...ids(bar), ...ids(more)]).size).toBe(visible.length)
  })
  it('a single permitted page leaves more empty', () => {
    const { bar, more } = splitMobilePages(navItems.filter((item) => item.id === 'students'))
    expect(ids(bar)).toEqual(['students'])
    expect(more).toEqual([])
  })
  it('badge hides at zero and caps at 9+', () => {
    expect(badgeLabel(0)).toBeNull()
    expect(badgeLabel(NaN)).toBeNull()
    expect(badgeLabel(3)).toBe('3')
    expect(badgeLabel(12)).toBe('9+')
  })
})
