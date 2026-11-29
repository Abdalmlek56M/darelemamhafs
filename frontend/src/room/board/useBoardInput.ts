import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { bounds, boxFrom, type Box, type Point } from './geometry'
import { newItemId, type BoardItem, type Shape } from './model'
import type { Board } from './useBoard'
import { panBy, pinch, toBoard, type View } from './view'
import {
  beginSelect, deleteOps, dragged, erasable, extendShape, isStroke, marqueeSelection, MAX_POINTS,
  putOps, startShape, wordGroup, type Drag, type Style, type Tool, type Written,
} from './tools'

export type SurfaceParams = {
  board: Board
  layer: string
  tool: Tool
  style: Style
  writable: boolean
  /** The host may pick up and erase anyone's objects. */
  ownsAll: boolean
  view: View
  /** Present when the viewer may move and zoom this surface. */
  onMove?: (change: (view: View) => View) => void
  onTextAt?: (at: Point) => void
}

type Draft = { id: string; shape: Shape; startedAt: number }
/** Finger slack, in screen pixels, for picking objects up. */
const REACH = 14

/** Turns pointer movement on a surface into drawing, selecting, erasing, pointing or panning. */
export function useBoardInput(params: SurfaceParams) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [selected, setSelected] = useState<BoardItem[]>([])
  const [moved, setMoved] = useState<BoardItem[]>([])
  const [erased, setErased] = useState<ReadonlySet<string>>(() => new Set())
  const [marquee, setMarquee] = useState<Box | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const draftRef = useRef<Draft | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const erasingRef = useRef<Set<string> | null>(null)
  const writtenRef = useRef<Written | null>(null)

  const { board, layer, tool, writable, ownsAll, view } = params
  const mine = (item: BoardItem) => ownsAll || item.author === board.selfId()
  const items = () => board.saved(layer)
  const reach = REACH / view.scale

  const screenPoint = (e: ReactPointerEvent): Point => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const keep = (value: Draft | null) => { draftRef.current = value; setDraft(value) }

  /** Saves the finished object and tells others at once. */
  const commit = (done: Draft) => {
    let { shape } = done
    if (shape.type === 'path' && shape.tool !== 'eraser') {
      const box = bounds(shape)
      const group = wordGroup(writtenRef.current, box, done.startedAt, done.id)
      writtenRef.current = { group, box, at: Date.now() }
      shape = { ...shape, group }
    }
    board.finish(layer, done.id, shape)
    board.perform([{ op: 'put', id: done.id, layer, data: shape }])
  }

  const erase = (at: Point) => {
    const collected = erasingRef.current
    if (!collected) return
    const left = items().filter((item) => !collected.has(item.id))
    for (const op of erasable(left, at, reach, mine)) collected.add(op.id)
    setErased(new Set(collected))
  }

  const cancel = () => {
    keep(null)
    dragRef.current = null
    erasingRef.current = null
    setMoved([])
    setErased(new Set())
    setMarquee(null)
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, screenPoint(e))
    // A second finger means "move the board", not "draw".
    if (pointers.current.size > 1) { cancel(); return }
    if (!writable || tool === 'move' || e.button === 1) return
    const at = toBoard(view, screenPoint(e))
    if (tool === 'laser') board.point(layer, at.x, at.y)
    else if (tool === 'text') params.onTextAt?.(at)
    else if (tool === 'eraser') { erasingRef.current = new Set(); erase(at) }
    else if (tool === 'select') {
      const begun = beginSelect(items(), selected.filter(mine), at, reach)
      begun.selected = begun.selected.filter(mine)
      setSelected(begun.selected)
      dragRef.current = begun.drag.kind === 'marquee' ? begun.drag : { ...begun.drag, items: begun.selected }
    } else {
      const shape = startShape(tool, params.style, at)
      if (shape) keep({ id: newItemId(), shape, startedAt: Date.now() })
    }
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const before = pointers.current.get(e.pointerId)
    if (!before) return
    const screen = screenPoint(e)
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
    pointers.current.set(e.pointerId, screen)
    if (others.length > 0) { params.onMove?.((v) => pinch(v, [before, others[0]], [screen, others[0]])); return }
    const at = toBoard(view, screen)
    const current = draftRef.current
    if (current) {
      let next = { ...current, shape: extendShape(current.shape, at) }
      if (next.shape.type === 'path' && next.shape.points.length >= MAX_POINTS * 2 && isStroke(tool)) {
        commit(next)
        next = { id: newItemId(), shape: { ...next.shape, points: next.shape.points.slice(-2) }, startedAt: Date.now() }
      }
      keep(next)
      board.stream(layer, next.id, next.shape)
    } else if (erasingRef.current) erase(at)
    else if (dragRef.current) {
      const drag = dragRef.current
      if (drag.kind === 'marquee') setMarquee(boxFrom(drag.start, at))
      else setMoved(dragged(drag, at))
    } else if (writable && tool === 'laser') board.point(layer, at.x, at.y)
    else if (!writable || tool === 'move' || e.buttons === 4) {
      params.onMove?.((v) => panBy(v, screen.x - before.x, screen.y - before.y))
    }
  }

  const onPointerUp = (e: ReactPointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return
    const done = draftRef.current
    if (done) {
      const tiny = done.shape.type !== 'path' && 'x2' in done.shape
        && Math.hypot(done.shape.x2 - done.shape.x1, done.shape.y2 - done.shape.y1) < 3
      if (!tiny) commit(done)
    }
    if (erasingRef.current?.size) board.perform([...erasingRef.current].map((id) => ({ op: 'delete', id })))
    const drag = dragRef.current
    if (drag?.kind === 'marquee') setSelected(marqueeSelection(items(), drag.start, toBoard(view, screenPoint(e))).filter(mine))
    else if (drag && moved.length > 0) {
      board.perform(putOps(moved))
      setSelected(moved)
    }
    cancel()
  }

  const removeSelected = () => {
    board.perform(deleteOps(selected))
    setSelected([])
  }

  // Objects deleted or changed by someone else drop out of the selection.
  const present = new Map(board.saved(layer).map((item) => [item.id, item]))
  const selection = tool === 'select' ? selected.filter((item) => present.has(item.id)).map((item) => present.get(item.id)!) : []

  return {
    draft, moved, erased, marquee, selection, removeSelected,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  }
}
