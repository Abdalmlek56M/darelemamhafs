// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomHandBanner from './RoomHandBanner'
import RoomParticipantRow from './RoomParticipantRow'
import { raisedHandQueue, SPEAK_ALLOWED_NOTICE, SPEAKING_NOW_NOTICE } from './roomHelpers'
import { isHostParticipant, microphoneChange, type PublishPermission } from './roomPermissions'
import { useRaisedHands } from './useRaisedHands'
import { GRANT_NOTICE_MS, useSpeakPermission } from './useSpeakPermission'
import type { LiveParticipantTile } from './roomTypes'

afterEach(() => { cleanup(); vi.useRealTimers() })

const tile = (identity: string) => ({ identity, name: identity, isLocal: false, isHost: false, micEnabled: false }) as LiveParticipantTile
const permission = (canPublish: boolean, canPublishSources: number[] = []) =>
  ({ canPublish, canPublishSources }) as unknown as PublishPermission

describe('raised hands', () => {
  it('queues people by the time their hand went up, whatever their clocks say', () => {
    vi.useFakeTimers({ now: 100_000 })
    const publish = vi.fn(async () => {})
    const { result } = renderHook(() => useRaisedHands({ publish, selfId: () => 'me' }))

    act(() => result.current.toggleHandRaise())
    vi.setSystemTime(101_000)
    act(() => result.current.receiveHand('late', true))
    // Announced after mine, but raised 5 seconds before this device heard of it.
    act(() => result.current.receiveHand('early', true, 5000))

    const queue = raisedHandQueue([tile('late'), tile('me'), tile('early')], result.current.raisedHands)
    expect(queue.map((t) => t.identity)).toEqual(['early', 'me', 'late'])

    act(() => result.current.forget('early'))
    expect(result.current.raisedHands.early).toBeUndefined()
  })

  it('repeats my raised hand, with its age, for newcomers and lowers it once', () => {
    vi.useFakeTimers({ now: 100_000 })
    const publish = vi.fn(async () => {})
    const { result } = renderHook(() => useRaisedHands({ publish, selfId: () => 'me' }))
    act(() => result.current.announceMine())
    expect(publish).not.toHaveBeenCalled()

    act(() => result.current.toggleHandRaise())
    vi.setSystemTime(107_000)
    act(() => result.current.announceMine())
    expect(publish).toHaveBeenLastCalledWith({ type: 'hand', raised: true, ageMs: 7000 })

    let first = false
    let second = true
    act(() => { first = result.current.lowerMine(); second = result.current.lowerMine() })
    expect([first, second]).toEqual([true, false])
    expect(publish).toHaveBeenLastCalledWith({ type: 'hand', raised: false })
  })
})

describe('speak permission', () => {
  const setup = (asked: boolean) => {
    let handUp = asked
    const effects = {
      lowerHand: vi.fn(() => { const was = handUp; handUp = false; return was }),
      openMic: vi.fn(),
      closeMic: vi.fn(),
    }
    const options = { role: 'participant' as const, onlyHostCanUnmute: true, mutedByHost: false, speakAllowed: false }
    return { effects, ...renderHook(() => useSpeakPermission(options, effects)) }
  }

  it('keeps a child student muted until the host allows them, then opens the mic of one who asked', () => {
    const { result, effects } = setup(true)
    expect(result.current.canUnmuteMic).toBe(false)

    act(() => { result.current.grant(); result.current.grant() })
    expect(result.current.canUnmuteMic).toBe(true)
    expect(effects.openMic).toHaveBeenCalledTimes(1)
    expect(result.current.mediaNotice).toBe(SPEAKING_NOW_NOTICE)

    act(() => result.current.revoke())
    expect(result.current.canUnmuteMic).toBe(false)
    expect(result.current.hostMuted).toBe(true)
    expect(effects.closeMic).toHaveBeenCalledTimes(1)
  })

  it('never opens the mic of someone who did not raise a hand, and the notice goes away', () => {
    vi.useFakeTimers()
    const { result, effects } = setup(false)
    act(() => result.current.grant())
    expect(effects.openMic).not.toHaveBeenCalled()
    expect(result.current.mediaNotice).toBe(SPEAK_ALLOWED_NOTICE)
    act(() => vi.advanceTimersByTime(GRANT_NOTICE_MS))
    expect(result.current.mediaNotice).toBeNull()
  })

  it('reads real permission changes only and trusts only the host', () => {
    expect(microphoneChange(undefined, permission(false))).toBeNull()
    expect(microphoneChange(permission(true), permission(false))).toBe('revoked')
    // Muted but still allowed to use the camera (source 1) is a revocation too.
    expect(microphoneChange(permission(true, [1, 2]), permission(true, [1]))).toBe('revoked')
    expect(microphoneChange(permission(false), permission(true, [2]))).toBe('granted')
    expect(microphoneChange(permission(true, [2]), permission(true))).toBeNull()

    expect(isHostParticipant({ metadata: '{"role":"host"}' })).toBe(true)
    expect(isHostParticipant({ metadata: '{"role":"participant"}' })).toBe(false)
    expect(isHostParticipant({ metadata: 'x' })).toBe(false)
    expect(isHostParticipant(undefined)).toBe(false)
  })
})

describe('host controls for a raised hand', () => {
  it('offers one tap to allow the earliest hand', () => {
    const onAllow = vi.fn()
    render(<RoomHandBanner raised={[tile('سارة'), tile('مريم')]} onAllow={onAllow} onShowAll={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /السماح بالتحدث/ }))
    expect(onAllow).toHaveBeenCalledWith('سارة')
    expect(screen.getByRole('button', { name: /عرض الكل/ })).toBeTruthy()
  })

  it('shows allow or mute according to whether the person may speak', () => {
    const actions = { allowSpeak: vi.fn(), mute: vi.fn(), remove: vi.fn(), ban: vi.fn() }
    const { container, rerender } = render(<RoomParticipantRow tile={tile('سارة')} onlyHostCanUnmute actions={actions} handOrder={1} />)
    const row = () => within(container)
    expect(row().getByText(/رفع يده \(1\)/)).toBeTruthy()
    fireEvent.click(row().getByRole('button', { name: /السماح بالتحدث/ }))
    expect(actions.allowSpeak).toHaveBeenCalled()
    expect(row().queryByRole('button', { name: /كتم/ })).toBeNull()

    rerender(<RoomParticipantRow tile={tile('سارة')} onlyHostCanUnmute actions={actions} record={{ speakAllowed: true } as never} />)
    expect(row().queryByRole('button', { name: /السماح بالتحدث/ })).toBeNull()
    fireEvent.click(row().getByRole('button', { name: 'كتم مرة أخرى' }))
    expect(actions.mute).toHaveBeenCalled()
  })
})
