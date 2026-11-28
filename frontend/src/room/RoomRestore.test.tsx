// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import type { Track } from 'livekit-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFS, PREFS_MAX_AGE_MS, readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import { restoreLocalMedia } from './restoreLocalMedia'
import { RESTORE_GRACE_MS, useRoomStage } from './useRoomStage'
import { useWhiteboard } from './useWhiteboard'
import type { LiveParticipantTile, RoomDataPacket } from './roomTypes'

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear() })

const person = (identity: string, screen = false) => ({
  identity, name: identity, screenTrack: screen ? ({} as Track) : null,
}) as LiveParticipantTile

describe('room preferences', () => {
  it('keeps each room apart', () => {
    saveRoomPrefs('a', { micOn: true, panelTab: 'chat' })
    saveRoomPrefs('a', { pinnedId: 's-1' })
    expect(readRoomPrefs('a')).toMatchObject({ micOn: true, panelTab: 'chat', pinnedId: 's-1' })
    expect(readRoomPrefs('b')).toEqual(DEFAULT_PREFS)
  })

  it('falls back safely for damaged, foreign or old values', () => {
    for (const junk of ['{', '"text"', 'null', '[1]']) {
      window.localStorage.setItem('dar-room:v1:a', junk)
      expect(readRoomPrefs('a')).toEqual(DEFAULT_PREFS)
    }
    window.localStorage.setItem('dar-room:v1:a', JSON.stringify({
      savedAt: Date.now(), micOn: 'yes', panelTab: 'files', view: 7, pinnedId: {}, boardOpen: 'x', cameraOn: true,
    }))
    expect(readRoomPrefs('a')).toEqual({ ...DEFAULT_PREFS, cameraOn: true })

    vi.useFakeTimers({ now: 1_000_000 })
    saveRoomPrefs('a', { micOn: true })
    vi.setSystemTime(1_000_000 + PREFS_MAX_AGE_MS + 1)
    expect(readRoomPrefs('a')).toEqual(DEFAULT_PREFS)
  })

  it('works when the browser blocks storage', () => {
    const broken = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    expect(() => saveRoomPrefs('a', { micOn: true })).not.toThrow()
    expect(readRoomPrefs('a')).toEqual(DEFAULT_PREFS)
    broken.mockRestore()
    full.mockRestore()
  })
})

describe('restoring the microphone and camera', () => {
  const participant = () => ({ setMicrophoneEnabled: vi.fn(async () => undefined), setCameraEnabled: vi.fn(async () => { throw new Error('busy') }) })

  it('turns on only what was on and is still permitted', async () => {
    const first = participant()
    await restoreLocalMedia(first, 'a', { mic: true, camera: true })
    expect(first.setMicrophoneEnabled).not.toHaveBeenCalled()

    saveRoomPrefs('a', { micOn: true, cameraOn: true })
    const muted = participant()
    await restoreLocalMedia(muted, 'a', { mic: false, camera: true })
    expect(muted.setMicrophoneEnabled).not.toHaveBeenCalled()
    expect(muted.setCameraEnabled).toHaveBeenCalledWith(true)
  })
})

describe('restoring the stage', () => {
  const tiles = [person('host', true), person('s-1')]

  it('returns to the pinned person even though the screen share arrives again', () => {
    vi.useFakeTimers()
    const first = renderHook(() => useRoomStage(tiles, false, 'a'))
    act(() => first.result.current.togglePin('s-1'))
    first.unmount()

    const again = renderHook(({ list, board }) => useRoomStage(list, board, 'a'), { initialProps: { list: [] as LiveParticipantTile[], board: false } })
    again.rerender({ list: tiles, board: true })
    expect(again.result.current.mode).toBe('pinned')

    // Later news takes the stage as usual.
    act(() => vi.advanceTimersByTime(RESTORE_GRACE_MS + 1))
    again.rerender({ list: [...tiles, person('s-2', true)], board: true })
    expect(again.result.current.mode).toBe('screen')
  })

  it('returns to the shared screen while the whiteboard is also open', () => {
    saveRoomPrefs('a', { view: 'screen' })
    const { result, rerender } = renderHook(({ board }) => useRoomStage(tiles, board, 'a'), { initialProps: { board: false } })
    rerender({ board: true })
    expect(result.current.mode).toBe('screen')
  })
})

describe('restoring the whiteboard', () => {
  const stroke = { id: 's', points: [1, 1, 9, 9], color: '#fff', width: 3 }
  const setup = (role: 'host' | 'participant') => {
    const sent: RoomDataPacket[] = []
    const publish = vi.fn(async (packet: RoomDataPacket) => { sent.push(packet) })
    return { sent, ...renderHook(() => useWhiteboard('a', role, publish)) }
  }

  it('reopens a returning host’s board and asks the others for the drawing', () => {
    saveRoomPrefs('a', { boardOpen: true })
    const { result, sent } = setup('host')
    act(() => result.current.restore())
    expect(result.current.whiteboardOpen).toBe(true)
    expect(sent.map((p) => p.type)).toEqual(['wb-state', 'wb-sync-request'])
  })

  it('hands the drawing back only to a host who asks', () => {
    const { result, sent } = setup('participant')
    act(() => { result.current.receive({ type: 'wb-stroke', stroke }) })
    act(() => { result.current.receive({ type: 'wb-sync-request' }, false) })
    expect(sent).toEqual([])
    act(() => { result.current.receive({ type: 'wb-sync-request' }, true) })
    expect(sent).toEqual([{ type: 'wb-sync', open: true, strokes: [stroke] }])
  })

  it('stays closed for a viewer who had closed it, until the host opens it again', () => {
    saveRoomPrefs('a', { boardOpen: false })
    const { result } = setup('participant')
    act(() => result.current.restore())
    act(() => { result.current.receive({ type: 'wb-sync', open: true, strokes: [stroke] }) })
    expect(result.current.whiteboardOpen).toBe(false)
    expect(result.current.strokes).toHaveLength(1)
    act(() => { result.current.receive({ type: 'wb-state', open: true }) })
    expect(result.current.whiteboardOpen).toBe(true)
  })
})
