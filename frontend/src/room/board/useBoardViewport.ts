import { useCallback, useEffect, useRef, useState } from 'react'
import { unionBox, bounds } from './geometry'
import type { BoardItem } from './model'
import { fitView, HOME, zoomAt, type Size, type View } from './view'

/** Used until the canvas has been measured (and where measuring is unavailable). */
const FALLBACK: Size = { width: 900, height: 450 }

export function useElementSize(element: HTMLElement | null): Size {
  const [size, setSize] = useState<Size>(FALLBACK)
  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element
      if (width > 0 && height > 0) setSize({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return size
}

/**
 * Where this person is looking. Until they move or draw, the view follows the drawing so
 * everyone sees what is added; "reset" returns to that.
 */
export function useBoardViewport(canvas: HTMLCanvasElement | null, items: BoardItem[]) {
  const size = useElementSize(canvas)
  const [chosen, setChosen] = useState<View | null>(null)
  const content = unionBox(items.map((item) => bounds(item.data)))
  const everything = content ? unionBox([HOME, content])! : HOME
  const view = chosen ?? fitView(everything, size)
  const latest = useRef(view)
  latest.current = view

  /** Applies a movement to the latest view, even between renders. */
  const move = useCallback((change: (view: View) => View) => {
    latest.current = change(latest.current)
    setChosen(latest.current)
  }, [])

  const zoom = useCallback((factor: number) =>
    move((current) => zoomAt(current, factor, { x: size.width / 2, y: size.height / 2 })), [move, size])

  /** Holds the view still, so drawing near the edge does not slide the board under the pen. */
  const hold = useCallback(() => move((current) => current), [move])
  const reset = useCallback(() => setChosen(null), [])

  return { view, size, move, zoom, hold, reset }
}
