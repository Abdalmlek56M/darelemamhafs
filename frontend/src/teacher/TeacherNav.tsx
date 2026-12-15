import { Bell, BookOpen, CalendarDays, ClipboardList, Home, UserRound, Users } from 'lucide-react'
import type { Page } from './teacherTypes'

type Props = {
  page: Page
  unread: number
  canTeacher: boolean
  canRequests: boolean
  activeSessionId: string | null
  onNavigate: (page: Page) => void
  onOpenRoster: (sessionId: string) => void
}

export default function TeacherNav({ page, unread, canTeacher, canRequests, activeSessionId, onNavigate, onOpenRoster }: Props) {
  const items = [
    ...(canTeacher ? [{ id: 'home' as Page, label: 'اليوم', icon: Home }] : []),
    // "الحلقة" and "الحضور" exist only while a class is running: no greyed-out tabs (they were disabled with a hint before).
    ...(canTeacher && activeSessionId ? [
      { id: 'live' as Page, label: 'الحلقة', icon: CalendarDays },
      { id: 'roster' as Page, label: 'الحضور', icon: Users },
    ] : []),
    { id: 'notifications' as Page, label: 'التنبيهات', icon: Bell },
    ...(canRequests ? [{ id: 'requests' as Page, label: 'الطلبات', icon: ClipboardList }] : []),
    { id: 'account' as Page, label: 'حسابي', icon: UserRound },
  ]

  return (
    <nav className="teacher-nav">
      <div className="teacher-nav-brand">
        <span className="t-brand-mark"><BookOpen size={22} /></span>
        <span><strong>بوابة المعلمين</strong><small>دار الإمام حفص</small></span>
      </div>
      <div className="teacher-nav-items" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map((item) => {
        const Icon = item.icon
        return (
          <button
            key={item.id}
            data-tour={'teacher.nav.' + item.id}
            className={page === item.id ? 'active' : ''}
            aria-current={page === item.id ? 'page' : undefined}
            onClick={() => {
              if (item.id === 'roster' && activeSessionId) onOpenRoster(activeSessionId)
              else onNavigate(item.id)
            }}
          >
            <Icon size={20} />
            <span>{item.label}</span>
            {item.id === 'notifications' && unread > 0 && <em>{unread}</em>}
          </button>
        )
      })}
      </div>
    </nav>
  )
}
