// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import TeacherNav from './TeacherNav'

const noop = () => undefined

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('TeacherNav has no disabled tabs (12.1)', () => {
  it('provides direct access to the schedule with calendar permission', () => {
    const onNavigate = vi.fn()
    render(<TeacherNav page="home" unread={0} canTeacher canCalendar canRequests activeSessionId={null} onNavigate={onNavigate} onOpenRoster={noop} />)
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['اليوم', 'الجدول', 'التنبيهات', 'الطلبات', 'حسابي'])
    fireEvent.click(screen.getByRole('button', { name: 'الجدول' }))
    expect(onNavigate).toHaveBeenCalledWith('calendar')
    expect(document.querySelector('[disabled]')).toBeNull()
  })

  it('while a circle is running "الحلقة" and "الحضور" appear and work', () => {
    const onNavigate = vi.fn()
    const onOpenRoster = vi.fn()
    render(<TeacherNav page="home" unread={0} canTeacher canRequests={false} activeSessionId="sess-1" onNavigate={onNavigate} onOpenRoster={onOpenRoster} />)
    fireEvent.click(screen.getByRole('button', { name: /الحلقة/ }))
    fireEvent.click(screen.getByRole('button', { name: /^الحضور$/ }))
    expect(onNavigate).toHaveBeenCalledWith('live')
    expect(onOpenRoster).toHaveBeenCalledWith('sess-1')
  })

  it('shows the unread number on notifications', () => {
    render(<TeacherNav page="home" unread={3} canTeacher canRequests={false} activeSessionId={null} onNavigate={noop} onOpenRoster={noop} />)
    expect(screen.getByRole('button', { name: /التنبيهات/ }).textContent).toContain('3')
    expect(screen.queryByText('الجدول')).toBeNull()
  })
})
