import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.fn()
vi.mock('./apiClient', () => ({ request: (...args: unknown[]) => requestMock(...args) }))

import { apiGet, fillPath, queryString } from './typedApi'

describe('typedApi', () => {
  beforeEach(() => requestMock.mockReset())

  it('fills and encodes path parameters', () => {
    expect(fillPath('/api/v1/students/{id}', { id: 'a b/c' })).toBe('/api/v1/students/a%20b%2Fc')
    expect(fillPath('/api/v1/auth/me')).toBe('/api/v1/auth/me')
  })

  it('refuses a missing path parameter instead of sending a broken URL', () => {
    expect(() => fillPath('/api/v1/students/{id}', {})).toThrow(/id/)
    expect(() => fillPath('/api/v1/students/{id}', { id: '' })).toThrow(/id/)
  })

  it('builds a query string from defined values only', () => {
    expect(queryString({ search: 'علي', page: 2, status: undefined, empty: null })).toBe('?search=%D8%B9%D9%84%D9%8A&page=2')
    expect(queryString()).toBe('')
  })

  it('sends a typed GET through the shared request pipeline', async () => {
    requestMock.mockResolvedValue({ id: '1', username: 'u', displayName: 'اسم', email: null, permissionCodes: ['teacher.portal'], teacherId: null })
    const me = await apiGet('/api/v1/auth/me')
    expect(requestMock).toHaveBeenCalledWith('/api/v1/auth/me')
    // The response type comes from the contract: these reads compile only because the fields exist.
    expect(me.permissionCodes[0]).toBe('teacher.portal')
    expect(me.displayName).toBe('اسم')
  })

  it('passes path and query parameters of a documented route', async () => {
    requestMock.mockResolvedValue({})
    await apiGet('/api/v1/students/{id}', { path: { id: '7' } })
    await apiGet('/api/v1/students', { query: { search: 'x', page: 2 } })
    expect(requestMock).toHaveBeenNthCalledWith(1, '/api/v1/students/7')
    expect(requestMock).toHaveBeenNthCalledWith(2, '/api/v1/students?search=x&page=2')
  })

  it('reads wave 1 routes with numbers typed as numbers', async () => {
    requestMock.mockResolvedValue({ month: '2026-01', dashboard: { net: 144.75 }, teachers: [], circles: [] })
    const profit = await apiGet('/api/summary/profit', { query: { month: '2026-01' } })
    expect(requestMock).toHaveBeenCalledWith('/api/summary/profit?month=2026-01')
    const net: number = profit.dashboard.net
    expect(net).toBe(144.75)
    await apiGet('/api/finance-entry-options', { query: { month: '2026-01', page: 1 } })
    expect(requestMock).toHaveBeenLastCalledWith('/api/finance-entry-options?month=2026-01&page=1')
  })

  it('rejects wrong paths and fields at compile time', () => {
    const never = () => {
      // @ts-expect-error not a documented route
      void apiGet('/api/v1/does-not-exist')
      // @ts-expect-error the contract has no such query parameter
      void apiGet('/api/v1/students', { query: { nope: 1 } })
      // @ts-expect-error the response has permissionCodes, not permissions
      void apiGet('/api/v1/auth/me').then((me) => me.permissions)
    }
    expect(typeof never).toBe('function')
  })
})
