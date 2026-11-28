import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { clampToSheet, panBy, pinch, toBoard, ZOOM_STEP, type Point } from './whiteboardView'
import { drawLine } from './whiteboardDraw'
import type { useWhiteboardView } from './useWhiteboardView'
import type { WhiteboardStroke } from './roomTypes'

/** Long lines are sent in pieces, so each fits one data packet and others see them sooner. */
export const MAX_STROKE_VALUES = 400
const MIN_STEP_PX = 3
const PEN_PX = 3
const KEY_PAN_PX = 60

type Params = {
  canvas: HTMLCanvasElement | null
  board: ReturnType<typeof useWhiteboardView>
  /** False for viewers and while the host uses the hand tool: dragging moves the board. */
  canDraw: boolean
  color: string
  onAddStroke: (stroke: WhiteboardStroke) => void
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
const onCanvas = (canvas: HTMLElement, e: { clientX: number; clientY: number }): Point => {
  const rect = canvas.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}

/** One pointer draws or drags, two pinch; the wheel zooms and arrow keys move. */
export function useWhiteboardGestures({ canvas, board, canDraw, color, onAddStroke }: Params) {
  const pointers = useRef(new Map<number, Point>())
  const draft = useRef<{ pointer: number; points: number[]; width: number; last: Point } | null>(null)
  const { move, zoom, hold, latest } = board

  const commit = (points: number[], width: number) => {
    if (points.length >= 4) onAddStroke({ id: newId(), points, color, width })
  }

  const startLine = (pointer: number, screen: Point) => {
    hold()
    const { view } = latest.current
    const p = clampToSheet(toBoard(view, screen))
    const width = Math.min(24, Math.max(1, Math.round((PEN_PX / view.scale) * 10) / 10))
    draft.current = { pointer, points: [Math.round(p.x), Math.round(p.y)], width, last: screen }
  }

  const extendLine = (screen: Point) => {
    const line = draft.current!
    if (Math.hypot(screen.x - line.last.x, screen.y - line.last.y) < MIN_STEP_PX) return
    const p = clampToSheet(toBoard(latest.current.view, screen))
    line.last = screen
    line.points.push(Math.round(p.x), Math.round(p.y))
    const ctx = canvas?.getContext('2d')
    if (ctx) drawLine(ctx, { points: line.points.slice(-4), color, width: line.width })
    if (line.points.length >= MAX_STROKE_VALUES) {
      commit(line.points, line.width)
      line.points = line.points.slice(-2)
    }
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const screen = onCanvas(e.currentTarget, e)
    pointers.current.set(e.pointerId, screen)
    // A second finger means "move the board": the dot the first one started is dropped.
    if (pointers.current.size > 1) draft.current = null
    else if (canDraw && (e.button ?? 0) === 0) startLine(e.pointerId, screen)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const before = pointers.current.get(e.pointerId)
    if (!before) return
    const screen = onCanvas(e.currentTarget, e)
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
    pointers.current.set(e.pointerId, screen)
    if (draft.current) {
      if (draft.current.pointer === e.pointerId) extendLine(screen)
    } else if (others.length > 0) {
      move((view, size) => pinch(view, [before, others[0]], [screen, others[0]], size))
    } else {
      move((view, size) => panBy(view, screen.x - before.x, screen.y - before.y, size))
    }
  }

  const onPointerEnd = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId)
    const line = draft.current
    if (line?.pointer !== e.pointerId) return
    draft.current = null
    commit(line.points, line.width)
  }

  // Added by hand because React's wheel listener cannot stop the page from scrolling.
  useEffect(() => {
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const sideways = e.deltaX || e.deltaY
        move((view, size) => panBy(view, -sideways, 0, size))
      } else if (e.deltaY !== 0) {
        zoom(e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, onCanvas(canvas, e))
      }
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [canvas, move, zoom])

  const onKeyDown = (e: { key: string; preventDefault: () => void }) => {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [KEY_PAN_PX, 0], ArrowRight: [-KEY_PAN_PX, 0], ArrowUp: [0, KEY_PAN_PX], ArrowDown: [0, -KEY_PAN_PX],
    }
    if (step[e.key]) move((view, size) => panBy(view, ...step[e.key], size))
    else if (e.key === '+' || e.key === '=') zoom(ZOOM_STEP)
    else if (e.key === '-') zoom(1 / ZOOM_STEP)
    else if (e.key === '0') board.reset()
    else return
    e.preventDefault()
  }

  return {
    onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onKeyDown,
  }
}
