import type { Box, Point } from './geometry'

/** The board has no edges. Screen = (board − offset) × scale. */
export type View = { scale: number; x: number; y: number }
export type Size = { width: number; height: number }

export const MIN_SCALE = 0.05
export const MAX_SCALE = 8
export const ZOOM_STEP = 1.25
/** What an empty board shows. */
export const HOME: Box = { x: 0, y: 0, width: 1200, height: 800 }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export const toBoard = (view: View, screen: Point): Point =>
  ({ x: view.x + screen.x / view.scale, y: view.y + screen.y / view.scale })

export const toScreen = (view: View, board: Point): Point =>
  ({ x: (board.x - view.x) * view.scale, y: (board.y - view.y) * view.scale })

/** Moves the view by a finger or mouse movement measured on screen. */
export const panBy = (view: View, dx: number, dy: number): View =>
  ({ scale: view.scale, x: view.x - dx / view.scale, y: view.y - dy / view.scale })

/** Zooms while the board point under `anchor` stays under it. */
export function zoomAt(view: View, factor: number, anchor: Point): View {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE)
  const held = toBoard(view, anchor)
  return { scale, x: held.x - anchor.x / scale, y: held.y - anchor.y / scale }
}

/** Two fingers: zoom by how far apart they moved and follow their midpoint. */
export function pinch(view: View, before: [Point, Point], after: [Point, Point]): View {
  const middle = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const spread = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  const from = middle(before)
  const to = middle(after)
  return zoomAt(panBy(view, to.x - from.x, to.y - from.y), spread(after) / spread(before), to)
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
