import { afterEach, describe, expect, it, vi } from 'vitest'
import * as apiClient from '../services/apiClient'
import { fetchAllPages } from './fetchAllPages'

afterEach(() => vi.restoreAllMocks())

const meta = (total: number, page: number) => ({ page, pageSize: 100, total, truncated: false })
const rows = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: from + i }))

describe('fetchAllPages', () => {
  it('returns item 101 and beyond (the old screen stopped at 100)', async () => {
    const spy = vi.spyOn(apiClient, 'requestPage')
      .mockResolvedValueOnce({ data: rows(1, 100), meta: meta(130, 1) })
      .mockResolvedValueOnce({ data: rows(101, 30), meta: meta(130, 2) })
    const result = await fetchAllPages<{ id: number }>((page, size) => `/api/x?page=${page}&pageSize=${size}`)
    expect(result.items).toHaveLength(130)
    expect(result.items[100]).toEqual({ id: 101 })
    expect(result.truncated).toBe(false)
    expect(spy).toHaveBeenCalledTimes(2)
  })
  it('says when the safety cap cut the list', async () => {
    vi.spyOn(apiClient, 'requestPage').mockResolvedValue({ data: rows(1, 100), meta: meta(1000, 1) })
    const result = await fetchAllPages<{ id: number }>((page) => `/p${page}`, 3)
    expect(result.items).toHaveLength(300)
    expect(result.truncated).toBe(true)
  })
  it('a failing page rejects (the screen shows the error, not a partial list)', async () => {
    vi.spyOn(apiClient, 'requestPage').mockRejectedValue(new Error('503'))
    await expect(fetchAllPages(() => '/x')).rejects.toThrow('503')
  })
})
