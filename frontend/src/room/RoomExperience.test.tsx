// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import type { Track } from 'livekit-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolvePermissions, readRoomState, INITIAL_ROOM_STATE } from './live/roomState'
import PreJoinScreen from './prejoin/PreJoinScreen'
import { passedCheck } from './prejoin/devicePrefs'
import { readRoomPrefs } from './roomPrefs'
import RoomStatusScreen from './RoomStatusScreen'
import RoomParticipantRow from './RoomParticipantRow'
import { useRoomStage } from './useRoomStage'
import { HOST_POLL_MS, useHostParticipants } from './useHostParticipants'
import type { LiveParticipantTile } from './roomTypes'

const api = vi.hoisted(() => ({ listParticipants: vi.fn(), hostAction: vi.fn() }))
vi.mock('./roomApi', () => ({ roomApi: api }))

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); window.sessionStorage.clear(); vi.unstubAllGlobals() })

const person = (identity: string, patch: Partial<LiveParticipantTile> = {}) =>
  ({ identity, name: identity, screenTrack: null, ...patch }) as LiveParticipantTile

describe('pinning for everyone', () => {
  const tiles = [person('a'), person('b', { screenTrack: {} as Track }), person('c')]
  const stage = (pin?: Parameters<typeof useRoomStage>[3]) => renderHook(
    ({ roomPin }) => useRoomStage(tiles, false, 'abc', roomPin), { initialProps: { roomPin: pin } },
  )

  it('takes the stage for everyone, lets one viewer look elsewhere, and unpins to the grid', () => {
    const { result, rerender } = stage(null)
    rerender({ roomPin: { identity: 'c', kind: 'person' } })
    expect(result.current.mode).toBe('room')
    expect(result.current.roomPinTile?.identity).toBe('c')

    act(() => result.current.togglePin('a'))
    expect(result.current.mode).toBe('pinned')
    expect(result.current.roomPinTile?.identity).toBe('c')
    act(() => result.current.togglePin('a'))
    expect(result.current.mode).toBe('room')

    rerender({ roomPin: null })
    expect(result.current.mode).toBe('grid')
    expect(result.current.pinnedTile).toBeNull()
  })

  it('keeps a viewer’s own focus through a refresh until the host pins something else', () => {
    const first = stage({ identity: 'c', kind: 'person' })
    act(() => first.result.current.togglePin('a'))
    first.unmount()
    const { result, rerender } = stage(undefined)
    expect(result.current.mode).toBe('pinned')
    rerender({ roomPin: { identity: 'c', kind: 'person' } })
    expect(result.current.mode).toBe('pinned')
    rerender({ roomPin: { identity: 'b', kind: 'screen' } })
    expect(result.current.mode).toBe('room')
    expect(result.current.roomPinShowsScreen).toBe(true)
  })
})

describe('a board opened while someone is inside', () => {
  it('takes the stage even right after they came back', () => {
    window.localStorage.setItem('dar-room:v1:abc', JSON.stringify({ view: 'grid', savedAt: Date.now() }))
    const { result, rerender } = renderHook(
      ({ open }) => useRoomStage([person('a')], open, 'abc', null), { initialProps: { open: false } },
    )
    rerender({ open: true })
    expect(result.current.mode).toBe('whiteboard')
  })
})

describe('permissions', () => {
  const rules = { isChildren: false, allowStudentScreenshare: true }
  it('mirrors the server rules for guests and children circles', () => {
    const state = readRoomState({ board: { mode: 'everyone' }, grants: { g: { share: true, files: true } } })
    expect(resolvePermissions(state, { identity: 's', isHost: false }, rules)).toEqual({ draw: true, annotate: false, share: true, files: false })
    expect(resolvePermissions(INITIAL_ROOM_STATE, { identity: 'g', isHost: false, isGuest: true }, rules)).toMatchObject({ draw: false, share: false, files: false })
    expect(resolvePermissions(state, { identity: 'g', isHost: false, isGuest: true }, rules)).toMatchObject({ draw: false, share: true, files: false })
    expect(resolvePermissions(INITIAL_ROOM_STATE, { identity: 's', isHost: false }, { ...rules, isChildren: true }).share).toBe(false)
  })

  it('lets the host switch one permission for one person', () => {
    const onGrant = vi.fn()
    const actions = { allowSpeak: vi.fn(), mute: vi.fn(), remove: vi.fn(), ban: vi.fn() }
    render(<RoomParticipantRow tile={person('مريم', { isSpeaking: true, micEnabled: true })} onlyHostCanUnmute={false} actions={actions}
      grants={{ permissions: { draw: false, annotate: false, share: false, files: false }, locked: ['files'], onGrant }} />)
    expect(screen.getByRole('img', { name: 'يتحدث الآن' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /الصلاحيات/ }))
    expect(screen.queryByLabelText('مشاركة الملفات على السبورة')).toBeNull()
    fireEvent.click(screen.getByLabelText('الرسم على السبورة'))
    expect(onGrant).toHaveBeenCalledWith('draw', true)
  })
})

