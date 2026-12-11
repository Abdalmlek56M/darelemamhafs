import type { Page } from './types'

/** One line of the "needs you now" list on the admin dashboard. */
export type TodayItem = {
  id: 'requests' | 'notifications' | 'live' | 'balance'
  /** The page it opens. */
  page: Page
  tone: 'warn' | 'ok' | 'info'
  title: string
  /** What to do, in words (the colour alone never says it). */
  action: string
  count?: number
}

export type TodayInput = {
  has: (code: string) => boolean
  pendingRequests: number
  unreadNotifications: number
  runningSessions: number
  /** Money left to collect this month; null when finance is hidden or still loading. */
  balance: number | null
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`)

/**
 * What the administration should look at first, built only from numbers the server already sent
 * and only for the sections the account may open (a hidden section never appears as an item).
 * Items that need a decision come first; a calm "all clear" item is kept so the list is never blank.
 */
export function dashboardToday(input: TodayInput): TodayItem[] {
  const items: TodayItem[] = []
  if (input.has('attendance.edit')) {
    items.push(input.pendingRequests > 0
      ? { id: 'requests', page: 'requests', tone: 'warn', count: input.pendingRequests, title: plural(input.pendingRequests, 'طلب معلمة ينتظر قرارك', 'طلبات معلمات تنتظر قرارك'), action: 'راجع الطلبات' }
      : { id: 'requests', page: 'requests', tone: 'ok', count: 0, title: 'لا توجد طلبات معلقة', action: 'فتح الطلبات' })
  }
  if (input.has('dashboard.read') && input.unreadNotifications > 0) {
    items.push({ id: 'notifications', page: 'notifications', tone: 'warn', count: input.unreadNotifications, title: plural(input.unreadNotifications, 'إشعار جديد', 'إشعارات جديدة'), action: 'اقرأ الإشعارات' })
  }
  if ((input.has('schedule.read') || input.has('schedule.edit')) && input.runningSessions > 0) {
    items.push({ id: 'live', page: 'schedule', tone: 'info', count: input.runningSessions, title: plural(input.runningSessions, 'حلقة جارية الآن', 'حلقات جارية الآن'), action: 'متابعة الحضور' })
  }
  if (input.has('finance.read') && input.balance !== null && input.balance > 0) {
    items.push({ id: 'balance', page: 'payments', tone: 'warn', title: 'متبقٍّ للتحصيل هذا الشهر', action: 'فتح التحصيل' })
  }
  const order = { warn: 0, info: 1, ok: 2 } as const
  return items.sort((a, b) => order[a.tone] - order[b.tone])
}

/** The same counts as one sentence for the greeting line. */
export function todaySummary(items: TodayItem[]): string {
  const waiting = items.filter((item) => item.tone === 'warn')
  if (waiting.length === 0) return 'كل شيء مضبوط الآن. لا يوجد شيء ينتظر قرارك.'
  return waiting.length === 1 ? 'عندك شيء واحد ينتظرك.' : `عندك ${waiting.length} أشياء تنتظرك.`
}
