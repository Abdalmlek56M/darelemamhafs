// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useVisualViewportHeight, visibleViewportHeight } from './useVisualViewport'

afterEach(() => { Reflect.deleteProperty(window, 'visualViewport'); document.documentElement.style.removeProperty('--room-vvh') })

function fakeViewport(height: number) {
  const listeners = new Map<string, () => void>()
  const viewport = { height, addEventListener: vi.fn((name: string, fn: () => void) => listeners.set(name, fn)), removeEventListener: vi.fn((name: string) => listeners.delete(name)) }
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  return { viewport, fire: (name: string) => listeners.get(name)?.() }
}

describe('room follows the visible height (12.2, keyboard)', () => {
  it('uses the visual viewport when there is one, the window height otherwise', () => {
    expect(visibleViewportHeight({ innerHeight: 640, visualViewport: null })).toBe(640)
    expect(visibleViewportHeight({ innerHeight: 640, visualViewport: { height: 301.6 } as VisualViewport })).toBe(302)
  })
  it('sets --room-vvh, follows the keyboard and cleans up', () => {
    const { viewport, fire } = fakeViewport(640)
    const { unmount } = renderHook(() => useVisualViewportHeight())
    expect(document.documentElement.style.getPropertyValue('--room-vvh')).toBe('640px')
    viewport.height = 320
    fire('resize')
    expect(document.documentElement.style.getPropertyValue('--room-vvh')).toBe('320px')
    unmount()
    expect(document.documentElement.style.getPropertyValue('--room-vvh')).toBe('')
  })
  it('does nothing without a visual viewport', () => {
    Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true })
    renderHook(() => useVisualViewportHeight())
    expect(document.documentElement.style.getPropertyValue('--room-vvh')).toBe('')
  })
})
