// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MeetingRoomView from './MeetingRoomView'
import { blockedParticipants, waitingParticipants } from './roomHelpers'
import type { LiveKitRoomInfo, RoomChatMessage, RoomParticipantRecord, RoomRole } from './roomTypes'
import { LEAVE_MS, TOAST_MS } from './notices/useToasts'

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear() })

const room = { inviteCode: 'abc', title: 'حلقة', isChildren: false, waitingRoomEnabled: true, accessMode: 'private' } as LiveKitRoomInfo

const person = (userId: string, patch: Partial<RoomParticipantRecord>) =>
  ({ userId, displayName: userId, role: 'participant', admissionStatus: 'pending', ...patch }) as RoomParticipantRecord

const message = (id: string, text: string): RoomChatMessage =>
  ({ id, text, senderName: 'سارة', senderIdentity: 's-1', sentAt: '2026-11-28T10:00:00Z' })

function view(role: RoomRole, props: { people?: RoomParticipantRecord[]; chat?: RoomChatMessage[]; onModerate?: () => void } = {}) {
  const noop = () => {}
  return (
    <MeetingRoomView
      room={room} role={role} tiles={[]} dbParticipants={props.people ?? []}
      micOn={false} cameraOn={false} screenOn={false} handRaised={false}
      canUnmuteMic canUseCamera canShareScreen={false}
      raisedHands={{}} chat={props.chat ?? []} reactions={[]}
      onToggleMic={noop} onToggleCamera={noop} onToggleScreenShare={noop} onToggleHand={noop}
      onSendReaction={noop} onSendChat={async () => {}} onLeave={noop} onModerate={props.onModerate}
    />
  )
}

const moreButton = () => screen.getByRole('button', { name: /المزيد/ })

describe('waiting and blocked lists', () => {
  const people = [
    person('asking', { isWaiting: true }),
    person('gone', { isWaiting: false }),
    person('removed', { removed: true, isWaiting: false }),
    person('returning', { removed: true, isWaiting: true }),
    person('denied', { admissionStatus: 'denied' }),
    person('banned', { admissionStatus: 'banned' }),
    person('inside', { admissionStatus: 'admitted' }),
  ]

  it('counts only people asking to enter right now as waiting', () => {
    expect(waitingParticipants(people).map((p) => p.userId)).toEqual(['asking', 'returning'])
  })

  it('offers re-admission to removed and denied people, never to banned ones', () => {
    expect(blockedParticipants(people).map((p) => p.userId)).toEqual(['removed', 'denied'])
  })
})

describe('host waiting-room signal', () => {
  it('shows a banner with the name and decisions, and a badge on the participants buttons', () => {
    const onModerate = vi.fn()
    render(view('host', { onModerate, people: [person('منى', { isWaiting: true }), person('هدى', { isWaiting: true })] }))

    const banner = within(screen.getByRole('alert'))
    expect(screen.getByRole('alert').textContent).toContain('منى في غرفة الانتظار')
    fireEvent.click(banner.getByRole('button', { name: 'قبول' }))
    expect(onModerate).toHaveBeenCalledWith('admit', 'منى')
    fireEvent.click(banner.getByRole('button', { name: 'رفض' }))
    expect(onModerate).toHaveBeenCalledWith('deny', 'منى')

    expect(screen.getByRole('button', { name: /المشاركون .*في غرفة الانتظار: 2/ })).toBeTruthy()
    expect(moreButton().textContent).toContain('في غرفة الانتظار: 2')

    fireEvent.click(banner.getByRole('button', { name: /عرض الكل/ }))
    expect(screen.getByRole('complementary', { name: 'قائمة المشاركين' })).toBeTruthy()
  })

  it('lets the host admit a previously denied person from the list', () => {
    const onModerate = vi.fn()
    render(view('host', { onModerate, people: [person('منى', { admissionStatus: 'denied' })] }))
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /المشاركون/ }))
    fireEvent.click(screen.getByRole('button', { name: 'السماح بالدخول' }))
    expect(onModerate).toHaveBeenCalledWith('admit', 'منى')
  })

  it('shows nothing to participants', () => {
    render(view('participant', { people: [person('منى', { isWaiting: true })] }))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('unread chat', () => {
  it('badges the chat button (own button on phones since 12.2), toasts the new message, and clears on opening chat', () => {
    vi.useFakeTimers()
    const { rerender } = render(view('participant'))
    rerender(view('participant', { chat: [message('1', 'السلام عليكم')] }))
    rerender(view('participant', { chat: [message('1', 'السلام عليكم'), message('2', 'جاهزين؟')] }))

    const chatButton = () => within(screen.getByLabelText('أدوات التحكم')).getByRole('button', { name: /^المحادثة/ })
    expect(chatButton().textContent).toContain('رسائل جديدة: 2')
    expect(moreButton().textContent).not.toContain('رسائل جديدة')
    expect(screen.getByRole('button', { name: /سارة:.*جاهزين؟/ })).toBeTruthy()

    act(() => { vi.advanceTimersByTime(TOAST_MS) })
    act(() => { vi.advanceTimersByTime(LEAVE_MS) })
    expect(screen.queryByRole('button', { name: /جاهزين؟/ })).toBeNull()
    expect(chatButton().textContent).toContain('رسائل جديدة: 2')

    fireEvent.click(chatButton())
    expect(chatButton().textContent).not.toContain('رسائل جديدة')

    // No toast or badge while the chat is open.
    rerender(view('participant', { chat: [message('1', 'السلام عليكم'), message('2', 'جاهزين؟'), message('3', 'تمام')] }))
    expect(chatButton().textContent).not.toContain('رسائل جديدة')
    expect(screen.queryByRole('button', { name: /سارة:/ })).toBeNull()
  })

  it('opens the chat from the toast', () => {
    const { rerender } = render(view('participant'))
    rerender(view('participant', { chat: [message('1', 'أهلًا')] }))
    fireEvent.click(screen.getByRole('button', { name: /سارة:.*أهلًا/ }))
    expect(screen.getByRole('complementary', { name: 'المحادثة' })).toBeTruthy()
  })
})
