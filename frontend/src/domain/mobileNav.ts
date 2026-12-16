import type { Page } from './types'

/** Phone bottom bar: home, attendance (schedule), students, payments, then "more". */
export const BOTTOM_BAR_PAGES: Page[] = ['dashboard', 'schedule', 'students', 'payments']

/** Short Arabic labels for the bottom bar and the "more" sheet. */
export const mobileNavLabels: Record<string, string> = {
  dashboard: 'الرئيسية',
  schedule: 'الحضور',
  students: 'الطلاب',
  payments: 'التحصيل',
  notifications: 'الإشعارات',
  requests: 'الطلبات',
  members: 'دليل الأعضاء',
  teachers: 'المعلمات',
  'teacher-notes': 'ملاحظات المعلمات',
  circles: 'الحلقات',
  meet: 'تسجيلات الحلقات',
  users: 'الحسابات',
  system: 'النظام',
}

/**
 * The items shown in a phone bottom bar (only items the account may open, in the fixed order of `barIds`);
 * when one is missing the next permitted item takes its place so the bar stays full. Used by admin, supervisor and teacher.
 */
export function splitBottomBar<T extends { id: string }>(visible: T[], barIds: readonly string[]): { bar: T[]; more: T[] } {
  const bar = barIds.map((id) => visible.find((item) => item.id === id)).filter((item): item is T => Boolean(item))
  for (const item of visible) {
    if (bar.length >= barIds.length) break
    if (!bar.some((entry) => entry.id === item.id)) bar.push(item)
  }
  return { bar, more: visible.filter((item) => !bar.some((entry) => entry.id === item.id)) }
}

export const splitMobilePages = <T extends { id: Page }>(visible: T[]) => splitBottomBar(visible, BOTTOM_BAR_PAGES)

/** Badge text for "more": pending teacher requests plus unread notifications, "9+" past nine. */
export function badgeLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null
  return count > 9 ? '9+' : String(Math.floor(count))
}
