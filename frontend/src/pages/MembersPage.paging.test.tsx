// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MembersPage from './MembersPage'
import * as apiClient from '../services/apiClient'
import type { DarApplicationContext } from '../application/useDarApplication'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const ctx = { has: (code: string) => code === 'students.read', listVersions: { students: 0 }, openHistory: vi.fn() } as unknown as DarApplicationContext
const student = (n: number) => ({ id: `s${n}`, studentCode: `S-${n}`, fullName: `طالب رقم ${n}`, status: 'active', guardianName: null, guardianPhone: null, phone: null, circleNames: null })

describe('MembersPage (UI-04)', () => {
  it('shows student 101 and the honest total, across pages', async () => {
    vi.spyOn(apiClient, 'requestPage').mockImplementation(async (url: string) => {
      const page = Number(new URLSearchParams(url.split('?')[1]).get('page') ?? '1')
      const data = page === 1 ? Array.from({ length: 100 }, (_, i) => student(i + 1)) : [student(101)]
      return { data, meta: { page, pageSize: 100, total: 101, truncated: false } } as never
    })
    render(<MembersPage ctx={ctx} />)
    await waitFor(() => expect(screen.getByText('101 عضو')).toBeTruthy())
    fireEvent.change(screen.getByPlaceholderText(/ابحث/), { target: { value: 'طالب رقم 101' } })
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }))
    await waitFor(() => expect(screen.getAllByText('طالب رقم 101').length).toBeGreaterThan(0))
  })
  it('a failed request shows an error with retry, not "no results"', async () => {
    vi.spyOn(apiClient, 'requestPage').mockRejectedValue(new Error('503'))
    render(<MembersPage ctx={ctx} />)
    expect((await screen.findByRole('alert')).textContent).toContain('تعذر تحميل الأعضاء')
    expect(screen.queryByText('لا توجد نتائج مطابقة')).toBeNull()
  })
})
