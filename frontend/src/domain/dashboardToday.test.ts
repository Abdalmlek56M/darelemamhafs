import { describe, expect, it } from 'vitest'
import { dashboardToday, todaySummary } from './dashboardToday'

const all = () => true
const base = { has: all, pendingRequests: 0, unreadNotifications: 0, runningSessions: 0, balance: null as number | null }

describe('dashboardToday', () => {
  it('puts what needs a decision before the calm items', () => {
    const items = dashboardToday({ ...base, pendingRequests: 3, runningSessions: 1, unreadNotifications: 2, balance: 500 })
    expect(items.map((item) => item.id)).toEqual(['requests', 'notifications', 'balance', 'live'])
    expect(items[0].title).toBe('3 طلبات معلمات تنتظر قرارك')
  })
  it('says one request in the singular and keeps an all-clear line when nothing waits', () => {
    expect(dashboardToday({ ...base, pendingRequests: 1 })[0].title).toBe('طلب معلمة ينتظر قرارك')
    const calm = dashboardToday(base)
    expect(calm).toHaveLength(1)
    expect(calm[0].tone).toBe('ok')
    expect(todaySummary(calm)).toContain('كل شيء مضبوط')
  })
  it('never lists a section the account may not open', () => {
    const items = dashboardToday({ ...base, has: (code) => code === 'dashboard.read', pendingRequests: 9, unreadNotifications: 1, runningSessions: 2, balance: 100 })
    expect(items.map((item) => item.id)).toEqual(['notifications'])
  })
  it('hides the balance while it is unknown or zero', () => {
    expect(dashboardToday({ ...base, balance: null }).some((item) => item.id === 'balance')).toBe(false)
    expect(dashboardToday({ ...base, balance: 0 }).some((item) => item.id === 'balance')).toBe(false)
  })
  it('summarises how many things wait', () => {
    expect(todaySummary(dashboardToday({ ...base, pendingRequests: 2, unreadNotifications: 1 }))).toBe('عندك 2 أشياء تنتظرك.')
    expect(todaySummary(dashboardToday({ ...base, pendingRequests: 2 }))).toBe('عندك شيء واحد ينتظرك.')
  })
})