describe('device check before entering', () => {
  const media = () => {
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }) as unknown as MediaStream)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices: async () => [] } })
    return getUserMedia
  }

  it('never opens a device the room forbids', async () => {
    window.localStorage.setItem('dar-room:v1:abc', JSON.stringify({ micOn: true, cameraOn: true, savedAt: Date.now() }))
    const getUserMedia = media()
    await act(async () => { render(<PreJoinScreen inviteCode="abc" roomTitle="حلقة" micAllowed={false} cameraAllowed={false} onEnter={vi.fn()} />) })
    expect(getUserMedia).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: /الميكروفون: مغلق بقواعد الغرفة/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('joins directly when both devices are off, without prompting for permission', async () => {
    const getUserMedia = media()
    const onEnter = vi.fn()
    await act(async () => { render(<PreJoinScreen inviteCode="abc" roomTitle="حلقة النور" micAllowed cameraAllowed onEnter={onEnter} />) })
    fireEvent.click(screen.getByRole('button', { name: 'ادخل الغرفة' }))
    expect(onEnter).toHaveBeenCalledOnce()
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'حلقة النور' })).toBeTruthy()
    expect(passedCheck('abc')).toBe(true)
  })

  it('shows both denied devices and joins without trying to reopen them', async () => {
    const onEnter = vi.fn()
    media().mockRejectedValue(new DOMException('', 'NotAllowedError'))
    window.localStorage.setItem('dar-room:v1:abc', JSON.stringify({ micOn: true, cameraOn: true, savedAt: Date.now() }))
    await act(async () => { render(<PreJoinScreen inviteCode="abc" roomTitle="حلقة" micAllowed cameraAllowed onEnter={onEnter} />) })
    expect(screen.getByRole('alert').textContent).toContain('الكاميرا')
    expect(screen.getByRole('alert').textContent).toContain('الميكروفون')
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()
    expect(screen.queryByRole('meter')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'ادخل الغرفة' }))
    expect(onEnter).toHaveBeenCalledOnce()
    expect(readRoomPrefs('abc')).toMatchObject({ micOn: false, cameraOn: false })
  })

  it('shows what will be on and asks to confirm, then remembers it', async () => {
    const getUserMedia = media()
    const onEnter = vi.fn()
    await act(async () => { render(<PreJoinScreen inviteCode="abc" roomTitle="حلقة" micAllowed cameraAllowed onEnter={onEnter} />) })
    expect(getUserMedia).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /الميكروفون: مغلق/ })) })
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true })

    fireEvent.click(screen.getByRole('button', { name: 'ادخل الغرفة' }))
    expect(onEnter).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog').textContent).toContain('الميكروفون مفتوح')
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الدخول' }))
    expect(onEnter).toHaveBeenCalled()
    expect(readRoomPrefs('abc')).toMatchObject({ micOn: true, cameraOn: false })
    expect(passedCheck('abc')).toBe(true)
  })
})

describe('moving to another device', () => {
  it('says so clearly and offers to continue here', () => {
    const onContinueHere = vi.fn()
    render(<RoomStatusScreen status={{ kind: 'moved' }} onContinueHere={onContinueHere} />)
    expect(screen.getByRole('heading', { name: 'انتقل الاجتماع إلى جهاز آخر' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'المتابعة هنا' }))
    expect(onContinueHere).toHaveBeenCalled()
  })
})

describe('accepting someone waiting', () => {
  it('shows the decision on the first press, even if an older answer arrives late', async () => {
    const waiting = { userId: 'w', displayName: 'مريم', admissionStatus: 'pending', isWaiting: true }
    let late: (value: unknown) => void = () => undefined
    api.listParticipants
      .mockResolvedValueOnce({ participants: [waiting] })
      .mockReturnValueOnce(new Promise((resolve) => { late = resolve }))
      .mockResolvedValue({ participants: [{ ...waiting, admissionStatus: 'admitted', isWaiting: false }] })
    api.hostAction.mockResolvedValue({ ok: true })
    vi.useFakeTimers()
    const mute = vi.fn()
    const { result } = renderHook(() => useHostParticipants('abc', true, mute))
    await act(async () => {})
    // A periodic read is on its way when the host presses.
    act(() => { vi.advanceTimersByTime(HOST_POLL_MS) })
    await act(async () => { result.current.moderate('admit', 'w') })
    await act(async () => { late({ participants: [waiting] }) })
    expect(result.current.participants[0].admissionStatus).toBe('admitted')
    expect(api.hostAction).toHaveBeenCalledTimes(1)
  })
})
