import {
  ArrowUpRight, Circle, Eraser, Hand, Highlighter, Minus, MousePointer2, Pencil, Redo2, Square, SquareDashed,
  Target, Type, Undo2,
} from 'lucide-react'
import type { Style, Tool } from './tools'

const TOOLS: { id: Tool; label: string; Icon: typeof Pencil }[] = [
  { id: 'move', label: 'تحريك', Icon: Hand },
  { id: 'select', label: 'تحديد ونقل', Icon: MousePointer2 },
  { id: 'pen', label: 'قلم', Icon: Pencil },
  { id: 'highlighter', label: 'قلم تظليل', Icon: Highlighter },
  { id: 'eraser', label: 'ممحاة العناصر', Icon: Eraser },
  { id: 'area', label: 'ممحاة المساحة', Icon: SquareDashed },
  { id: 'text', label: 'نص', Icon: Type },
  { id: 'line', label: 'خط', Icon: Minus },
  { id: 'arrow', label: 'سهم', Icon: ArrowUpRight },
  { id: 'rect', label: 'مستطيل', Icon: Square },
  { id: 'ellipse', label: 'دائرة', Icon: Circle },
  { id: 'laser', label: 'مؤشر ليزر', Icon: Target },
]

export const COLORS = ['#111827', '#ffffff', '#0ea5e9', '#16a34a', '#facc15', '#ef4444', '#a855f7']
const WIDTHS = [{ value: 2, label: 'رفيع' }, { value: 4, label: 'متوسط' }, { value: 8, label: 'عريض' }]

type Props = {
  tool: Tool
  style: Style
  onTool: (tool: Tool) => void
  onStyle: (style: Style) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  /** Tools this surface does not offer. */
  hidden?: Tool[]
}

/** Tools, colours and thickness; scrolls sideways on a phone. */
export default function BoardToolbar({ tool, style, onTool, onStyle, onUndo, onRedo, canUndo, canRedo, hidden = [] }: Props) {
  return (
    <div className="room-board-toolbar" role="toolbar" aria-label="أدوات الرسم">
      <div className="room-board-group">
        {TOOLS.filter((item) => !hidden.includes(item.id)).map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-label={label} title={label} aria-pressed={tool === id} onClick={() => onTool(id)}>
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="room-board-group">
        <button type="button" aria-label="تراجع" title="تراجع" disabled={!canUndo} onClick={onUndo}><Undo2 size={18} aria-hidden="true" /></button>
        <button type="button" aria-label="إعادة" title="إعادة" disabled={!canRedo} onClick={onRedo}><Redo2 size={18} aria-hidden="true" /></button>
      </div>
      <div className="room-board-group">
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className="room-board-color"
            aria-label={`لون ${color}`}
            aria-pressed={style.color === color}
            style={{ backgroundColor: color }}
            onClick={() => onStyle({ ...style, color })}
          />
        ))}
        <input
          type="color"
          className="room-board-picker"
          aria-label="لون آخر"
          value={style.color}
          onChange={(e) => onStyle({ ...style, color: e.target.value })}
        />
      </div>
      <div className="room-board-group">
        {WIDTHS.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-label={`سمك ${item.label}`}
            title={item.label}
            aria-pressed={style.width === item.value}
            onClick={() => onStyle({ ...style, width: item.value })}
          >
            <span className="room-board-dot" style={{ width: item.value + 4, height: item.value + 4 }} />
          </button>
        ))}
      </div>
    </div>
  )
}
