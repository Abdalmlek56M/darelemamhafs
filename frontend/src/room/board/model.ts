/** Everything that can be on the board or drawn over a shared screen, in board units. */
export type PathShape = {
  type: 'path'
  tool: 'pen' | 'highlighter' | 'eraser'
  color: string
  width: number
  points: number[]
  /** Strokes written together are picked up together. */
  group?: string
}
export type LineKind = 'line' | 'arrow' | 'rect' | 'ellipse'
export type LineShape = { type: LineKind; color: string; width: number; x1: number; y1: number; x2: number; y2: number; group?: string }
export type TextShape = { type: 'text'; color: string; size: number; x: number; y: number; text: string; group?: string }
export type ImageShape = { type: 'image'; assetId: string; x: number; y: number; w: number; h: number; group?: string }
export type Shape = PathShape | LineShape | TextShape | ImageShape

export type BoardItem = { id: string; layer: string; author: string; position: number; data: Shape }

/** As the server sends it: a deleted object has no data worth reading. */
export type BoardObject = BoardItem & { deleted: boolean }
export type BoardChanges = { rev: number; objects: BoardObject[] }

export type BoardOperation =
  | { op: 'put'; id: string; layer: string; data: Shape }
  | { op: 'delete'; id: string }

export const BOARD_LAYER = 'board'
export const screenLayer = (trackSid: string) => `screen:${trackSid.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60)}`

export const newItemId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
