// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HomeLiveNow from '../home/HomeLiveNow'
import CircleRoomSettingsDialog from './CircleRoomSettingsDialog'
import LiveRoomsPanel from './LiveRoomsPanel'

const api = vi.hoisted(() => ({ staff: vi.fn(), home: vi.fn(), getSettings: vi.fn(), saveSettings: vi.fn() }))
vi.mock('./liveRoomsApi', () => ({ liveRoomsApi: api }))

afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('live rooms', () => {
  it('shows enter to someone allowed and a lock to anyone else, both marked live', async () => {
    api.home.mockResolvedValue({ rooms: [
      { title: 'حلقة الفجر', circleName: 'الفجر', participants: 4, canEnter: true, joinPath: '/room/abc' },
      { title: 'حلقة النور', circleName: 'النور', participants: 2, canEnter: false, joinPath: null },
    ] })
    await act(async () => { render(<HomeLiveNow />) })
    expect(screen.getAllByText('مباشر')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'دخول' }).getAttribute('href')).toBe('/room/abc')
    expect(screen.getByText('الدخول لأعضاء الحلقة')).toBeTruthy()
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('hides both the home live strip and staff panel when nothing is live', async () => {
    api.home.mockResolvedValue({ rooms: [] })
    api.staff.mockResolvedValue({ rooms: [] })
    await act(async () => { render(<><HomeLiveNow /><LiveRoomsPanel /></>) })
    expect(screen.queryByRole('region', { name: 'مباشر الآن' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'الغرف المباشرة الآن' })).toBeNull()
  })

  it('lists live rooms to staff with a join link', async () => {
    api.staff.mockResolvedValue({ rooms: [{ title: 'حلقة', circleId: 'c', circleName: 'الفجر', participants: 3, joinPath: '/room/x' }] })
    await act(async () => { render(<LiveRoomsPanel />) })
    expect(screen.getByRole('link', { name: 'انضمام' }).getAttribute('href')).toBe('/room/x')
    expect(screen.getByText(/3 متصل/)).toBeTruthy()
  })

  it('saves a circle room rules, with the home listing left to the administration', async () => {
    api.getSettings.mockResolvedValue({ roomMode: 'open', listedOnHome: false, canChangeListing: false })
    api.saveSettings.mockResolvedValue({})
    const onClose = vi.fn()
    await act(async () => { render(<CircleRoomSettingsDialog circleId="c" circleName="الفجر" onClose={onClose} onSaved={vi.fn()} />) })
    expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /في المواعيد فقط/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'حفظ' })) })
    expect(api.saveSettings).toHaveBeenCalledWith('c', { roomMode: 'scheduled', listedOnHome: false })
    expect(onClose).toHaveBeenCalled()
  })
})

describe('a failed live list is not "no rooms" (UI-29)', () => {
  it('shows the failure with a retry on the home page, and the rooms after one retry', async () => {
    api.home.mockRejectedValueOnce(new Error('503'))
    await act(async () => { render(<HomeLiveNow />) })
    expect(screen.getByRole('alert').textContent).toContain('تعذر تحميل الحلقات المباشرة')
    expect(screen.queryByText(/لا توجد حلقات مباشرة الآن/)).toBeNull()
    api.home.mockResolvedValueOnce({ rooms: [{ title: 'حلقة الفجر', circleName: 'الفجر', participants: 4, canEnter: true, joinPath: '/room/abc' }] })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'حاول تاني' })) })
    expect(screen.getByRole('link', { name: 'دخول' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
