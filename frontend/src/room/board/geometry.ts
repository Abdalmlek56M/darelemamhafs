import type { BoardItem, Shape } from './model'

export type Point = { x: number; y: number }
export type Box = { x: number; y: number; width: number; height: number }

/** Approximate width of one character, as a share of the font size. */
const CHAR_WIDTH = 0.55
export const LINE_HEIGHT = 1.35

const boxOf = (xs: number[], ys: number[], pad = 0): Box => {
  const left = Math.min(...xs) - pad
  const top = Math.min(...ys) - pad
  return { x: left, y: top, width: Math.max(...xs) + pad - left, height: Math.max(...ys) + pad - top }
}

export function bounds(shape: Shape): Box {
  if (shape.type === 'path') {
    return boxOf(shape.points.filter((_, i) => i % 2 === 0), shape.points.filter((_, i) => i % 2 === 1), shape.width / 2)
  }
  if (shape.type === 'image') return { x: shape.x, y: shape.y, width: shape.w, height: shape.h }
  if (shape.type === 'text') {
    const lines = shape.text.split('\n')
    const width = Math.max(1, ...lines.map((line) => line.length)) * shape.size * CHAR_WIDTH
    // Arabic text grows leftwards from its anchor.
    return { x: shape.x - width, y: shape.y, width, height: lines.length * shape.size * LINE_HEIGHT }
  }
  return boxOf([shape.x1, shape.x2], [shape.y1, shape.y2], shape.width / 2)
}

export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null
  return boxOf(boxes.flatMap((b) => [b.x, b.x + b.width]), boxes.flatMap((b) => [b.y, b.y + b.height]))
}

export const overlaps = (a: Box, b: Box) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height

export const grow = (box: Box, by: number): Box =>
  ({ x: box.x - by, y: box.y - by, width: box.width + by * 2, height: box.height + by * 2 })

export const boxFrom = (a: Point, b: Point): Box => boxOf([a.x, b.x], [a.y, b.y])

const round = (value: number) => Math.round(value * 10) / 10

/** Moves and scales a shape so that the box `from` becomes the box `to`. */
export function remap(shape: Shape, from: Box, to: Box): Shape {
  const sx = from.width > 0 ? to.width / from.width : 1
  const sy = from.height > 0 ? to.height / from.height : 1
  const mx = (x: number) => round(to.x + (x - from.x) * sx)
  const my = (y: number) => round(to.y + (y - from.y) * sy)
  if (shape.type === 'path') return { ...shape, points: shape.points.map((v, i) => (i % 2 === 0 ? mx(v) : my(v))) }
  if (shape.type === 'image') return { ...shape, x: mx(shape.x), y: my(shape.y), w: round(shape.w * sx), h: round(shape.h * sy) }
  if (shape.type === 'text') return { ...shape, x: mx(shape.x), y: my(shape.y), size: round(shape.size * Math.min(sx, sy)) }
  return { ...shape, x1: mx(shape.x1), y1: my(shape.y1), x2: mx(shape.x2), y2: my(shape.y2) }
}

export const translate = (shape: Shape, dx: number, dy: number): Shape => {
  const box = bounds(shape)
  return remap(shape, box, { ...box, x: box.x + dx, y: box.y + dy })
}

function distanceToSegment(p: Point, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const along = dx || dy ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(p.x - ax - along * dx, p.y - ay - along * dy)
}

/** Whether a tap at `p` is on the shape, with `reach` units of slack for fingers. */
export function hits(shape: Shape, p: Point, reach: number): boolean {
  if (shape.type === 'path') {
    const near = reach + shape.width / 2
    const { points } = shape
    if (points.length < 4) return Math.hypot(p.x - points[0], p.y - points[1]) <= near
    for (let i = 0; i + 3 < points.length; i += 2) {
      if (distanceToSegment(p, points[i], points[i + 1], points[i + 2], points[i + 3]) <= near) return true
    }
    return false
  }
  if (shape.type === 'line' || shape.type === 'arrow') {
    return distanceToSegment(p, shape.x1, shape.y1, shape.x2, shape.y2) <= reach + shape.width / 2
  }
  const box = grow(bounds(shape), reach)
  return p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height
}

/** The topmost visible object under the pointer. Area-eraser marks cannot be picked up. */
export function topItemAt(items: BoardItem[], p: Point, reach: number): BoardItem | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const { data } = items[i]
    if (!(data.type === 'path' && data.tool === 'eraser') && hits(data, p, reach)) return items[i]
  }
  return null
}

/** An object and everything written together with it. */
export function groupOf(items: BoardItem[], item: BoardItem): BoardItem[] {
  const { group } = item.data
  return group ? items.filter((other) => other.data.group === group && other.layer === item.layer) : [item]
}
