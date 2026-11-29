import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import BoardTextEditor from './BoardTextEditor'
import { drawScene } from './render'
import { newItemId } from './model'
import { selectionBox } from './tools'
import { useBoardInput, type SurfaceParams } from './useBoardInput'
import type { Point } from './geometry'
import { toScreen, type Size } from './view'

type Props = Omit<SurfaceParams, 'onTextAt'> & {
  canvas: HTMLCanvasElement | null
  onCanvas: (canvas: HTMLCanvasElement | null) => void
  size: Size
  label: string
}

/** One drawing surface: the picture of a layer, and everything the pointer does on it. */
export default function BoardSurface({ canvas, onCanvas, size, label, ...params }: Props) {
  const [textAt, setTextAt] = useState<Point | null>(null)
  const input = useBoardInput({ ...params, onTextAt: setTextAt })
  const { board, layer, view, tool, writable, style } = params
  const { draft, moved, erased, marquee, selection } = input

  useEffect(() => {
    if (!canvas) return
    const overrides = new Map(moved.map((item) => [item.id, item.data]))
    const shapes = board.layer(layer)
      .filter((item) => !erased.has(item.id) && item.id !== draft?.id)
      .map((item) => overrides.get(item.id) ?? item.data)
    if (draft) shapes.push(draft.shape)
    drawScene(canvas, size, view, shapes, board.images.source, {
      selection: selectionBox(moved.length > 0 ? moved : selection),
      marquee,
      lasers: [...board.lasers.values()].filter((laser) => laser.layer === layer),
    })
  })

  const cursor = !writable || tool === 'move' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair'

  return (
    <>
      <canvas
        ref={onCanvas}
        className="room-board-canvas"
        style={{ cursor }}
        tabIndex={0}
        aria-label={label}
        onKeyDown={(e) => {
          if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length > 0) input.removeSelected()
          else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { if (e.shiftKey) board.redo(); else board.undo() }
          else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') board.redo()
          else return
          e.preventDefault()
        }}
        {...input.handlers}
      />
      {selection.length > 0 && (
        <button type="button" className="room-board-delete danger-button compact-button" onClick={input.removeSelected}>
          <Trash2 size={14} /> حذف المحدد
        </button>
      )}
      {textAt && writable && (
        <BoardTextEditor
          at={toScreen(view, textAt)}
          color={style.color}
          onCancel={() => setTextAt(null)}
          onDone={(text) => {
            setTextAt(null)
            const data = {
              type: 'text' as const, color: style.color, size: Math.round(style.width * 6 + 14),
              x: Math.round(textAt.x), y: Math.round(textAt.y), text,
            }
            board.perform([{ op: 'put', id: newItemId(), layer, data }])
          }}
        />
      )}
    </>
  )
}
