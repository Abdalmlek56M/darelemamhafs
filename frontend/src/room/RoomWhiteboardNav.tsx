import { Hand, Maximize, Pencil, ZoomIn, ZoomOut } from 'lucide-react'

export type BoardTool = 'pen' | 'hand'

type Props = {
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
  onReset: () => void
  /** Present for whoever may draw: switches between drawing and moving the board. */
  tool?: BoardTool
  onTool?: (tool: BoardTool) => void
}

const TOOLS = [
  { id: 'pen', label: 'القلم', Icon: Pencil },
  { id: 'hand', label: 'تحريك السبورة', Icon: Hand },
] as const

/** The floating bar on the board: drawing or moving, zoom and "show everything". */
export default function RoomWhiteboardNav({ scale, onZoomIn, onZoomOut, onReset, tool, onTool }: Props) {
  return (
    <div className="room-wb-nav" role="toolbar" aria-label="تحريك السبورة وتكبيرها">
      {tool && onTool && TOOLS.map(({ id, label, Icon }) => (
        <button key={id} type="button" aria-label={label} title={label} aria-pressed={tool === id} onClick={() => onTool(id)}>
          <Icon size={18} />
        </button>
      ))}
      <button type="button" aria-label="تصغير" title="تصغير" onClick={onZoomOut}><ZoomOut size={18} /></button>
      <output className="room-wb-zoom" aria-label="نسبة التكبير">{Math.round(scale * 100)}%</output>
      <button type="button" aria-label="تكبير" title="تكبير" onClick={onZoomIn}><ZoomIn size={18} /></button>
      <button type="button" className="room-wb-reset" onClick={onReset}><Maximize size={18} /> <span>إظهار الكل</span></button>
    </div>
  )
}
