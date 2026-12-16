import { CalendarDays, Film, Video } from 'lucide-react'
import type { KeyboardEvent } from 'react'

export type Tab = 'events' | 'recordings' | 'scope'
type Props = { tab: Tab; choose: (next: Tab) => void; scopeCount: number }

export default function MeetTabs({ tab, choose, scopeCount }: Props) {
  const items = [
    { key: 'recordings', label: 'التسجيلات', icon: Film },
    { key: 'events', label: 'أحداث التقويم', icon: CalendarDays },
    { key: 'scope', label: `نطاق التسجيل (${scopeCount})`, icon: Video },
  ] as const

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = items.length - 1
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowRight' ? (index + last) % items.length
        : event.key === 'ArrowLeft' ? (index + 1) % items.length : -1
    if (next < 0) return
    event.preventDefault()
    choose(items[next].key)
    document.getElementById(`meet-tab-${items[next].key}`)?.focus()
  }

  return <div className="meet-tabs" role="tablist" aria-label="أقسام التسجيل" dir="rtl">
    {items.map(({ key, label, icon: Icon }, index) => (
      <button
        key={key} id={`meet-tab-${key}`} type="button" role="tab" aria-controls="meet-content"
        tabIndex={key === tab ? 0 : -1} aria-selected={key === tab}
        className={'meet-tab' + (key === tab ? ' is-active' : '')}
        onKeyDown={(event) => navigate(event, index)} onClick={() => choose(key)}
      >
        <Icon size={17} /> {label}
      </button>
    ))}
  </div>
}
