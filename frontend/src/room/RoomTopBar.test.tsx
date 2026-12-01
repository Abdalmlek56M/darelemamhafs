// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import RoomTopBar from './RoomTopBar'
import type { LiveKitRoomInfo } from './roomTypes'

afterEach(() => cleanup())
const room = { title: 'حلقة النور', isChildren: false } as LiveKitRoomInfo

describe('RoomTopBar leaving', () => {
  it('the leave button asks first and leaves only after confirming', () => {
    const onLeave = vi.fn()
    render(<RoomTopBar room={room} onLeave={onLeave} />)
    fireEvent.click(screen.getByRole('button', { name: /مغادرة/ }))
    expect(onLeave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'البقاء' }))
    expect(onLeave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /مغادرة/ }))
    fireEvent.click(screen.getAllByRole('button', { name: 'مغادرة' }).at(-1)!)
    expect(onLeave).toHaveBeenCalledTimes(1)
  })

  it('the phone Back button opens the same question instead of leaving', () => {
    const onLeave = vi.fn()
    render(<RoomTopBar room={room} onLeave={onLeave} />)
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(screen.getByRole('alertdialog', { name: 'مغادرة الغرفة؟' })).toBeTruthy()
    expect(onLeave).not.toHaveBeenCalled()
  })
})
