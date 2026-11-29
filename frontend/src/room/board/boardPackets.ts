import type { Point } from './geometry'
import type { BoardObject, PathShape, Shape } from './model'

/** Drawing in progress travels between devices; the saved board comes from the server. */
export type LivePacket =
  /** New points of a stroke (from index `from`), or the current outline of a figure. */
  | { type: 'wb-live'; layer: string; id: string; data: Shape; from: number }
  /** The finished object, shown at once while it is being saved. */
  | { type: 'wb-live-end'; layer: string; id: string; data: Shape }
  | { type: 'wb-laser'; layer: string; x: number; y: number }

export type BoardMessage = { type: 'board'; rev: number; objects?: BoardObject[] }

export const LIVE_INTERVAL_MS = 40

/** The packet that carries what is new since `sent` numbers of a stroke were sent. */
export function livePacket(layer: string, id: string, data: Shape, sent: number): { packet: LivePacket; sent: number } {
  if (data.type !== 'path') return { packet: { type: 'wb-live', layer, id, data, from: 0 }, sent: 0 }
  return {
    packet: { type: 'wb-live', layer, id, data: { ...data, points: data.points.slice(sent) }, from: sent },
    sent: data.points.length,
  }
}

/** Adds a packet to the preview of one object; points that were already received are replaced. */
export function mergeLive(known: Shape | undefined, data: Shape, from: number): Shape {
  if (data.type !== 'path' || from === 0) return data
  const before = known?.type === 'path' ? (known as PathShape).points.slice(0, from) : []
  return { ...data, points: [...before, ...data.points] }
}

export type Laser = Point & { layer: string; at: number }
export const LASER_MS = 1200
/** A preview nobody confirmed (refused, or the writer left) disappears. */
export const PREVIEW_MS = 8000
