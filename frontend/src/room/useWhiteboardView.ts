import { useCallback, useEffect, useRef, useState } from 'react'
import { contentBox, fitView, zoomAt, type Point, type Size, type View } from './whiteboardView'
import type { WhiteboardStroke } from './roomTypes'

/** Used until the canvas has been measured (and where measuring is unavailable). */
const FALLBACK: Size = { width: 900, height: 450 }
/** Height covered by the floating toolbar, kept clear when showing the whole drawing. */
export const TOOLBAR_SPACE = 60

/**
 * Where this person is looking. Until they move or draw, the view follows the drawing so
 * everyone sees what is added; "reset" returns to that.
 */
export function useWhiteboardView(canvas: HTMLCanvasElement | null, strokes: WhiteboardStroke[]) {
  const [size, setSize] = useState<Size>(FALLBACK)
  const [chosen, setChosen] = useState<View | null>(null)

  useEffect(() => {
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = canvas
      if (width > 0 && height > 0) setSize({ width, height })
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [canvas])

  const clear = { width: size.width, height: Math.max(size.height / 2, size.height - TOOLBAR_SPACE) }
  const view = chosen ?? fitView(contentBox(strokes), clear)
  const latest = useRef({ view, size })
  latest.current = { view, size }

  /** Applies a movement to the latest view, even between renders. */
  const move = useCallback((change: (view: View, size: Size) => View) => {
    const next = change(latest.current.view, latest.current.size)
    latest.current = { ...latest.current, view: next }
    setChosen(next)
  }, [])

  const zoom = useCallback((factor: number, anchor?: Point) => {
    move((current, box) => zoomAt(current, factor, anchor ?? { x: box.width / 2, y: box.height / 2 }, box))
  }, [move])

  /** Holds the view still, so drawing near the edge does not slide the board under the pen. */
  const hold = useCallback(() => move((current) => current), [move])
  const reset = useCallback(() => setChosen(null), [])

  return { view, size, latest, move, zoom, hold, reset }
}
