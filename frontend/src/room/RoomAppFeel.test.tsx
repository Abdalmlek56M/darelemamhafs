// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomTopBar from './RoomTopBar'
import { roomAppGuards } from './roomAppGuards'
import type { LiveKitRoomInfo } from './roomTypes'

afterEach(() => { cleanup() })

describe('app-like room', () => {
  it('blocks the long-press menu and dragging except inside chat text and inputs', () => {
    render(
      <div {...roomAppGuards}>
        <span>بطاقة</span>
        <div className="room-chat-item"><p>رسالة</p></div>
        <input aria-label="نص" />
      </div>,
    )
    const prevented = (node: Element, make: typeof createEvent.contextMenu) => {
      const event = make(node)
      fireEvent(node, event)
      return event.defaultPrevented
    }
    for (const make of [createEvent.contextMenu, createEvent.dragStart]) {
      expect(prevented(screen.getByText('بطاقة'), make)).toBe(true)
      expect(prevented(screen.getByText('رسالة'), make)).toBe(false)
      expect(prevented(screen.getByLabelText('نص'), make)).toBe(false)
    }
  })

  it('asks before ending the meeting', () => {
    const onEndRoom = vi.fn()
    render(<RoomTopBar room={{ title: 'حلقة' } as LiveKitRoomInfo} onLeave={() => {}} onEndRoom={onEndRoom} />)
    fireEvent.click(screen.getByRole('button', { name: /إنهاء للجميع/ }))
    expect(onEndRoom).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: /إنهاء للجميع/ }).at(-1)!)
    expect(onEndRoom).toHaveBeenCalledTimes(1)
  })
})
