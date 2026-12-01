import { knownPermissionNames } from './permissions'

export type ScopeMode = 'all' | 'specific'

/** Permissions that still open every circle and room for an account, even when a scope is set. */
export const scopeOverridingPermissions = ['circles.edit', 'attendance.edit', 'meet.manage', 'users.manage'] as const

export const scopeMode = (circleIds: string[], teacherIds: string[]): ScopeMode =>
  circleIds.length + teacherIds.length > 0 ? 'specific' : 'all'

const countLabel = (count: number, one: string, two: string, many: string) =>
  count === 1 ? `1 ${one}` : count === 2 ? two : `${count} ${many}`

export const scopeSummary = (mode: ScopeMode, circleCount: number, teacherCount: number): string => {
  if (mode === 'all') return 'كل الحلقات والمعلمات'
  if (circleCount + teacherCount === 0) return 'لم تختر شيئًا بعد'
  const parts: string[] = []
  if (circleCount > 0) parts.push(countLabel(circleCount, 'حلقة', 'حلقتان', 'حلقات'))
  if (teacherCount > 0) parts.push(countLabel(teacherCount, 'معلمة', 'معلمتان', 'معلمات'))
  return parts.join(' و ')
}

/** "Specific" with nothing picked would silently mean "all": block it. */
export const scopeError = (mode: ScopeMode, circleCount: number, teacherCount: number): string | null =>
  mode === 'specific' && circleCount + teacherCount === 0 ? 'اختر حلقة أو معلمة على الأقل، أو اختر «الكل».' : null

export const overridingPermissionNames = (codes: string[]): string[] =>
  scopeOverridingPermissions.filter((code) => codes.includes(code)).map((code) => knownPermissionNames[code] ?? code)

export const filterByName = <T>(items: T[], nameOf: (item: T) => string, query: string): T[] => {
  const needle = query.trim().toLowerCase()
  return needle ? items.filter((item) => nameOf(item).toLowerCase().includes(needle)) : items
}
