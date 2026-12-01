import { useCallback, useEffect, useState } from 'react'
import { requestPage } from '../services/apiClient'
import { loadFailureMessage } from '../lib/loadStatus'

export type DashboardCounts = { total: number | null; error: string | null; reload: () => void }

/**
 * Student total for the home screen: asks for one row and reads the server's total, instead of
 * downloading the whole student list at sign-in. `total` stays null (screen shows a dash) until it is known.
 */
export default function useDashboardCounts(enabled: boolean): DashboardCounts {
  const [total, setTotal] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  useEffect(() => {
    if (!enabled) return
    let active = true
    setError(null)
    requestPage<unknown[]>('/api/students?page=1&pageSize=1', undefined, 1)
      .then((response) => { if (active) setTotal(response.meta.total) })
      .catch((failure: unknown) => { if (active) { setTotal(null); setError(loadFailureMessage(failure)) } })
    return () => { active = false }
  }, [enabled, attempt])
  return { total, error, reload }
}
