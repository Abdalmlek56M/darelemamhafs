import type { WhiteboardStroke } from './roomTypes'

/** The board is a fixed sheet in its own units, so a drawing looks the same on every screen. */
export const WORLD = { width: 3600, height: 2400 }
/** What an empty board shows: the middle of the sheet. */
export const HOME: Box = { x: 1200, y: 800, width: 1200, height: 800 }
export const MIN_SCALE = 0.1
export const MAX_SCALE = 4
export const ZOOM_STEP = 1.25
const FIT_MARGIN = 40

export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Box = Point & Size
/** Screen = (board − offset) × scale. */
export type View = { scale: number; x: number; y: number }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export const toBoard = (view: View, screen: Point): Point =>
  ({ x: view.x + screen.x / view.scale, y: view.y + screen.y / view.scale })

export const clampToSheet = (p: Point): Point =>
  ({ x: clamp(p.x, 0, WORLD.width), y: clamp(p.y, 0, WORLD.height) })

/** Keeps the middle of the screen over the sheet, so the drawing can never be scrolled away. */
export function keepInReach(view: View, size: Size): View {
  const halfW = size.width / 2 / view.scale
  const halfH = size.height / 2 / view.scale
  return {
    scale: view.scale,
    x: clamp(view.x, -halfW, WORLD.width - halfW),
    y: clamp(view.y, -halfH, WORLD.height - halfH),
  }
}

/** Moves the view by a finger or mouse movement measured on screen. */
export const panBy = (view: View, dx: number, dy: number, size: Size): View =>
  keepInReach({ scale: view.scale, x: view.x - dx / view.scale, y: view.y - dy / view.scale }, size)

/** Zooms while the board point under `anchor` stays under it. */
export function zoomAt(view: View, factor: number, anchor: Point, size: Size): View {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE)
  const held = toBoard(view, anchor)
  return keepInReach({ scale, x: held.x - anchor.x / scale, y: held.y - anchor.y / scale }, size)
}

/** Two fingers: zoom by how far apart they moved and follow their midpoint. */
export function pinch(view: View, before: [Point, Point], after: [Point, Point], size: Size): View {
  const middle = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const spread = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  const from = middle(before)
  const to = middle(after)
  return zoomAt(panBy(view, to.x - from.x, to.y - from.y, size), spread(after) / spread(before), to, size)
}

/** The empty-board area, widened to take in everything drawn. */
export function contentBox(strokes: WhiteboardStroke[]): Box {
  let left = HOME.x
  let top = HOME.y
  let right = HOME.x + HOME.width
  let bottom = HOME.y + HOME.height
  for (const { points } of strokes) {
    for (let i = 0; i + 1 < points.length; i += 2) {
      left = Math.min(left, points[i] - FIT_MARGIN)
      right = Math.max(right, points[i] + FIT_MARGIN)
      top = Math.min(top, points[i + 1] - FIT_MARGIN)
      bottom = Math.max(bottom, points[i + 1] + FIT_MARGIN)
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** The view that shows the whole box, centred. */
export function fitView(box: Box, size: Size): View {
  const scale = clamp(Math.min(size.width / box.width, size.height / box.height), MIN_SCALE, MAX_SCALE)
  return {
    scale,
    x: box.x + box.width / 2 - size.width / 2 / scale,
    y: box.y + box.height / 2 - size.height / 2 / scale,
  }
}
