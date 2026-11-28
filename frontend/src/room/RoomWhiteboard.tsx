import { useEffect, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import type { RoomRole, WhiteboardStroke } from './roomTypes'
import RoomWhiteboardNav, { type BoardTool } from './RoomWhiteboardNav'
import { useWhiteboardView } from './useWhiteboardView'
import { useWhiteboardGestures } from './useWhiteboardGestures'
import { drawBoard } from './whiteboardDraw'
import { ZOOM_STEP } from './whiteboardView'
import './room-whiteboard.css'

type Props = {
  role: RoomRole
  strokes: WhiteboardStroke[]
  onAddStroke: (stroke: WhiteboardStroke) => void
  onClear: () => void
  onClose?: () => void
}

const COLORS = ['#38bdf8', '#facc15', '#4ade80', '#f87171', '#ffffff']

export default function RoomWhiteboard({ role, strokes, onAddStroke, onClear, onClose }: Props) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [color, setColor] = useState(COLORS[0])
  const [tool, setTool] = useState<BoardTool>('pen')
  const isHost = role === 'host'
  const canDraw = isHost && tool === 'pen'
  const board = useWhiteboardView(canvas, strokes)
  const handlers = useWhiteboardGestures({ canvas, board, canDraw, color, onAddStroke })
  const { view, size } = board

  useEffect(() => {
    if (canvas) drawBoard(canvas, size, view, strokes)
  }, [canvas, size, view.scale, view.x, view.y, strokes])

  return (
    <section className="room-whiteboard-card" aria-label="السبورة المشتركة">
      <div className="room-whiteboard-head">
        <strong className="room-wb-title">السبورة المشتركة</strong>
        <div className="room-wb-tools">
          {isHost && (
            <>
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`لون ${c}`}
                  aria-pressed={color === c}
                  className={`room-wb-color ${color === c ? 'active' : ''}`}
                  style={{ backgroundColor: c }}
                  onClick={() => { setColor(c); setTool('pen') }}
                />
              ))}
              <button
                type="button"
                className="secondary-button compact-button room-wb-clear"
                aria-label="مسح السبورة"
                title="مسح السبورة"
                onClick={onClear}
              >
                <Trash2 size={14} /> <span className="room-wb-clear-text">مسح السبورة</span>
              </button>
            </>
          )}
          {onClose && (
            <button type="button" className="icon-button room-wb-close" aria-label="إغلاق السبورة" onClick={onClose}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="room-wb-canvas-wrap">
        <canvas
          ref={setCanvas}
          className={`room-whiteboard-canvas${canDraw ? '' : ' is-moving'}`}
          tabIndex={0}
          aria-label="لوحة الرسم. اسحب للتحريك، واستخدم عجلة الفأرة أو إصبعين للتكبير."
          {...handlers}
        />
        <RoomWhiteboardNav
          scale={view.scale}
          onZoomIn={() => board.zoom(ZOOM_STEP)}
          onZoomOut={() => board.zoom(1 / ZOOM_STEP)}
          onReset={board.reset}
          tool={isHost ? tool : undefined}
          onTool={isHost ? setTool : undefined}
        />
      </div>
    </section>
  )
}
