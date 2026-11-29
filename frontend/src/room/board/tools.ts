import { boxFrom, grow, groupOf, overlaps, remap, topItemAt, translate, unionBox, bounds, type Box, type Point } from './geometry'
import { newItemId, type BoardItem, type BoardOperation, type LineKind, type PathShape, type Shape } from './model'

export type Tool = 'select' | 'move' | 'pen' | 'highlighter' | 'eraser' | 'area' | 'text' | LineKind | 'laser'
export type Style = { color: string; width: number }

export const WRITE_PAUSE_MS = 1500
const NEAR_UNITS = 70
/** A stroke longer than this continues in a new object, so no single object grows too large. */
export const MAX_POINTS = 3000

export const isFigure = (tool: Tool): tool is LineKind => ['line', 'arrow', 'rect', 'ellipse'].includes(tool)
export const isStroke = (tool: Tool) => tool === 'pen' || tool === 'highlighter' || tool === 'area'

const round = (value: number) => Math.round(value * 10) / 10

export function startShape(tool: Tool, style: Style, at: Point): Shape | null {
  const x = round(at.x)
  const y = round(at.y)
  if (isFigure(tool)) return { type: tool, color: style.color, width: style.width, x1: x, y1: y, x2: x, y2: y }
  if (!isStroke(tool)) return null
  const path: PathShape['tool'] = tool === 'area' ? 'eraser' : tool === 'highlighter' ? 'highlighter' : 'pen'
  const scale = path === 'eraser' ? 8 : path === 'highlighter' ? 5 : 1
  return { type: 'path', tool: path, color: style.color, width: style.width * scale, points: [x, y] }
}

export function extendShape(shape: Shape, to: Point): Shape {
  const x = round(to.x)
  const y = round(to.y)
  if (shape.type === 'path') return { ...shape, points: [...shape.points, x, y] }
  if (shape.type === 'text' || shape.type === 'image') return shape
  return { ...shape, x2: x, y2: y }
}

export type Written = { group: string; box: Box; at: number }

/** Joins a new stroke to the word being written: soon after the last stroke and close to it. */
export function wordGroup(previous: Written | null, box: Box, startedAt: number, id: string): string {
  const joins = previous !== null && startedAt - previous.at < WRITE_PAUSE_MS
    && overlaps(grow(previous.box, NEAR_UNITS), box)
  return joins ? previous.group : id
}

/** Strokes the eraser passed over. People who are not the host erase only their own. */
export function erasable(items: BoardItem[], at: Point, reach: number, mine: (item: BoardItem) => boolean): BoardOperation[] {
  const hit = topItemAt(items.filter(mine), at, reach)
  return hit ? [{ op: 'delete', id: hit.id }] : []
}

export type Drag =
  | { kind: 'move'; start: Point; items: BoardItem[] }
  | { kind: 'resize'; start: Point; items: BoardItem[]; box: Box }
  | { kind: 'marquee'; start: Point }

export const selectionBox = (items: BoardItem[]) => unionBox(items.map((item) => bounds(item.data)))

/** What a press with the select tool begins: resize by the corner, move a selection, or box-select. */
export function beginSelect(
  items: BoardItem[], selected: BoardItem[], at: Point, reach: number,
): { drag: Drag; selected: BoardItem[] } {
  const box = selectionBox(selected)
  if (box && Math.hypot(at.x - box.x - box.width, at.y - box.y - box.height) <= reach * 2) {
    return { drag: { kind: 'resize', start: at, items: selected, box }, selected }
  }
  const inside = box && at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height
  if (inside) return { drag: { kind: 'move', start: at, items: selected }, selected }
  const hit = topItemAt(items, at, reach)
  if (!hit) return { drag: { kind: 'marquee', start: at }, selected: [] }
  const group = groupOf(items, hit)
  return { drag: { kind: 'move', start: at, items: group }, selected: group }
}

export function dragged(drag: Drag, to: Point): BoardItem[] {
  if (drag.kind === 'marquee') return []
  if (drag.kind === 'move') {
    return drag.items.map((item) => ({ ...item, data: translate(item.data, to.x - drag.start.x, to.y - drag.start.y) }))
  }
  const { box } = drag
  const factor = Math.max(0.1, (to.x - box.x) / Math.max(1, box.width))
  const heightFactor = Math.max(0.1, (to.y - box.y) / Math.max(1, box.height))
  const target = { x: box.x, y: box.y, width: box.width * factor, height: box.height * heightFactor }
  return drag.items.map((item) => ({ ...item, data: remap(item.data, box, target) }))
}

export const marqueeSelection = (items: BoardItem[], from: Point, to: Point) =>
  items.filter((item) => !(item.data.type === 'path' && item.data.tool === 'eraser')
    && overlaps(boxFrom(from, to), bounds(item.data)))

export const putOps = (items: BoardItem[]): BoardOperation[] =>
  items.map((item) => ({ op: 'put', id: item.id, layer: item.layer, data: item.data }))

export const deleteOps = (items: BoardItem[]): BoardOperation[] => items.map((item) => ({ op: 'delete', id: item.id }))

export const newItem = (layer: string, data: Shape): BoardItem =>
  ({ id: newItemId(), layer, author: '', position: Number.MAX_SAFE_INTEGER, data })
