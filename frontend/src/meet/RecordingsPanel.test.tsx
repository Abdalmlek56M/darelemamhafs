// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import RecordingsPanel from './components/RecordingsPanel'

const api = vi.hoisted(() => ({ sessions: vi.fn(), recordings: vi.fn(), recordingDetail: vi.fn() }))
vi.mock('./meetApi', () => ({ meetApi: api }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('recording library', () => {
  it('opens a selected recording and exposes only the selected file for download', async () => {
    const recording = { id: '1', title: 'حلقة النور', status: 'ready', fileCount: 2, startedAt: '2026-10-10T10:00:00Z' }
    api.recordings.mockResolvedValue({ recordings: [recording] })
    api.sessions.mockResolvedValue({ sessions: [] })
    api.recordingDetail.mockResolvedValue({ recording, files: [
      { id: 'f1', label: 'الصوت', kind: 'audio', stream: '/demo1' },
      { id: 'f2', label: 'الشاشة', kind: 'screen', stream: '/demo2' },
    ] })
    render(<RecordingsPanel canView />)
    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل' }))
    const link = await screen.findByRole('link', { name: 'تحميل الملف' })
    expect(link.getAttribute('href')).toBe('/demo1?download=true')
    fireEvent.click(screen.getByRole('tab', { name: /الشاشة/ }))
    expect(screen.getByRole('link', { name: 'تحميل الملف' }).getAttribute('href')).toBe('/demo2?download=true')
  })

  it('never requests media or displays technical permissions without access', async () => {
    await act(async () => { render(<RecordingsPanel canView={false} />) })
    expect(api.recordings).not.toHaveBeenCalled()
    expect(api.sessions).not.toHaveBeenCalled()
    expect(screen.queryByText(/meet.media/)).toBeNull()
  })

  it('keeps a loading failure distinct from an empty library and allows retry', async () => {
    api.recordings.mockRejectedValueOnce(new Error('فشل التحميل')).mockResolvedValue({ recordings: [] })
    api.sessions.mockResolvedValue({ sessions: [] })
    render(<RecordingsPanel canView />)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('لا توجد تسجيلات بعد')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /تحديث/ }))
    expect(await screen.findByText('لا توجد تسجيلات بعد')).toBeTruthy()
  })

  it('clears a filter that returned no results', async () => {
    api.recordings.mockResolvedValue({ recordings: [{ id: '1', title: 'حلقة النور', startedAt: '2026-10-10T10:00:00Z' }] })
    api.sessions.mockResolvedValue({ sessions: [] })
    render(<RecordingsPanel canView />)
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'الفجر' } })
    fireEvent.click(screen.getByRole('button', { name: /مسح/ }))
    expect(screen.getByText('حلقة النور')).toBeTruthy()
  })
})
