import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { BookOpen, Bot, GraduationCap, Search, Users, X } from 'lucide-react'

export type QuickSearchItem = {
  id: string
  label: string
  hint?: string
  group: 'صفحات' | 'طلاب' | 'حلقات' | 'معلمات' | 'إجراءات'
  onSelect: () => void
}

type Props = {
  items: QuickSearchItem[]
}

const GROUP_ICON: Record<QuickSearchItem['group'], typeof Search> = {
  صفحات: Search,
  طلاب: Users,
  حلقات: BookOpen,
  معلمات: GraduationCap,
  إجراءات: Bot,
}

export default function QuickSearch({ items }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
        return
      }
      if (!open && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) return
        e.preventDefault()
        setOpen(true)
      }
      if (open && e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items.slice(0, 12)
    return items.filter((item) =>
      item.label.toLowerCase().includes(q)
      || (item.hint && item.hint.toLowerCase().includes(q))
      || item.group.includes(q),
    ).slice(0, 16)
  }, [items, query])

  useEffect(() => { setActive(0) }, [query])

  function choose(item: QuickSearchItem) {
    setOpen(false)
    item.onSelect()
  }

  function onInputKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(filtered.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter' && filtered[active]) { e.preventDefault(); choose(filtered[active]) }
  }

  return <>
    <button
      type="button"
      className="icon-button quick-search-trigger"
      aria-label="بحث سريع"
      title="بحث سريع (Ctrl+K)"
      onClick={() => setOpen(true)}
    >
      <Search size={17} />
    </button>
    {open && <div className="qs-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      <div className="qs-dialog" role="dialog" aria-modal="true" aria-label="البحث السريع" dir="rtl">
        <div className="qs-head">
          <Search size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="qs-input">ابحث عن صفحة أو طالب أو حلقة</label>
          <input
            id="qs-input"
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            placeholder="ابحث عن صفحة، طالب، حلقة، معلمة…"
            autoComplete="off"
          />
          <button type="button" className="qs-close" aria-label="إغلاق البحث" onClick={() => setOpen(false)}><X size={18} /></button>
        </div>
        <div className="qs-results" role="listbox" aria-label="نتائج البحث">
          {filtered.length === 0
            ? <p className="qs-empty">لا توجد نتائج مطابقة لـ «{query}».</p>
            : filtered.map((item, idx) => {
              const Icon = GROUP_ICON[item.group]
              return <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === active}
                className={'qs-item' + (idx === active ? ' is-active' : '')}
                onMouseEnter={() => setActive(idx)}
                onClick={() => choose(item)}
              >
                <span className="qs-icon" aria-hidden="true"><Icon size={16} /></span>
                <span className="qs-copy"><strong>{item.label}</strong>{item.hint && <small>{item.hint}</small>}</span>
                <span className="qs-group">{item.group}</span>
              </button>
            })}
        </div>
        <div className="qs-foot">↑↓ للتنقل · Enter للفتح · Esc للإغلاق</div>
      </div>
    </div>}
  </>
}
