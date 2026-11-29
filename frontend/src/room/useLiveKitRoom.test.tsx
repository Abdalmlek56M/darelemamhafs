// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DisconnectReason, RoomEvent, Track } from 'livekit-client'

type Listener = (...args: unknown[]) => void
const mockState = vi.hoisted(() => ({
  listeners: new Map<string, Listener[]>(),
  setMicMock: vi.fn(async () => undefined),
  setScreenMock: vi.fn(async () => undefined),
  startAudioMock: vi.fn(async () => undefined),
  canPlayback: true,
  publishDataMock: vi.fn(async (_bytes: Uint8Array) => undefined),
  disconnectMock: vi.fn(async () => undefined),
  connectMock: vi.fn(async () => undefined),
}))

vi.mock('livekit-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('livekit-client')>()
  class MockRoom {
    state = actual.ConnectionState.Connected
    remoteParticipants = new Map()
    localParticipant = {
      identity: 'u-student',
      name: 'طالبة',
      metadata: JSON.stringify({ role: 'participant' }),
      getTrackPublication: () => undefined,
      setMicrophoneEnabled: mockState.setMicMock,
      setCameraEnabled: vi.fn(async () => undefined),
      setScreenShareEnabled: mockState.setScreenMock,
      publishData: mockState.publishDataMock,
    }
    get canPlaybackAudio() { return mockState.canPlayback }
    startAudio = mockState.startAudioMock
    on(event: string, fn: Listener) {
      const list = mockState.listeners.get(event) ?? []
      list.push(fn)
      mockState.listeners.set(event, list)
      return this
    }
    off() { return this }
    connect = mockState.connectMock
    disconnect = mockState.disconnectMock
  }
  return { ...actual, Room: MockRoom }
})

vi.mock('./roomApi', () => ({
  roomApi: { attendanceEvent: vi.fn(async () => ({ ok: true })) },
}))

import { useLiveKitRoom } from './useLiveKitRoom'
import { resolveDisconnectOutcome, SCREEN_SHARE_INSECURE_NOTICE } from './roomHelpers'

function emitRoomEvent(event: string, ...args: unknown[]) {
  for (const fn of mockState.listeners.get(event) ?? []) {
    fn(...args)
  }
}

