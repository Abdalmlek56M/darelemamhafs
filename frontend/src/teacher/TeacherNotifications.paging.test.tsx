// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TeacherNotifications from './TeacherNotifications'
import { teacherApi } from './teacherApi'
import { defaultMeta } from '../lib/pagination'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const props = { loading: false, error: null, canResolve: false, busy: false, onRefresh: vi.fn(), onRead: vi.fn(), onReadAll: vi.fn(), onResolve: vi.fn(), onAction: vi.fn() }
const empty = { data: { counts: { open: 0, unread: 0 }, notifications: [] }, meta: defaultMeta(0, 1, 25) }

describe('TeacherNotifications (UI-09)', () => {
  it('asks the server for the chosen category instead of filtering one page in the browser', async () => {
    const spy = vi.spyOn(teacherApi, 'notificationsPage').mockResolvedValue(empty as never)
    render(<TeacherNotifications {...props} />)
    await waitFor(() => expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'all', page: 1 })))
    fireEvent.click(screen.getByRole('button', { name: 'المدفوعات' }))
    expect(screen.getByRole('button', { name: 'المدفوعات', pressed: true })).toBeTruthy()
    await waitFor(() => expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'payment', page: 1 })))
  })
  it('a failed request shows the retry card, not "no notifications"', async () => {
    vi.spyOn(teacherApi, 'notificationsPage').mockRejectedValue(new Error('503'))
    render(<TeacherNotifications {...props} />)
    expect((await screen.findByRole('alert')).textContent).toContain('تعذر تحميل التنبيهات')
    expect(screen.queryByText(/لا توجد تنبيهات/)).toBeNull()
  })
})
