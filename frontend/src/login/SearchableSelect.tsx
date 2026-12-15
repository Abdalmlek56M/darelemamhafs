import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export type SelectOption = {
  value: string
  label: string
  badge?: string
  meta?: string
}

type Props = {
  value: string
  onChange: (value: string, option?: SelectOption) => void
  options: readonly SelectOption[]
  placeholder: string
  required?: boolean
  maxLength?: number
  ariaLabel?: string
}

export default function SearchableSelect({
  value,
  onChange,
  options,
  placeholder,
  required,
  maxLength = 80,
  ariaLabel,
}: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value || o.label === value),
    [options, value],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q)
        || o.value.toLowerCase().includes(q)
        || (o.meta && o.meta.toLowerCase().includes(q)),
    )
  }, [options, query])

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  const pick = (opt: SelectOption) => {
    onChange(opt.value, opt)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className={`pro-select${open ? ' is-open' : ''}`} ref={rootRef}>
      <div className="pro-select-control">
        {selectedOption?.badge && (
          <span className="pro-select-flag" aria-hidden="true">{selectedOption.badge}</span>
        )}
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          required={required}
          maxLength={maxLength}
          placeholder={placeholder}
          value={open && query !== '' ? query : value}
          onFocus={() => {
            setOpen(true)
            setActiveIndex(0)
          }}
          onChange={(e) => {
            const next = e.target.value
            setQuery(next)
            onChange(next)
            setOpen(true)
            setActiveIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActiveIndex((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter' && open && filtered[activeIndex]) {
              e.preventDefault()
              pick(filtered[activeIndex])
            } else if (e.key === 'Escape') {
              setOpen(false)
              setQuery('')
            }
          }}
        />
        {value && (
          <button
            type="button"
            className="pro-select-clear"
            aria-label="مسح"
            onClick={() => {
              onChange('')
              setQuery('')
            }}
          >
            <X size={14} />
          </button>
        )}
        <button
          type="button"
          className="pro-select-toggle"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => setOpen((o) => !o)}
        >
          <ChevronDown size={16} />
        </button>
      </div>

      {open && (
        <ul className="pro-select-menu" role="listbox">
          {filtered.length === 0 ? (
            <li className="pro-select-empty">
              {value.trim() ? `سيُستخدم: «${value.trim()}»` : 'لا توجد نتائج مطابقة'}
            </li>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value
              return (
                <li
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  className={`pro-select-item${isSelected ? ' is-selected' : ''}${idx === activeIndex ? ' is-active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pick(opt)
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                >
                  <span className="pro-select-item-main">
                    {opt.badge && <span className="pro-select-flag" aria-hidden="true">{opt.badge}</span>}
                    <span>{opt.label}</span>
                  </span>
                  <span className="pro-select-item-end">
                    {opt.meta && <small dir="ltr">{opt.meta}</small>}
                    {isSelected && <Check size={14} />}
                  </span>
                </li>
              )
            })
          )}
        </ul>
      )}
    </div>
  )
}
