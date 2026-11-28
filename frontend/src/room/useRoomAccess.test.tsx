// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/userMessages'
import { roomApi } from './roomApi'
import RoomStatusScreen from './RoomStatusScreen'
import type { RoomMetaResponse, RoomTokenResponse } from './roomTypes'
import { useRoomAccess, WAITING_POLL_MS } from './useRoomAccess'

vi.mock('./roomApi', () => ({ roomApi: { getMeta: vi.fn(), requestToken: vi.fn() } }))

const room = { title: 'حلقة', status: 'open' } as RoomTokenResponse['room']
const meta = (admissionStatus: RoomMetaResponse['admissionStatus']) =>
  ({ enabled: true, room, role: 'participant', admissionStatus, mutedByHost: false }) as RoomMetaResponse
const answer = (admissionStatus: RoomTokenResponse['admissionStatus'], removed = false): RoomTokenResponse => ({
  admitted: admissionStatus === 'admitted', admissionStatus, removed, role: 'participant', room,
  ...(admissionStatus === 'admitted' ? { token: 'jwt', url: 'wss://lk.test' } : {}),
})

const getMeta = vi.mocked(roomApi.getMeta)
const requestToken = vi.mocked(roomApi.requestToken)

async function boot(first: RoomTokenResponse) {
  getMeta.mockResolvedValue(meta(first.admissionStatus))
  requestToken.mockResolvedValue(first)
  const hook = renderHook(() => useRoomAccess('abc'))
  await act(async () => { await vi.advanceTimersByTimeAsync(0) })
  return hook
}

const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(WAITING_POLL_MS) })

beforeEach(() => { vi.useFakeTimers(); vi.resetAllMocks() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('useRoomAccess', () => {
  it.each(['pending', 'denied'] as const)('keeps asking while %s and enters once the host admits', async (status) => {
    const { result } = await boot(answer(status))
    expect(result.current.token).toBeNull()
    expect(result.current.exit).toBeNull()

    requestToken.mockResolvedValue(answer('admitted'))
    await tick()
    expect(result.current.token).toBe('jwt')
  })

  it('shows the banned exit and stops asking', async () => {
    const { result } = await boot(answer('banned'))
    expect(result.current.exit).toEqual({ kind: 'banned' })
    const calls = requestToken.mock.calls.length
    await tick()
    expect(requestToken).toHaveBeenCalledTimes(calls)
  })

  it.each([['pending', 'removed'], ['banned', 'banned']] as const)(
    'after a disconnect with status %s shows "%s" without sending a join request',
    async (status, kind) => {
      const { result } = await boot(answer('admitted'))
      getMeta.mockResolvedValue(meta(status))
      requestToken.mockClear()

      await act(async () => { await result.current.handleRemoved() })
      await tick()

      expect(result.current.exit).toEqual({ kind })
      expect(result.current.token).toBeNull()
      expect(requestToken).not.toHaveBeenCalled()
    },
  )

  it('asks to return only when the removed user chooses to, then waits for the host', async () => {
    const { result } = await boot(answer('admitted'))
    getMeta.mockResolvedValue(meta('pending'))
    await act(async () => { await result.current.handleRemoved() })

    requestToken.mockResolvedValue(answer('pending', true))
    await act(async () => { result.current.requestReturn() })
    expect(result.current.exit).toBeNull()
    expect(result.current.removed).toBe(true)
    expect(result.current.token).toBeNull()
  })

  it('shows "ended" when the meeting closes while waiting', async () => {
    const { result } = await boot(answer('pending'))
    requestToken.mockRejectedValue(new ApiError('تم إنهاء هذا الاجتماع.', 409, 'conflict'))
    await tick()
    expect(result.current.exit?.kind).toBe('ended')
  })
})

describe('RoomStatusScreen', () => {
  it.each([
    [{ kind: 'removed' } as const, 'تمت إزالتك من الاجتماع'],
    [{ kind: 'banned' } as const, 'تم حظرك'],
    [{ kind: 'ended', message: 'تم' } as const, 'انتهى الاجتماع'],
  ])('titles %o correctly', (status, title) => {
    render(<RoomStatusScreen status={status} />)
    expect(screen.getByRole('heading').textContent).toBe(title)
  })

  it('offers a return request only to removed users', () => {
    const onRequestReturn = vi.fn()
    const { rerender } = render(<RoomStatusScreen status={{ kind: 'removed' }} onRequestReturn={onRequestReturn} />)
    fireEvent.click(screen.getByRole('button', { name: 'طلب العودة' }))
    expect(onRequestReturn).toHaveBeenCalled()
    rerender(<RoomStatusScreen status={{ kind: 'banned' }} onRequestReturn={onRequestReturn} />)
    expect(screen.queryByRole('button', { name: 'طلب العودة' })).toBeNull()
  })
})
