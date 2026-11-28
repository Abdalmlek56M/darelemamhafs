// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/userMessages'
import GuestNameScreen from './GuestNameScreen'
import RoomAccessSettings from './RoomAccessSettings'
import RoomParticipantRow from './RoomParticipantRow'
import { guestApi } from './guestApi'
import { guestKey } from './guestKey'
import { roomApi } from './roomApi'
import { buildTile } from './roomHelpers'
import { isGuestParticipant } from './roomPermissions'
import { useRoomAccess } from './useRoomAccess'
import type { LiveKitRoomInfo, LiveParticipantTile } from './roomTypes'

vi.mock('./roomApi', () => ({ roomApi: { getMeta: vi.fn(), requestToken: vi.fn(), attendanceEvent: vi.fn() } }))
vi.mock('./guestApi', () => ({ guestApi: { getMeta: vi.fn(), join: vi.fn(), requestToken: vi.fn(), attendanceEvent: vi.fn() } }))

const room = {
  inviteCode: 'abc', title: 'ZZ-TEST', status: 'open', accessMode: 'public', guestAccess: true,
  waitingRoomEnabled: true, allowStudentScreenshare: false,
} as LiveKitRoomInfo
const meta = (known: boolean) => ({ enabled: true, known, room, role: 'participant' as const, admissionStatus: 'pending' as const, mutedByHost: false })
const pending = { admitted: false, admissionStatus: 'pending' as const, role: 'participant' as const, room }
const signedOut = () => new ApiError('انتهت جلستك.', 401, 'unauthorized')

beforeEach(() => {
  window.localStorage.clear()
  vi.resetAllMocks()
  vi.mocked(roomApi.getMeta).mockRejectedValue(signedOut())
  vi.mocked(guestApi.requestToken).mockResolvedValue(pending)
})
afterEach(cleanup)

describe('entering a room without an account', () => {
  it('asks for a name, then waits with the new key', async () => {
    vi.mocked(guestApi.getMeta).mockResolvedValue(meta(false))
    vi.mocked(guestApi.join).mockResolvedValue({ guestKey: 'K1' })
    const { result } = renderHook(() => useRoomAccess('abc'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.guestEntry?.title).toBe('ZZ-TEST')
    expect(guestApi.requestToken).not.toHaveBeenCalled()

    await act(() => result.current.joinAsGuest('منى'))

    expect(guestApi.join).toHaveBeenCalledWith('abc', 'منى')
    expect(guestApi.requestToken).toHaveBeenCalledWith('abc', 'K1')
    expect(guestKey.read('abc')).toBe('K1')
    expect(result.current.guestEntry).toBeNull()
    expect(result.current.admissionStatus).toBe('pending')
    await act(() => result.current.attendance('join'))
    expect(guestApi.attendanceEvent).toHaveBeenCalledWith('abc', 'K1', 'join')
    expect(roomApi.attendanceEvent).not.toHaveBeenCalled()
  })

  it('keeps the same seat after a refresh', async () => {
    guestKey.save('abc', 'K1')
    vi.mocked(guestApi.getMeta).mockResolvedValue(meta(true))
    const { result } = renderHook(() => useRoomAccess('abc'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.guestEntry).toBeNull()
    expect(guestApi.requestToken).toHaveBeenCalledWith('abc', 'K1')
  })

  it('asks again when the stored key names no seat', async () => {
    guestKey.save('abc', 'old')
    vi.mocked(guestApi.getMeta).mockResolvedValue(meta(false))
    const { result } = renderHook(() => useRoomAccess('abc'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.guestEntry).not.toBeNull()
  })

  it('shows why a request was refused and lets the guest retry', async () => {
    const onJoin = vi.fn().mockRejectedValue(new ApiError('لا يمكنك دخول هذه الغرفة.', 403, 'forbidden'))
    render(<GuestNameScreen inviteCode="abc" roomTitle="ZZ-TEST" onJoin={onJoin} />)
    const send = screen.getByRole('button', { name: 'طلب الدخول' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('اسمك'), { target: { value: '  منى ' } })
    fireEvent.click(send)
    expect((await screen.findByRole('alert')).textContent).toBe('لا يمكنك دخول هذه الغرفة.')
    expect(onJoin).toHaveBeenCalledWith('منى')
    expect((screen.getByRole('button', { name: 'طلب الدخول' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('guest marks and settings', () => {
  const participant = (metadata: string) => ({ identity: 'g', name: 'منى', metadata, getTrackPublication: () => undefined })

  it('trusts only the server-written metadata and labels the guest', () => {
    expect(isGuestParticipant(participant('{"role":"participant","guest":true}'))).toBe(true)
    expect(isGuestParticipant(participant('{"role":"participant"}'))).toBe(false)
    expect(isGuestParticipant(participant('broken'))).toBe(false)
    const tile = buildTile(participant('{"role":"participant","guest":true}') as never, false) as LiveParticipantTile
    render(<RoomParticipantRow tile={tile} onlyHostCanUnmute={false} />)
    expect(screen.getByText('ضيف')).toBeTruthy()
  })

  it('opens and closes the room to guests from one choice', () => {
    const update = vi.fn()
    render(<RoomAccessSettings room={{ ...room, guestAccess: false, accessMode: 'private' }} onUpdateAccess={update} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'guest' } })
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ accessMode: 'public', guestAccess: true }))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'public' } })
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ accessMode: 'public', guestAccess: false }))
  })
})
