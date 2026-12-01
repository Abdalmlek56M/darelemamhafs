// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PaymentsPage from './PaymentsPage'
import * as apiClient from '../services/apiClient'
import type { DarApplicationContext } from '../application/useDarApplication'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function ctxWith(codes: string[]): DarApplicationContext {
  return {
    has: (code: string) => codes.includes(code), currentMonthValue: '2026-12', setToast: vi.fn(), setCurrentMonthValue: vi.fn(),
    listVersions: { collections: 0 }, profitState: { error: null, reload: vi.fn() }, serverProfit: null,
    circles: [], advertisingExpenses: [], operatingExpenses: [], reports: [],
    adExpenseForm: { circleId: '', platform: '', startDate: '', daysCount: '', dailyCost: '', note: '' },
    operatingExpenseForm: { expenseDate: '', category: '', description: '', amount: '', circleId: '', note: '' },
    loadStatus: { advertisingExpenses: {}, operatingExpenses: {}, reports: {} },
  } as unknown as DarApplicationContext
}

describe('payments page has one job per tab (11.3)', () => {
  it('finance readers get four tabs and see only the active section', () => {
    vi.spyOn(apiClient, 'requestPage').mockReturnValue(new Promise(() => undefined))
    render(<PaymentsPage ctx={ctxWith(['finance.read', 'finance.create'])} />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['التحصيل', 'الإعلانات', 'المصروفات', 'التقارير'])
    expect(screen.queryAllByText('إعلانات كل حلقة')).toHaveLength(0)
    fireEvent.click(screen.getByRole('tab', { name: 'التقارير' }))
    expect(screen.getByRole('button', { name: /حفظ تقرير التحصيل/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'الإعلانات' }))
    expect(screen.getAllByText('إعلانات كل حلقة').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /حفظ تقرير التحصيل/ })).toBeNull()
  })
  it('without finance.read there is no reports tab', () => {
    vi.spyOn(apiClient, 'requestPage').mockReturnValue(new Promise(() => undefined))
    render(<PaymentsPage ctx={ctxWith(['finance.create'])} />)
    expect(screen.queryByRole('tab', { name: 'التقارير' })).toBeNull()
  })
})
