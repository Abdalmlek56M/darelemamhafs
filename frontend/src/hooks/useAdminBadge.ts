import { useEffect, useState } from 'react'
import { requestPage } from '../services/apiClient'
import type { AdminNotificationsResponse } from '../system/types'

export type AdminBadgeCounts = { requests: number; notifications: number; status: 'checking' | 'ready' | 'unavailable' }

/**
 * Numbers for the badge on "more": pending teacher requests (needs attendance.edit) and unread
 * notifications (needs dashboard.read). Reads one row per list, so it stays cheap. A failure
 * counts as zero: the badge is a hint, the pages themselves show real errors.
 */
export function useAdminBadge(has: (code: string) => boolean, enabled: boolean, refreshKey: string): AdminBadgeCounts {
  const [counts, setCounts] = useState<AdminBadgeCounts>({ requests: 0, notifications: 0, status: 'checking' })
  const canRequests = has('attendance.edit')
  const canNotifications = has('dashboard.read')
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    setCounts({ requests: 0, notifications: 0, status: 'checking' })
    const pendingRequests = canRequests
      ? requestPage<unknown>('/api/admin/requests?status=pending&page=1&pageSize=1', undefined, 1).then((r) => r.meta.total).catch(() => null)
      : Promise.resolve(0)
    const unread = canNotifications
      ? requestPage<AdminNotificationsResponse>('/api/admin/notifications?status=open&page=1&pageSize=1', undefined, 1).then((r) => r.data.counts?.unread ?? 0).catch(() => null)
      : Promise.resolve(0)
    void Promise.all([pendingRequests, unread]).then(([requests, notifications]) => { if (!cancelled) setCounts({ requests: requests ?? 0, notifications: notifications ?? 0, status: requests === null || notifications === null ? 'unavailable' : 'ready' }) })
    return () => { cancelled = true }
  }, [enabled, canRequests, canNotifications, refreshKey])
  return counts
}
