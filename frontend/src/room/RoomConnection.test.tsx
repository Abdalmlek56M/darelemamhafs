// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DisconnectReason, RoomEvent } from 'livekit-client'

type Listener = (...args: unknown[]) => void
const mock = vi.hoisted(() => ({
  listeners: new Map<string, Listener[]>(),
  connect: vi.fn(async () => undefined),
  setMic: vi.fn(async (_on: boolean) => undefined),
}))

vi.mock('livekit-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('livekit-client')>()
  const person = (identity: string, role: string) => ({
    identity, name: identity, metadata: JSON.stringify({ role }), getTrackPublication: () => undefined,
  })
  class MockRoom {
    state = actual.ConnectionState.Connected
    remoteParticipants = new Map([['h-1', person('h-1', 'host')]])
    localParticipant = {
      ...person('u-student', 'participant'),
      setMicrophoneEnabled: mock.setMic,
      setCameraEnabled: async () => undefined,
      publishData: async () => undefined,
    }
    canPlaybackAudio = true
    on(event: string, fn: Listener) { mock.listeners.set(event, [...(mock.listeners.get(event) ?? []), fn]); return this }
    off() { return this }
    connect = mock.connect
    disconnect = async () => undefined
  }
  return { ...actual, Room: MockRoom }
})

vi.mock('./roomApi', () => ({ roomApi: { attendanceEvent: vi.fn(async () => ({ ok: true })) } }))

import { useLiveKitRoom } from './useLiveKitRoom'
import RoomConnectionBanner from './RoomConnectionBanner'
import { roomApi } from './roomApi'
import { saveRoomPrefs } from './roomPrefs'

const options = {
  inviteCode: 'abc', url: 'wss://example.test', token: 'tok', role: 'participant' as const,
  onlyHostCanUnmute: false, allowStudentScreenshare: false, isChildren: false, mutedByHost: false,
  onRoomEnded: vi.fn(), onRemoved: vi.fn(),
}
const emit = (event: string, ...args: unknown[]) => { for (const fn of mock.listeners.get(event) ?? []) fn(...args) }
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => {
  window.localStorage.clear()
  mock.listeners.clear()
  mock.connect.mockReset().mockResolvedValue(undefined)
  mock.setMic.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('participant list and connection state', () => {
  it('lists everyone while a device permission prompt is still unanswered', async () => {
    saveRoomPrefs('abc', { micOn: true })
    mock.setMic.mockImplementation((on: boolean) => (on ? new Promise<undefined>(() => {}) : Promise.resolve(undefined)))
    const { result } = renderHook(() => useLiveKitRoom(options))
    await settle()

    expect(mock.setMic).toHaveBeenCalledWith(true)
    expect(result.current.tiles.map((t) => t.identity)).toEqual(['u-student', 'h-1'])
    expect(result.current.link).toBe('online')
    expect(roomApi.attendanceEvent).toHaveBeenCalledWith('abc', 'join')
  })

  it('follows a reconnect and refreshes the list afterwards', async () => {
    const { result } = renderHook(() => useLiveKitRoom(options))
    await settle()
    act(() => emit(RoomEvent.Reconnecting))
    expect(result.current.link).toBe('reconnecting')
    act(() => emit(RoomEvent.Reconnected))
    expect(result.current.link).toBe('online')
    expect(result.current.tiles).toHaveLength(2)
  })

  it.each([
    [DisconnectReason.DUPLICATE_IDENTITY, 'duplicate'],
    [DisconnectReason.SERVER_SHUTDOWN, 'lost'],
    [undefined, 'lost'],
  ])('says so when the connection is gone (%s)', async (reason, link) => {
    const { result } = renderHook(() => useLiveKitRoom(options))
    await settle()
    act(() => emit(RoomEvent.Disconnected, reason))
    expect(result.current.link).toBe(link)
    expect(result.current.tiles).toEqual([])
    expect(options.onRemoved).not.toHaveBeenCalled()
  })

  it('reports a failed first connection instead of showing an empty room', async () => {
    mock.connect.mockRejectedValueOnce(new Error('could not establish pc connection'))
    const { result } = renderHook(() => useLiveKitRoom(options))
    await settle()
    expect(result.current.link).toBe('lost')
  })

  it('shows live drawing only from someone the room allows to draw', async () => {
    const { result } = renderHook(() => useLiveKitRoom(options))
    await settle()
    const stroke = new TextEncoder().encode(JSON.stringify({
      type: 'wb-live-end', layer: 'board', id: 's',
      data: { type: 'path', tool: 'pen', color: '#fff', width: 3, points: [1, 1, 9, 9] },
    }))
    act(() => emit(RoomEvent.DataReceived, stroke, { identity: 'g-1', metadata: JSON.stringify({ role: 'participant', guest: true }) }))
    expect(result.current.board.layer('board')).toEqual([])
    act(() => emit(RoomEvent.DataReceived, stroke, { identity: 'h-1', metadata: JSON.stringify({ role: 'host' }) }))
    expect(result.current.board.layer('board')).toHaveLength(1)
  })

  it('offers the way back from a lost or taken-over connection only', () => {
    const onRejoin = vi.fn()
    const view = render(<RoomConnectionBanner link="duplicate" onRejoin={onRejoin} />)
    fireEvent.click(screen.getByRole('button', { name: /المتابعة هنا/ }))
    expect(onRejoin).toHaveBeenCalledTimes(1)
    view.rerender(<RoomConnectionBanner link="reconnecting" onRejoin={onRejoin} />)
    expect(screen.queryByRole('button')).toBeNull()
    view.rerender(<RoomConnectionBanner link="online" onRejoin={onRejoin} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
