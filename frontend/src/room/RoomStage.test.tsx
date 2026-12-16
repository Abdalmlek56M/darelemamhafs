// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Track } from 'livekit-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomStage from './RoomStage'
import RoomAudio from './RoomAudio'
import { useRoomStage } from './useRoomStage'
import type { LiveParticipantTile } from './roomTypes'

afterEach(() => { cleanup(); window.localStorage.clear() })

const track = () => ({ attach: vi.fn(), detach: vi.fn() }) as unknown as Track

const person = (identity: string, patch: Partial<LiveParticipantTile> = {}): LiveParticipantTile => ({
  identity, name: identity, isLocal: false, isHost: false, micEnabled: false, cameraEnabled: false,
  screenEnabled: false, videoTrack: null, screenTrack: null, audioTrack: null, ...patch,
})

function Harness({ tiles, boardOpen = false }: { tiles: LiveParticipantTile[]; boardOpen?: boolean }) {
  const stage = useRoomStage(tiles, boardOpen)
  return <RoomStage stage={stage} tiles={tiles} raisedHands={{}} boardOpen={boardOpen} whiteboardSlot={<div>لوحة</div>} />
}

const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const large = () => document.querySelector('.room-pinned .room-tile-label')?.textContent ?? null
const stripNames = () => [...document.querySelectorAll('.room-strip .room-tile-label')].map((n) => n.textContent)
const shownScreen = () => document.querySelector('.room-spotlight-bar > span')?.textContent ?? null

describe('pinning', () => {
  const tiles = [person('سارة'), person('مريم'), person('هدى')]

  it('puts the tapped person on the stage with the others in a strip, and a second tap unpins', () => {
    render(<Harness tiles={tiles} />)
    tap('تكبير مريم عندي')
    expect(large()).toBe('مريم')
    expect(stripNames()).toEqual(['سارة', 'هدى'])

    tap('تكبير هدى عندي')
    expect(large()).toBe('هدى')

    tap('إلغاء التركيز على هدى')
    expect(large()).toBeNull()
    expect(document.querySelector('.room-stage')).toBeTruthy()
  })

  it('wins over a shared screen until the viewer switches back, and survives the person leaving', () => {
    const shared = [person('المعلمة', { screenTrack: track() }), person('مريم')]
    const { rerender } = render(<Harness tiles={shared} />)
    tap('تكبير مريم عندي')
    expect(large()).toBe('مريم')
    fireEvent.click(screen.getByRole('tab', { name: /الشاشة المشتركة/ }))
    expect(shownScreen()).toBe('شاشة المعلمة')
    fireEvent.click(screen.getByRole('tab', { name: /تركيزي: مريم/ }))

    rerender(<Harness tiles={[shared[0]]} />)
    expect(shownScreen()).toBe('شاشة المعلمة')
    rerender(<Harness tiles={shared} />)
    expect(large()).toBe('مريم')
  })
})

describe('choosing a shared screen', () => {
  const first = person('أمل', { screenTrack: track() })
  const second = person('نور', { screenTrack: track() })

  it('defaults to the latest share and lets each viewer pick another', () => {
    // The share order differs from the tile order on purpose.
    const { rerender } = render(<Harness tiles={[person('أمل'), second]} />)
    rerender(<Harness tiles={[first, second]} />)
    expect(shownScreen()).toBe('شاشة أمل')

    fireEvent.click(screen.getByRole('tab', { name: 'شاشة نور' }))
    expect(shownScreen()).toBe('شاشة نور')

    // A newer share does not override an explicit pick.
    rerender(<Harness tiles={[first, second, person('رنا', { screenTrack: track() })]} />)
    expect(shownScreen()).toBe('شاشة نور')

    // When the picked share stops, the latest remaining one is shown.
    rerender(<Harness tiles={[first, person('نور'), person('رنا', { screenTrack: track() })]} />)
    expect(shownScreen()).toBe('شاشة رنا')
  })

  it('offers participants view alongside a single share', () => {
    render(<Harness tiles={[first]} />)
    expect(screen.getByRole('tablist')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'عرض المشاركين' })).toBeTruthy()
  })
})

describe('room audio', () => {
  it('plays remote voices outside the tiles', () => {
    const voice = track()
    const { container } = render(<RoomAudio tiles={[person('مريم', { audioTrack: voice }), person('هدى')]} />)
    expect(container.querySelectorAll('audio')).toHaveLength(1)
    expect(voice.attach).toHaveBeenCalledTimes(1)
  })
})
