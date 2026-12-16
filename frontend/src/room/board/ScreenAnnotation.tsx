import { useEffect, useState } from 'react'
import { EyeOff, PenLine, SlidersHorizontal, Trash2, X } from 'lucide-react'
import BoardSurface from './BoardSurface'
import BoardToolbar from './BoardToolbar'
import { screenLayer } from './model'
import type { Tool } from './tools'
import type { Board } from './useBoard'
import { useElementSize } from './useBoardViewport'
import '../room-whiteboard.css'

/** Annotations use a page this wide, laid over the shared picture whatever its size on screen. */
export const PAGE_WIDTH = 1000

/** Where a picture of `video` proportions sits inside `box` when shown whole and centred. */
export function containedRect(box: { width: number; height: number }, video: { width: number; height: number }) {
  const scale = Math.min(box.width / video.width, box.height / video.height)
  const width = video.width * scale
  const height = video.height * scale
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height }
}

function useVideoSize(host: HTMLElement | null) {
  const [size, setSize] = useState({ width: 16, height: 9 })
  useEffect(() => {
    const video = host?.parentElement?.querySelector('video')
    if (!video) return
    const read = () => { if (video.videoWidth) setSize({ width: video.videoWidth, height: video.videoHeight }) }
    read()
    video.addEventListener('resize', read)
    video.addEventListener('loadedmetadata', read)
    return () => {
      video.removeEventListener('resize', read)
      video.removeEventListener('loadedmetadata', read)
    }
  }, [host])
  return size
}

type Props = { board: Board; trackSid: string; canAnnotate: boolean; isHost: boolean }

/** The drawing layer over one shared screen; each share starts with a clean one. */
export default function ScreenAnnotation({ board, trackSid, canAnnotate, isHost }: Props) {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [toolbarOpen, setToolbarOpen] = useState(true)
  const [tool, setTool] = useState<Tool>('pen')
  const [style, setStyle] = useState({ color: '#ef4444', width: 4 })
  const box = useElementSize(host)
  const rect = containedRect(box, useVideoSize(host))
  const layer = screenLayer(trackSid)
  const items = board.layer(layer)
  const myItems = isHost ? items : items.filter((item) => item.author === board.selfId())
  const hasClearable = myItems.length > 0
  const writable = canAnnotate && drawing

  const clearLayer = () => {
    if (isHost) {
      board.clear(layer)
      return
    }
    if (myItems.length > 0) {
      board.perform(myItems.map((item) => ({ op: 'delete' as const, id: item.id })))
    }
  }

  return (
    <div ref={setHost} className="room-annotate">
      <div className={`room-annotate-page${writable ? ' is-drawing' : ''}`} style={rect}>
        <BoardSurface
          canvas={canvas} onCanvas={setCanvas} size={{ width: rect.width, height: rect.height }}
          label="الرسم فوق الشاشة المشتركة" board={board} layer={layer} tool={tool} style={style}
          writable={writable} ownsAll={isHost} view={{ scale: rect.width / PAGE_WIDTH, x: 0, y: 0 }}
        />
      </div>
      {writable && (
        toolbarOpen ? (
          <div className="room-annotate-tools">
            <BoardToolbar
              tool={tool} style={style} onTool={setTool} onStyle={setStyle}
              onUndo={board.undo} onRedo={board.redo} canUndo={board.canUndo} canRedo={board.canRedo}
              hidden={['move']}
            />
            {hasClearable && (
              <button
                type="button"
                className="secondary-button compact-button room-annotate-clear"
                title={isHost ? 'مسح كل الرسومات فوق الشاشة' : 'مسح رسوماتي'}
                onClick={clearLayer}
              >
                <Trash2 size={14} /> {isHost ? 'مسح الكل' : 'مسح رسوماتي'}
              </button>
            )}
            <button
              type="button"
              className="secondary-button compact-button room-annotate-clear"
              aria-label="إخفاء الأدوات"
              title="إخفاء شريط الأدوات"
              onClick={() => setToolbarOpen(false)}
            >
              <EyeOff size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="secondary-button compact-button room-annotate-show-tools"
            onClick={() => setToolbarOpen(true)}
          >
            <SlidersHorizontal size={14} /> إظهار الأدوات
          </button>
        )
      )}
      {canAnnotate && (
        <div className="room-annotate-actions">
          <button type="button" className="room-annotate-toggle primary-button compact-button" aria-pressed={drawing} onClick={() => setDrawing((v) => !v)}>
            {drawing ? <X size={14} /> : <PenLine size={14} />} {drawing ? 'إنهاء الرسم' : 'ارسم على الشاشة'}
          </button>
          {!drawing && hasClearable && (
            <button type="button" className="secondary-button compact-button room-annotate-clear" onClick={clearLayer}>
              <Trash2 size={14} /> {isHost ? 'مسح الرسومات' : 'مسح رسوماتي'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
