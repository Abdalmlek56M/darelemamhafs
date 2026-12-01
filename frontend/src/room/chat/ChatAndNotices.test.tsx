// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ChatComposer from './ChatComposer'
import { matchingCommands, type ChatCommand } from './commands'
import ToastStack from '../notices/ToastStack'
import { LEAVE_MS, MAX_VISIBLE, TOAST_MS, useToasts } from '../notices/useToasts'

afterEach(() => { cleanup(); vi.useRealTimers() })

const composer = (props: Partial<Parameters<typeof ChatComposer>[0]> = {}) => {
  const handlers = { onSend: vi.fn(async () => true), onCommand: vi.fn() }
  const view = render(<ChatComposer isHost={false} locked={false} {...handlers} {...props} />)
  return { ...handlers, view }
}
const box = () => screen.getByRole('textbox', { name: 'رسالة' }) as HTMLTextAreaElement
const type = (value: string) => fireEvent.change(box(), { target: { value } })
const send = () => screen.getByRole('button', { name: 'إرسال' }) as HTMLButtonElement

describe('chat input', () => {
  it('enables send only with text, sends on Enter and keeps Shift+Enter for a new line', async () => {
    const { onSend } = composer()
    expect(send().disabled).toBe(true)
    expect(box().dir).toBe('rtl')
    type('   ')
    expect(send().disabled).toBe(true)
    type('السلام عليكم')
    expect(send().disabled).toBe(false)
    fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true })
    expect(onSend).not.toHaveBeenCalled()
    await act(async () => { fireEvent.keyDown(box(), { key: 'Enter' }) })
    expect(onSend).toHaveBeenCalledWith('السلام عليكم')
    expect(box().value).toBe('')
  })

  it('gives an undelivered message back', async () => {
    composer({ onSend: vi.fn(async () => false) })
    type('رسالة')
    await act(async () => { fireEvent.click(send()) })
    expect(box().value).toBe('رسالة')
  })

  it('offers the host commands on "/" and asks before clearing', () => {
    const { onCommand } = composer({ isHost: true })
    type('/')
    expect(screen.getAllByRole('option')).toHaveLength(3)
    type('/cl')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(onCommand).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد المسح' }))
    expect(onCommand).toHaveBeenCalledWith('clear')

    type('/lock')
    fireEvent.click(screen.getByRole('button', { name: /lock-chat/ }))
    expect(onCommand).toHaveBeenLastCalledWith('lock-chat')
  })

  it('offers participants no host commands', () => {
    composer()
    type('/')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('takes a new command from the registry alone', () => {
    const extra: ChatCommand[] = [{ name: 'hand', description: 'رفع اليد', hostOnly: false }]
    expect(matchingCommands('/h', false, extra).map((c) => c.name)).toEqual(['hand'])
  })

  it('is closed to participants while locked, but not to the host', () => {
    const { view } = composer({ locked: true })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('المضيف أغلق المحادثة')
    view.rerender(<ChatComposer isHost locked onSend={vi.fn(async () => true)} onCommand={vi.fn()} />)
    expect(box()).toBeTruthy()
  })
})

describe('notices', () => {
  const info = (key: string) => ({ key, text: key, tone: 'info' as const })

  it('groups repeats, caps what shows, queues the rest and dismisses each in time', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useToasts())
    const view = render(<ToastStack toasts={result.current} />)
    act(() => { for (const key of ['a', 'a', 'b', 'c', 'd']) result.current.push(info(key)) })
    view.rerender(<ToastStack toasts={result.current} />)

    expect(result.current.toasts).toHaveLength(MAX_VISIBLE)
    expect(result.current.waiting).toBe(1)
    // Newest above; the newest of all waits for a free place.
    expect(result.current.toasts.map((t) => t.key)).toEqual(['c', 'b', 'a'])
    expect(screen.getByLabelText('2 مرات')).toBeTruthy()

    act(() => { vi.advanceTimersByTime(TOAST_MS) })
    act(() => { vi.advanceTimersByTime(LEAVE_MS) })
    expect(result.current.toasts.map((t) => t.key)).toEqual(['d'])
  })
})
