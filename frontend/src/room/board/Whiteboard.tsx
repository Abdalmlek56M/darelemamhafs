import { useEffect, useRef, useState } from 'react'
import { Crosshair, Download, EyeOff, ImagePlus, Maximize2, Minimize2, Settings2, SlidersHorizontal, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import RoomConfirmDialog from '../RoomConfirmDialog'
import { useFullscreen } from '../useFullscreen'
import type { RoomState, RoomStateChange } from '../live/roomState'
import BoardSettings from './BoardSettings'
import BoardSurface from './BoardSurface'
import BoardToolbar from './BoardToolbar'
import { BOARD_LAYER } from './model'
import type { Tool } from './tools'
import type { Board } from './useBoard'
import { useBoardFiles } from './useBoardFiles'
import { useBoardViewport } from './useBoardViewport'
import { zoomAt, ZOOM_STEP } from './view'
import type { Room } from 'livekit-client'
import { backgroundStyle } from './background'
import { useWhiteboardRecording } from './useWhiteboardRecording'
import '../room-whiteboard.css'

type Props = {
  board: Board
  state: RoomState
  isHost: boolean
  canDraw: boolean
  canAddFiles: boolean
  /** True when the host should automatically stream the whiteboard canvas for server recording. */
  recordCanvas?: boolean
  room?: Room | null
  onChange: (change: RoomStateChange) => void
  onNotice: (message: string) => void
  /** The host closes the board for everyone; anyone else only hides it. */
  onClose?: () => void
}

export default function Whiteboard({ board, state, isHost, canDraw, canAddFiles, recordCanvas = false, room = null, onChange, onNotice, onClose }: Props) {
  const cardRef = useRef<HTMLElement>(null)
  const { fullscreen, toggleFullscreen } = useFullscreen(cardRef)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState<string | null>(null)
  const [width, setWidth] = useState(4)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [toolbarOpen, setToolbarOpen] = useState(true)
  const [confirmClear, setConfirmClear] = useState(false)
  const items = board.layer(BOARD_LAYER)
  const viewport = useBoardViewport(canvas, items)
  const files = useBoardFiles(board, viewport, onNotice)
  const dark = state.board.background !== 'white'
  const style = { color: color ?? (dark ? '#ffffff' : '#111827'), width }

  useWhiteboardRecording({
    active: Boolean(recordCanvas && isHost),
    canvas,
    background: state.board.background,
    room,
  })

  // The wheel zooms the board instead of scrolling the page.
  useEffect(() => {
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top }
      viewport.move((view) => (e.shiftKey
        ? { ...view, x: view.x + (e.deltaY + e.deltaX) / view.scale }
        : zoomAt(view, e.deltaY < 0 ? 1.1 : 1 / 1.1, anchor)))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [canvas, viewport.move])

  return (
    <section ref={cardRef} className={`room-whiteboard-card${fullscreen ? ' is-fullscreen' : ''}`} aria-label="السبورة المشتركة">
      <div className="room-whiteboard-head">
        <strong className="room-wb-title">السبورة المشتركة</strong>
        <div className="room-wb-tools">
          {canAddFiles && (
            <label className="secondary-button compact-button room-board-file" title="إضافة صورة أو PDF">
              <ImagePlus size={15} /> <span>{files.busy ? 'جارٍ الرفع…' : 'صورة / PDF'}</span>
              <input type="file" accept="image/*,application/pdf" disabled={files.busy} onChange={files.onPick} />
            </label>
          )}
          {canDraw && (
            <button
              type="button"
              className="secondary-button compact-button"
              aria-label={toolbarOpen ? 'إخفاء أدوات الرسم' : 'إظهار أدوات الرسم'}
              title={toolbarOpen ? 'إخفاء أدوات الرسم' : 'إظهار أدوات الرسم'}
              aria-pressed={!toolbarOpen}
              onClick={() => setToolbarOpen((v) => !v)}
            >
              {toolbarOpen ? <EyeOff size={15} /> : <SlidersHorizontal size={15} />}
            </button>
          )}
          <button
            type="button"
            className="secondary-button compact-button"
            aria-label={fullscreen ? 'خروج من ملء الشاشة' : 'ملء الشاشة'}
            title={fullscreen ? 'خروج من ملء الشاشة' : 'ملء الشاشة'}
            onClick={() => void toggleFullscreen()}
          >
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button type="button" className="secondary-button compact-button" aria-label="حفظ كصورة" title="حفظ كصورة" onClick={() => void files.download(state.board.background)}>
            <Download size={15} />
          </button>
          {isHost && (
            <>
              <button type="button" className="secondary-button compact-button" aria-label="إعدادات السبورة" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((v) => !v)}>
                <Settings2 size={15} />
              </button>
              <button type="button" className="secondary-button compact-button" aria-label="مسح السبورة" title="مسح السبورة" onClick={() => setConfirmClear(true)}>
                <Trash2 size={15} />
              </button>
            </>
          )}
          {onClose && (
            <button type="button" className="icon-button" aria-label="إغلاق السبورة" onClick={onClose}><X size={16} /></button>
          )}
        </div>
      </div>
      {isHost && settingsOpen && <BoardSettings state={state} onChange={onChange} />}
      {canDraw ? (
        toolbarOpen && (
          <BoardToolbar
            tool={tool} style={style}
            onTool={(next) => { setTool(next); if (next !== 'move') viewport.hold() }}
            onStyle={(next) => { setColor(next.color); setWidth(next.width) }}
            onUndo={board.undo} onRedo={board.redo} canUndo={board.canUndo} canRedo={board.canRedo}
          />
        )
      ) : (
        <p className="room-board-note" role="status">تشاهد السبورة. الرسم متاح عندما يسمح لك المضيف.</p>
      )}
      <div className="room-wb-canvas-wrap" style={backgroundStyle(state.board, viewport.view)}>
        <BoardSurface
          canvas={canvas} onCanvas={setCanvas} size={viewport.size}
          label="لوحة الرسم. اسحب بأداة التحريك أو بإصبعين، واستخدم عجلة الفأرة للتكبير."
          board={board} layer={BOARD_LAYER} tool={tool} style={style} writable={canDraw} ownsAll={isHost}
          view={viewport.view} onMove={viewport.move}
        />
        <div className="room-wb-nav" role="group" aria-label="تكبير وتصغير">
          <button type="button" aria-label="تصغير" onClick={() => viewport.zoom(1 / ZOOM_STEP)}><ZoomOut size={17} /></button>
          <span className="room-wb-zoom">{Math.round(viewport.view.scale * 100)}%</span>
          <button type="button" aria-label="تكبير" onClick={() => viewport.zoom(ZOOM_STEP)}><ZoomIn size={17} /></button>
          <button type="button" className="room-wb-reset" aria-label="توسيط السبورة" title="إعادة توسيط السبورة وتعديل التكبير" onClick={viewport.reset}><Crosshair size={16} /><span>توسيط</span></button>
        </div>
      </div>
      {confirmClear && (
        <RoomConfirmDialog
          title="مسح السبورة؟"
          message="سيُمسح كل ما على السبورة عند الجميع."
          confirmLabel="تأكيد المسح"
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => { setConfirmClear(false); board.clear(BOARD_LAYER) }}
        />
      )}
    </section>
  )
}
