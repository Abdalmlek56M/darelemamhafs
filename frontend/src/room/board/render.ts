import { bounds, LINE_HEIGHT, type Box } from './geometry'
import type { LineShape, PathShape, Shape } from './model'
import type { Size, View } from './view'

export type ImageSource = (assetId: string) => CanvasImageSource | null

/** A smooth curve through the recorded points, so fast strokes do not look broken. */
function tracePath(ctx: CanvasRenderingContext2D, points: number[]) {
  ctx.moveTo(points[0], points[1])
  if (points.length < 4) { ctx.lineTo(points[0] + 0.1, points[1]); return }
  for (let i = 2; i + 3 < points.length; i += 2) {
    ctx.quadraticCurveTo(points[i], points[i + 1], (points[i] + points[i + 2]) / 2, (points[i + 1] + points[i + 3]) / 2)
  }
  ctx.lineTo(points[points.length - 2], points[points.length - 1])
}

function drawPath(ctx: CanvasRenderingContext2D, shape: PathShape) {
  if (shape.points.length < 2) return
  if (shape.tool === 'eraser') ctx.globalCompositeOperation = 'destination-out'
  if (shape.tool === 'highlighter') ctx.globalAlpha = 0.35
  ctx.strokeStyle = shape.tool === 'eraser' ? '#000' : shape.color
  ctx.lineWidth = shape.width
  ctx.beginPath()
  tracePath(ctx, shape.points)
  ctx.stroke()
}

function drawFigure(ctx: CanvasRenderingContext2D, { type, color, width, x1, y1, x2, y2 }: LineShape) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  if (type === 'rect') ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
  else if (type === 'ellipse') {
    ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2)
  } else {
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    if (type === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1)
      const head = Math.max(14, width * 4)
      for (const side of [-1, 1]) {
        ctx.moveTo(x2, y2)
        ctx.lineTo(x2 - head * Math.cos(angle + side * 0.45), y2 - head * Math.sin(angle + side * 0.45))
      }
    }
  }
  ctx.stroke()
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, images: ImageSource) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (shape.type === 'path') drawPath(ctx, shape)
  else if (shape.type === 'image') {
    const picture = images(shape.assetId)
    if (picture) ctx.drawImage(picture, shape.x, shape.y, shape.w, shape.h)
    else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)'
      ctx.fillRect(shape.x, shape.y, shape.w, shape.h)
    }
  } else if (shape.type === 'text') {
    ctx.fillStyle = shape.color
    ctx.font = `600 ${shape.size}px Cairo, Tahoma, sans-serif`
    ctx.textBaseline = 'top'
    ctx.textAlign = 'right'
    ctx.direction = 'rtl'
    shape.text.split('\n').forEach((line, i) => ctx.fillText(line, shape.x, shape.y + i * shape.size * LINE_HEIGHT))
  } else drawFigure(ctx, shape)
  ctx.restore()
}

export type Overlay = { selection: Box | null; marquee: Box | null; lasers: { x: number; y: number }[] }

/** Selection frame, marquee and laser dots sit above the drawing and are never exported. */
function drawOverlay(ctx: CanvasRenderingContext2D, view: View, overlay: Overlay) {
  const px = 1 / view.scale
  ctx.save()
  ctx.lineWidth = 1.5 * px
  ctx.strokeStyle = '#0ea5e9'
  ctx.setLineDash([6 * px, 4 * px])
  for (const box of [overlay.selection, overlay.marquee]) if (box) ctx.strokeRect(box.x, box.y, box.width, box.height)
  ctx.setLineDash([])
  if (overlay.selection) {
    ctx.fillStyle = '#0ea5e9'
    const { x, y, width, height } = overlay.selection
    ctx.fillRect(x + width - 7 * px, y + height - 7 * px, 14 * px, 14 * px)
  }
  ctx.fillStyle = '#ef4444'
  ctx.shadowColor = '#ef4444'
  ctx.shadowBlur = 16
  for (const dot of overlay.lasers) {
    ctx.beginPath()
    ctx.arc(dot.x, dot.y, 6 * px, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/** Redraws a canvas: transparent, so the background behind it shows through erased areas. */
export function drawScene(
  canvas: HTMLCanvasElement, size: Size, view: View, shapes: Shape[], images: ImageSource, overlay: Overlay,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.min(3, window.devicePixelRatio || 1)
  const width = Math.round(size.width * ratio)
  const height = Math.round(size.height * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.setTransform(view.scale * ratio, 0, 0, view.scale * ratio, -view.x * view.scale * ratio, -view.y * view.scale * ratio)
  for (const shape of shapes) drawShape(ctx, shape, images)
  drawOverlay(ctx, view, overlay)
}

/** The whole drawing on its background, as a PNG. */
export function exportPng(shapes: Shape[], images: ImageSource, background: string): Promise<Blob | null> {
  const boxes = shapes.map(bounds)
  const left = Math.min(0, ...boxes.map((b) => b.x)) - 40
  const top = Math.min(0, ...boxes.map((b) => b.y)) - 40
  const width = Math.max(1200, ...boxes.map((b) => b.x + b.width)) + 40 - left
  const height = Math.max(800, ...boxes.map((b) => b.y + b.height)) + 40 - top
  const scale = Math.min(1, 4000 / Math.max(width, height))
  const drawing = document.createElement('canvas')
  drawing.width = Math.round(width * scale)
  drawing.height = Math.round(height * scale)
  const ink = drawing.getContext('2d')
  if (!ink) return Promise.resolve(null)
  ink.setTransform(scale, 0, 0, scale, -left * scale, -top * scale)
  for (const shape of shapes) drawShape(ink, shape, images)

  const result = document.createElement('canvas')
  result.width = drawing.width
  result.height = drawing.height
  const page = result.getContext('2d')
  if (!page) return Promise.resolve(null)
  page.fillStyle = background
  page.fillRect(0, 0, result.width, result.height)
  page.drawImage(drawing, 0, 0)
  return new Promise((resolve) => result.toBlob(resolve, 'image/png'))
}
