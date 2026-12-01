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
  members: 'الأعضاء',
  teachers: 'المعلمات',
  'teacher-notes': 'ملاحظات المعلمات',
  circles: 'الحلقات',
  meet: 'التسجيل',
  users: 'الحسابات',
  system: 'النظام',
}

/**
 * The pages shown in the bottom bar (only pages the account may open, in the fixed order);
 * when one is missing the next permitted page takes its place so the bar stays full.
 */
export function splitMobilePages<T extends { id: Page }>(visible: T[]): { bar: T[]; more: T[] } {
  const bar = BOTTOM_BAR_PAGES.map((id) => visible.find((item) => item.id === id)).filter((item): item is T => Boolean(item))
  for (const item of visible) {
    if (bar.length >= BOTTOM_BAR_PAGES.length) break
    if (!bar.some((entry) => entry.id === item.id)) bar.push(item)
  }
  return { bar, more: visible.filter((item) => !bar.some((entry) => entry.id === item.id)) }
}

/** Badge text for "more": pending teacher requests plus unread notifications, "9+" past nine. */
export function badgeLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null
  return count > 9 ? '9+' : String(Math.floor(count))
}
