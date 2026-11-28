import { WORLD, type Size, type View } from './whiteboardView'
import type { WhiteboardStroke } from './roomTypes'

const SHEET_COLOR = '#09101d'

export function drawLine(ctx: CanvasRenderingContext2D, { points, color, width }: Omit<WhiteboardStroke, 'id'>) {
  if (points.length < 4) return
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.stroke()
}

/** Paints the sheet and every line through the current view, sharp on high-density screens. */
export function drawBoard(
  canvas: HTMLCanvasElement, size: Size, view: View,
  lines: Omit<WhiteboardStroke, 'id'>[], density = window.devicePixelRatio || 1,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const width = Math.round(size.width * density)
  const height = Math.round(size.height * density)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const k = density * view.scale
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k)
  ctx.fillStyle = SHEET_COLOR
  ctx.fillRect(0, 0, WORLD.width, WORLD.height)
  for (const line of lines) drawLine(ctx, line)
}
