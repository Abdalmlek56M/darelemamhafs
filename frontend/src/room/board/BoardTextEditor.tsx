import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import type { Point } from './geometry'

type Props = {
  /** Where on the surface the text starts (its right edge, as Arabic grows leftwards). */
  at: Point
  color: string
  onDone: (text: string) => void
  onCancel: () => void
}

/** A small box for typing a piece of text onto the board. */
export default function BoardTextEditor({ at, color, onDone, onCancel }: Props) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  // Focus after the pointer event that opened the box has finished.
  useEffect(() => {
    const timer = window.setTimeout(() => ref.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [])
  const finish = () => (text.trim() ? onDone(text.trim()) : onCancel())

  return (
    <div className="room-board-text" style={{ insetBlockStart: Math.max(4, at.y), left: Math.max(150, at.x) }}>
      <textarea
        ref={ref}
        rows={2}
        maxLength={1000}
        dir="auto"
        aria-label="نص على السبورة"
        placeholder="اكتب هنا…"
        style={{ borderColor: color }}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel()
          else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish() }
        }}
      />
      <div>
        <button type="button" className="primary-button compact-button" aria-label="إضافة النص" onClick={finish}><Check size={14} /></button>
        <button type="button" className="secondary-button compact-button" aria-label="إلغاء النص" onClick={onCancel}><X size={14} /></button>
      </div>
    </div>
  )
}
