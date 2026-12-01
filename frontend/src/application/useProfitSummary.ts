import { useCallback, useEffect, useState } from 'react'
import { request } from '../services/apiClient'
import { loadFailureMessage } from '../lib/loadStatus'

export type ProfitDashboardSummary = {
  billed: number
  collected: number
  balance: number
  advertising: number
  teacherPay: number
  otherExpenses: number
  net: number
  withoutChargeCount: number
  unmarkedPastSessions: number
}

export type ProfitTeacherSummary = {
  teacherId: string
  teacherName: string
  sessions: number
  hours: number
  payable: number
  avgHourlyRate: number
}

export type ProfitCircleSummary = {
  circleId: string
  circleName: string
  billed: number
  collected: number
  advertising: number
  teacherPay: number
  linkedExpenses: number
  uncharged: number
  net: number
}

export type ProfitSummary = {
  month: string
  dashboard: ProfitDashboardSummary
  teachers: ProfitTeacherSummary[]
  circles: ProfitCircleSummary[]
}

export type ProfitSummaryState = { data: ProfitSummary | null; loading: boolean; error: string | null; reload: () => void }

/**
 * FINAL 0.3: the dashboard and profit reports read the server calculation.
 * `data` stays null while loading or after a failure: screens must show the loading or error
 * state then, never zeros (UI-03).
 */
export default function useProfitSummary(month: string, enabled: boolean): ProfitSummaryState {
  const [data, setData] = useState<ProfitSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  useEffect(() => {
    if (!enabled) { setData(null); setLoading(false); setError(null); return }
    let active = true
    setData(null); setLoading(true); setError(null)
    request<ProfitSummary>(`/api/summary/profit?month=${encodeURIComponent(month)}`)
      .then((value) => { if (active) { setData(value); setLoading(false) } })
      .catch((failure: unknown) => { if (active) { setError(loadFailureMessage(failure)); setLoading(false) } })
    return () => { active = false }
  }, [month, enabled, attempt])
  return { data, loading, error, reload }
}
