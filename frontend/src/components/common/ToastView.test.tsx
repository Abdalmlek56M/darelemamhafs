// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import ToastView, { TOAST_AUTO_HIDE_MS } from './ToastView'

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('toast auto hide', () => {
  it('a success message hides by itself', () => {
    vi.useFakeTimers()
    const clear = vi.fn()
    render(<ToastView toast={{ tone: 'success', text: 'تم الحفظ' }} clear={clear} />)
    act(() => { vi.advanceTimersByTime(TOAST_AUTO_HIDE_MS + 10) })
    expect(clear).toHaveBeenCalledTimes(1)
  })
  it('an error stays until it is closed', () => {
    vi.useFakeTimers()
    const clear = vi.fn()
    render(<ToastView toast={{ tone: 'error', text: 'تعذر الحفظ' }} clear={clear} />)
    act(() => { vi.advanceTimersByTime(TOAST_AUTO_HIDE_MS * 5) })
    expect(clear).not.toHaveBeenCalled()
  })
})
