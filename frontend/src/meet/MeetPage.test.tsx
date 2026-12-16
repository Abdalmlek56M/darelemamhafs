// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { DarApplicationContext } from '../application/useDarApplication'
import MeetPage from './MeetPage'

const api = vi.hoisted(() => ({ botActive: vi.fn(), alerts: vi.fn(), status: vi.fn(), settings: vi.fn(), circles: vi.fn(), events: vi.fn(), recordings: vi.fn(), sessions: vi.fn() }))
vi.mock('./meetApi', () => ({ meetApi: api }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

function open(canViewMedia: boolean) {
  api.status.mockResolvedValue({ connected: false, missingPrerequisites: [] })
  api.alerts.mockResolvedValue({ alerts: [] })
  api.botActive.mockResolvedValue({ active: false })
  api.settings.mockResolvedValue({ recordingEnabled: false })
  api.circles.mockResolvedValue({ circles: [], scoped: false })
  api.events.mockResolvedValue({ items: [], total: 0 })
  api.recordings.mockResolvedValue({ recordings: [] })
  api.sessions.mockResolvedValue({ sessions: [] })
  const ctx = { has: (code: string) => code === 'meet.media.view' && canViewMedia, setToast: vi.fn() } as unknown as DarApplicationContext
  render(<MeetPage ctx={ctx} />)
}

describe('Meet navigation', () => {
  it('opens the calendar for a user without media access, then explains the restriction without a media request', async () => {
    open(false)
    await screen.findAllByText('لا توجد أحداث في هذا النطاق')
    expect(screen.queryByText(/صفحة 1 من/)).toBeNull()
    const events = screen.getByRole('tab', { selected: true, name: 'أحداث التقويم' })
    fireEvent.keyDown(events, { key: 'ArrowRight' })
    expect(screen.getByText('لا تملك صلاحية المشاهدة')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('tab', { selected: true, name: 'التسجيلات' }))
    expect(api.recordings).not.toHaveBeenCalled()
  })

  it('opens recordings first for an authorized viewer and moves to scope with End', async () => {
    open(true)
    await screen.findByText('لا توجد تسجيلات بعد')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'التسجيلات' }), { key: 'End' })
    expect(screen.getByRole('tabpanel', { name: /نطاق التسجيل/ })).toBeTruthy()
  })
})
