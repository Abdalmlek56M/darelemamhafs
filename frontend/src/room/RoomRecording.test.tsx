// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RoomTopBar from './RoomTopBar'
import RoomRecordingControl from './RoomRecordingControl'
import RoomBanners from './RoomBanners'
import type { LiveKitRoomInfo } from './roomTypes'
import type { RoomRecordingViewState } from './useRoomRecording'

afterEach(() => cleanup())

const sampleRoom: LiveKitRoomInfo = {
  id: 'r1',
  roomName: 'dar-r1',
  inviteCode: 'abc123',
  invitePath: '/room/abc123',
  circleId: 'c1',
  circleName: 'حلقة الفجر',
  isChildren: false,
  sessionId: null,
  title: 'حلقة الفجر',
  accessMode: 'private',
  waitingRoomEnabled: false,
  allowStudentScreenshare: false,
  onlyHostCanUnmute: false,
  status: 'open',
  createdAt: '2026-12-15T05:00:00Z',
}

function makeRec(overrides: Partial<RoomRecordingViewState> = {}): RoomRecordingViewState {
  return {
    enabled: true,
    mode: 'none',
    paused: false,
    status: 'off',
    needsAcknowledgement: false,
    canConfigure: true,
    busy: false,
    elapsedSeconds: 0,
    acknowledge: vi.fn(async () => undefined),
    start: vi.fn(async () => undefined),
    pause: vi.fn(async () => undefined),
    resume: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    ...overrides,
  }
}

describe('LiveKit room recording UX', () => {
  it('shows pulsing REC badge in top bar when recording and amber badge when paused', () => {
    const { rerender } = render(
      <RoomTopBar room={sampleRoom} recording={{ status: 'recording', mode: 'voice_screen', elapsedSeconds: 65 }} onLeave={vi.fn()} />,
    )
    expect(screen.getByText('يُسجَّل')).toBeTruthy()
    expect(screen.getByText('صوت وشاشة')).toBeTruthy()
    expect(screen.getByText('01:05')).toBeTruthy()

    rerender(
      <RoomTopBar room={sampleRoom} recording={{ status: 'paused', mode: 'voice', elapsedSeconds: 65 }} onLeave={vi.fn()} />,
    )
    expect(screen.getByText('متوقف مؤقتًا')).toBeTruthy()
    expect(screen.queryByText('يُسجَّل')).toBeNull()
  })

  it('lets the host start, pause, resume, and stop (with confirm) recording', () => {
    const start = vi.fn(async () => undefined)
    const pause = vi.fn(async () => undefined)
    const resume = vi.fn(async () => undefined)
    const stop = vi.fn(async () => undefined)

    const { rerender } = render(<RoomRecordingControl recording={makeRec({ start, pause, resume, stop })} />)
    fireEvent.click(screen.getByRole('button', { name: /تسجيل/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /الصوت ومشاركة الشاشة/ }))
    expect(start).toHaveBeenCalledWith('voice_screen')

    rerender(<RoomRecordingControl recording={makeRec({ status: 'recording', mode: 'voice_screen', pause, stop })} />)
    fireEvent.click(screen.getByRole('button', { name: /إيقاف مؤقت/ }))
    expect(pause).toHaveBeenCalledTimes(1)

    rerender(<RoomRecordingControl recording={makeRec({ status: 'paused', mode: 'voice_screen', paused: true, resume, stop })} />)
    fireEvent.click(screen.getByRole('button', { name: /استئناف/ }))
    expect(resume).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /إيقاف/ }))
    expect(screen.getByText('إيقاف التسجيل وحفظه؟')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف وحفظ' }))
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('renders participant consent notice and calls acknowledge on click', () => {
    const onAck = vi.fn()
    render(
      <RoomBanners
        link="online"
        onRejoin={vi.fn()}
        audioBlocked={false}
        notice={null}
        recordingNotice={{ mode: 'voice', busy: false, onAcknowledge: onAck }}
      />,
    )
    expect(screen.getByText(/يتم تسجيل الصوت في هذه الحصة/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /موافق وأفهم/ }))
    expect(onAck).toHaveBeenCalledTimes(1)
  })
})