describe('useLiveKitRoom', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockState.listeners.clear()
    mockState.setMicMock.mockReset().mockResolvedValue(undefined)
    mockState.setScreenMock.mockReset().mockResolvedValue(undefined)
    mockState.startAudioMock.mockReset().mockResolvedValue(undefined)
    mockState.canPlayback = true
    mockState.publishDataMock.mockReset().mockResolvedValue(undefined)
    mockState.disconnectMock.mockReset().mockResolvedValue(undefined)
    mockState.connectMock.mockReset().mockResolvedValue(undefined)
  })

  it('uses DisconnectReason enum to classify participant removal and room deletion (LK-2)', () => {
    expect(resolveDisconnectOutcome(DisconnectReason.PARTICIPANT_REMOVED)).toEqual({
      kind: 'removed',
    })
    expect(resolveDisconnectOutcome(DisconnectReason.ROOM_DELETED)).toEqual({ kind: 'ended' })
    expect(resolveDisconnectOutcome(DisconnectReason.CLIENT_INITIATED)).toEqual({ kind: 'local' })
  })

  it('shows removed notice and leaves room when kicked or banned via RoomEvent.Disconnected (LK-2)', async () => {
    const onRemoved = vi.fn()
    const onRoomEnded = vi.fn()

    renderHook(() => useLiveKitRoom({
      inviteCode: 'abc',
      url: 'wss://example.livekit.cloud',
      token: 'tok',
      role: 'participant',
      onlyHostCanUnmute: false,
      allowStudentScreenshare: false,
      isChildren: false,
      mutedByHost: false,
      onRoomEnded,
      onRemoved,
    }))

    await act(async () => {
      emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.PARTICIPANT_REMOVED)
    })

    expect(onRemoved).toHaveBeenCalledTimes(1)
    expect(onRoomEnded).not.toHaveBeenCalled()
    expect(mockState.disconnectMock).toHaveBeenCalled()
  })

  it('shows host-mute notice and non-silent publish error when muted or publish fails (LK-3)', async () => {
    const { result } = renderHook(() => useLiveKitRoom({
      inviteCode: 'abc',
      url: 'wss://example.livekit.cloud',
      token: 'tok',
      role: 'participant',
      onlyHostCanUnmute: false,
      allowStudentScreenshare: false,
      isChildren: false,
      mutedByHost: false,
      onRoomEnded: vi.fn(),
      onRemoved: vi.fn(),
    }))

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })

    await act(async () => {
      emitRoomEvent(RoomEvent.ParticipantPermissionsChanged, { canPublish: true }, { identity: 'u-student', permissions: { canPublish: false } })
    })

    expect(result.current.hostMuted).toBe(true)
    expect(result.current.canUnmuteMic).toBe(false)
    expect(result.current.mediaNotice).toBe('المعلمة كتمت صوتك')

    mockState.setMicMock.mockRejectedValueOnce(new Error('microphone device failure'))
    await act(async () => {
      emitRoomEvent(RoomEvent.ParticipantPermissionsChanged, { canPublish: false }, { identity: 'u-student', permissions: { canPublish: true } })
    })
    await act(async () => {
      await result.current.toggleMic()
    })

    expect(result.current.mediaNotice).toContain('تعذر تشغيل الميكروفون')

    await act(async () => {
      emitRoomEvent(RoomEvent.TrackMuted, { source: Track.Source.Microphone }, { identity: 'u-student' })
    })
    expect(result.current.hostMuted).toBe(true)
    expect(result.current.mediaNotice).toBe('المعلمة كتمت صوتك')
  })

  it('calls onRoomEnded and clears connected state when RoomEvent.Disconnected receives ROOM_DELETED (LK-2)', async () => {
    const onRemoved = vi.fn()
    const onRoomEnded = vi.fn()

    const { result } = renderHook(() => useLiveKitRoom({
      inviteCode: 'abc',
      url: 'wss://example.livekit.cloud',
      token: 'tok',
      role: 'participant',
      onlyHostCanUnmute: false,
      allowStudentScreenshare: false,
      isChildren: false,
      mutedByHost: false,
      onRoomEnded,
      onRemoved,
    }))

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(result.current.connected).toBe(true)

    await act(async () => {
      emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED)
    })

    expect(onRoomEnded).toHaveBeenCalledTimes(1)
    expect(onRemoved).not.toHaveBeenCalled()
    expect(result.current.connected).toBe(false)
    expect(result.current.tiles).toEqual([])
  })

  it('takes chat and the shared room state only from the server', async () => {
    const { result } = renderHook(() => useLiveKitRoom({
      inviteCode: 'abc', url: 'wss://example.livekit.cloud', token: 'tok-s', role: 'participant',
      onlyHostCanUnmute: false, allowStudentScreenshare: false, isChildren: false, mutedByHost: false,
      onRoomEnded: vi.fn(), onRemoved: vi.fn(),
    }))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    const message = new TextEncoder().encode(JSON.stringify({
      type: 'chat', id: 'm-1', senderIdentity: 'h-1', senderName: 'المعلمة', text: 'السلام عليكم', sentAt: '2026-11-29T10:00:00Z',
    }))

    act(() => emitRoomEvent(RoomEvent.DataReceived, message, { identity: 'forger' }))
    expect(result.current.chat).toEqual([])
    act(() => emitRoomEvent(RoomEvent.DataReceived, message, undefined))
    expect(result.current.chat).toHaveLength(1)

    act(() => emitRoomEvent(RoomEvent.RoomMetadataChanged, JSON.stringify({
      version: 3, state: { board: { open: true, mode: 'everyone' }, pin: { identity: 'h-1', kind: 'person' } },
    })))
    expect(result.current.shared.state.board.open).toBe(true)
    expect(result.current.shared.state.pin).toEqual({ identity: 'h-1', kind: 'person' })
    expect(result.current.permissions.draw).toBe(true)

    // An older copy never replaces a newer one.
    act(() => emitRoomEvent(RoomEvent.RoomMetadataChanged, JSON.stringify({ version: 2, state: {} })))
    expect(result.current.shared.state.board.open).toBe(true)
  })

  const baseOptions = {
    inviteCode: 'abc',
    url: 'wss://example.livekit.cloud',
    token: 'tok',
    onlyHostCanUnmute: false,
    allowStudentScreenshare: false,
    isChildren: false,
    mutedByHost: false,
    onRoomEnded: vi.fn(),
    onRemoved: vi.fn(),
  }

  it('shows friendly Arabic screen-share errors and stays silent when the picker is cancelled', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
    Object.defineProperty(navigator, 'mediaDevices', { value: { getDisplayMedia: vi.fn() }, configurable: true })
    try {
      const { result } = renderHook(() => useLiveKitRoom({ ...baseOptions, role: 'host' }))
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

      mockState.setScreenMock.mockRejectedValueOnce(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }))
      await act(async () => { await result.current.toggleScreenShare() })
      expect(result.current.mediaNotice).toBeNull()

      mockState.setScreenMock.mockRejectedValueOnce(Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }))
      await act(async () => { await result.current.toggleScreenShare() })
      expect(result.current.mediaNotice).toMatch(/[\u0600-\u06FF]/)
      expect(result.current.mediaNotice).not.toMatch(/Could not start/)

      Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true })
      const callsBefore = mockState.setScreenMock.mock.calls.length
      await act(async () => { await result.current.toggleScreenShare() })
      expect(result.current.mediaNotice).toBe(SCREEN_SHARE_INSECURE_NOTICE)
      expect(mockState.setScreenMock.mock.calls.length).toBe(callsBefore)
    } finally {
      Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
      delete (navigator as unknown as Record<string, unknown>).mediaDevices
    }
  })

  it('keeps a "blocked" status that the SDK reports while still connecting', async () => {
    mockState.connectMock.mockImplementationOnce(async () => {
      mockState.canPlayback = false
      emitRoomEvent(RoomEvent.AudioPlaybackStatusChanged, false)
    })
    const { result } = renderHook(() => useLiveKitRoom({ ...baseOptions, role: 'participant' }))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(result.current.connected).toBe(true)
    expect(result.current.audioBlocked).toBe(true)
  })

  it('believes only the host, then lowers the raised hand and opens the mic when allowed', async () => {
    const { result } = renderHook(() => useLiveKitRoom({ ...baseOptions, role: 'participant', isChildren: true, onlyHostCanUnmute: true }))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    act(() => result.current.toggleHandRaise())
    mockState.setMicMock.mockClear()

    const allow = new TextEncoder().encode(JSON.stringify({ type: 'host-mute', targetIdentity: 'u-student', muted: false }))
    await act(async () => {
      emitRoomEvent(RoomEvent.DataReceived, allow, { identity: 's-2', metadata: JSON.stringify({ role: 'participant' }) })
    })
    expect(result.current.canUnmuteMic).toBe(false)
    expect(mockState.setMicMock).not.toHaveBeenCalled()

    await act(async () => {
      emitRoomEvent(RoomEvent.DataReceived, allow, { identity: 'h-1', metadata: JSON.stringify({ role: 'host' }) })
    })
    expect(result.current.canUnmuteMic).toBe(true)
    expect(result.current.handRaised).toBe(false)
    expect(mockState.setMicMock).toHaveBeenCalledWith(true)
  })

  it('flags blocked audio playback and resumes it through startAudio', async () => {
    const { result } = renderHook(() => useLiveKitRoom({ ...baseOptions, role: 'participant' }))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(result.current.audioBlocked).toBe(false)

    mockState.canPlayback = false
    await act(async () => { emitRoomEvent(RoomEvent.AudioPlaybackStatusChanged, false) })
    expect(result.current.audioBlocked).toBe(true)

    mockState.startAudioMock.mockImplementation(async () => { mockState.canPlayback = true })
    await act(async () => { await result.current.startAudio() })
    expect(mockState.startAudioMock).toHaveBeenCalledTimes(1)
    expect(result.current.audioBlocked).toBe(false)
  })
})
