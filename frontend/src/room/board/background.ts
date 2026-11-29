import type { CSSProperties } from 'react'
import type { RoomState } from '../live/roomState'
import type { View } from './view'

/** Distance between grid lines in board units. */
const CELL = 60
const NAMED: Record<string, string> = { white: '#ffffff', dark: '#111827' }

export const backgroundColor = (background: string) => NAMED[background] ?? background

/** The colour and the grid sit behind the transparent canvas and follow the view. */
export function backgroundStyle(board: RoomState['board'], view: View): CSSProperties {
  const color = backgroundColor(board.background)
  if (board.pattern === 'none') return { backgroundColor: color }
  let cell = CELL * view.scale
  // Zoomed far out the lines would merge, so every fifth one is kept.
  while (cell < 14) cell *= 5
  const ink = board.background === 'white' ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.18)'
  const image = board.pattern === 'grid'
    ? `linear-gradient(to right, ${ink} 1px, transparent 1px), linear-gradient(to bottom, ${ink} 1px, transparent 1px)`
    : `radial-gradient(circle at 1px 1px, ${ink} 1.6px, transparent 2px)`
  return {
    backgroundColor: color,
    backgroundImage: image,
    backgroundSize: `${cell}px ${cell}px`,
    backgroundPosition: `${(-view.x * view.scale) % cell}px ${(-view.y * view.scale) % cell}px`,
  }
}
