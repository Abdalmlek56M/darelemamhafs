// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import useProfitSummary from './useProfitSummary'
import * as apiClient from '../services/apiClient'

afterEach(() => vi.restoreAllMocks())

describe('useProfitSummary (UI-03)', () => {
  it('a failed request leaves data null and reports the error; retry loads it', async () => {
    const spy = vi.spyOn(apiClient, 'request').mockRejectedValueOnce(new Error('503'))
    const { result } = renderHook(() => useProfitSummary('2026-12', true))
    await waitFor(() => expect(result.current.error).toBe('503'))
    expect(result.current.data).toBeNull()
    expect(result.current.loading).toBe(false)
    spy.mockResolvedValueOnce({ month: '2026-12', dashboard: { net: 5 }, teachers: [], circles: [] } as never)
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.data?.dashboard.net).toBe(5))
    expect(result.current.error).toBeNull()
  })
  it('is loading (data null) while the request runs', () => {
    vi.spyOn(apiClient, 'request').mockReturnValue(new Promise(() => undefined))
    const { result } = renderHook(() => useProfitSummary('2026-12', true))
    expect(result.current.loading).toBe(true)
    expect(result.current.data).toBeNull()
  })
})
