import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'

type Props = { title: string; /** What is filtered now ("كل الحلقات" when nothing). Shown on the closed phone button. */ summary: string; active: boolean; children: ReactNode; className?: string }

/** Filters stay open on wide screens; on phones they sit behind one button so the list starts on the first screen. */
export default function FilterPanel({ title, summary, active, children, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  return <div className={'filter-panel glass ' + className + (open ? ' fp-open' : '') + (active ? ' fp-active' : '')}>
    <button type="button" className="fp-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((value) => !value)}>
      <SlidersHorizontal size={16}/><strong>{title}</strong><span className="fp-summary">{summary}</span><ChevronDown size={16} className="fp-chevron"/>
    </button>
    <div className="fp-body" id={bodyId}>{children}</div>
  </div>
}
