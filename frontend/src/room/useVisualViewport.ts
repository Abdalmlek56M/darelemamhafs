import { useEffect } from 'react'

/** The part of the screen that is really visible: the layout height minus the on-screen keyboard. */
export function visibleViewportHeight(win: Pick<Window, 'innerHeight' | 'visualViewport'> = window): number {
  const height = win.visualViewport?.height ?? win.innerHeight
  return Math.max(0, Math.round(height))
}

/**
 * Keeps `--room-vvh` equal to the visible height so the room (and its chat box) shrinks above the keyboard
 * instead of being covered by it. Falls back to 100dvh in CSS when the browser has no visualViewport.
 */
export function useVisualViewportHeight() {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return undefined
    const root = document.documentElement
    const update = () => root.style.setProperty('--room-vvh', visibleViewportHeight() + 'px')
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      root.style.removeProperty('--room-vvh')
    }
  }, [])
}
