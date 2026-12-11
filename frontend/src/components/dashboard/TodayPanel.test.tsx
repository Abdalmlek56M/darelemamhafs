// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TodayPanel from './TodayPanel'

const props = { name: 'منى', has: () => true, pendingRequests: 2, unreadNotifications: 0, runningSessions: 0, balance: 0 }

afterEach(cleanup)

describe('TodayPanel', () => {
  it('greets by name and opens the page a waiting item points to', () => {
    const onOpen = vi.fn()
    render(<TodayPanel {...props} onOpen={onOpen} />)
    expect(screen.getByRole('heading', { name: /منى/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /راجع الطلبات/ }))
    expect(onOpen).toHaveBeenCalledWith('requests')
  })
  it('shows only the quick actions the account may use and runs add-student', () => {
    const onAdd = vi.fn()
    render(<TodayPanel {...props} has={(code) => code === 'students.create' || code === 'circles.read'} onOpen={vi.fn()} onAddStudent={onAdd} />)
    expect(screen.queryByRole('button', { name: 'التحصيل' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'إضافة طالب' }))
    expect(onAdd).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'الحلقات' })).toBeTruthy()
  })
})
