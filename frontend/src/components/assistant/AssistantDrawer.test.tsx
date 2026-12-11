// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.fn()
vi.mock('../../services/apiClient', () => ({ request: (...a: unknown[]) => requestMock(...a) }))
import AssistantDrawer from './AssistantDrawer'

beforeEach(() => { requestMock.mockReset(); window.sessionStorage.clear() })
afterEach(cleanup)

const openIt = () => fireEvent.click(screen.getByRole('button', { name: 'اسأل مساعد الدار' }))

describe('AssistantDrawer (floating window)', () => {
  it('opens as a non-modal window and focuses the question box', () => {
    render(<AssistantDrawer surface="home" />)
    openIt()
    const dialog = screen.getByRole('dialog', { name: 'مساعد الدار' })
    expect(dialog.getAttribute('aria-modal')).toBe('false')
    expect(document.activeElement).toBe(screen.getByLabelText('سؤالك للمساعد'))
  })

  it('keyboard: Alt+A opens and closes, Alt+E expands, Esc collapses then closes', () => {
    render(<AssistantDrawer surface="home" />)
    fireEvent.keyDown(window, { key: 'a', altKey: true })
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'e', altKey: true })
    expect(screen.getByRole('dialog').className).toContain('expanded')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('dialog').className).not.toContain('expanded')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'اسأل مساعد الدار' }))
  })

  it('expand button toggles full page and exposes its state', () => {
    render(<AssistantDrawer surface="home" />)
    openIt()
    fireEvent.click(screen.getByRole('button', { name: 'تكبير لصفحة كاملة' }))
    expect(screen.getByRole('button', { name: 'تصغير' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('Enter sends, Shift+Enter does not; the answer is shown', async () => {
    requestMock.mockResolvedValue({ reply: 'الحلقات يوميًا', tier: 'public' })
    render(<AssistantDrawer surface="home" />)
    openIt()
    const box = screen.getByLabelText('سؤالك للمساعد')
    fireEvent.change(box, { target: { value: 'مواعيد؟' } })
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
    expect(requestMock).not.toHaveBeenCalled()
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(screen.getByText('الحلقات يوميًا')).toBeTruthy())
    expect(requestMock.mock.calls[0][0]).toBe('/api/v1/assistant/ask')
    expect((box as HTMLTextAreaElement).value).toBe('')
  })

  it('keeps the draft when the window is closed and reopened, and after a failed send', async () => {
    requestMock.mockRejectedValue(new Error('المساعد مش متاح'))
    render(<AssistantDrawer surface="home" />)
    openIt()
    fireEvent.change(screen.getByLabelText('سؤالك للمساعد'), { target: { value: 'نص نصف مكتوب' } })
    fireEvent.keyDown(window, { key: 'Escape' })
    openIt()
    expect((screen.getByLabelText('سؤالك للمساعد') as HTMLTextAreaElement).value).toBe('نص نصف مكتوب')
    fireEvent.keyDown(screen.getByLabelText('سؤالك للمساعد'), { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('المساعد مش متاح'))
    expect((screen.getByLabelText('سؤالك للمساعد') as HTMLTextAreaElement).value).toBe('نص نصف مكتوب')
    expect(screen.getByRole('button', { name: /حاول تاني/ })).toBeTruthy()
  })

  it('does not trap Tab on the small desktop window', () => {
    render(<AssistantDrawer surface="home" />)
    openIt()
    const prevented = !fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab' })
    expect(prevented).toBe(false)
    act(() => {})
  })
})
