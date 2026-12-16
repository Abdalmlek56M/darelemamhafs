import { useState } from 'react'
import Modal from '../components/common/Modal'
import { Bell, BookOpen, CalendarDays, ClipboardList, History, Home, MoreHorizontal, Radio, UserRound, Users, Wallet, LayoutDashboard } from 'lucide-react'
import { useLocale } from '../i18n'
import type { Page } from './teacherTypes'

type Props = {
  page: Page
  unread: number
  canTeacher: boolean
  canRequests: boolean
  canCalendar?: boolean
  canHistory?: boolean
  canSubscriptions?: boolean
  canSupervisor?: boolean
  canOpenLive?: boolean
  canRoster?: boolean
  activeSessionId: string | null
  onNavigate: (page: Page) => void
  onOpenRoster: (sessionId: string) => void
}

export default function TeacherNav({ page, unread, canTeacher, canRequests, canCalendar, canHistory, canSubscriptions, canSupervisor, canOpenLive = true, canRoster = true, activeSessionId, onNavigate, onOpenRoster }: Props) {
  const { tr } = useLocale()
  const [open, setOpen] = useState(false)
  const items = [
    ...(canTeacher ? [{ id: 'home' as Page, label: tr('اليوم', 'Today'), icon: Home }] : []),
    ...(canTeacher && canCalendar ? [{ id: 'calendar' as Page, label: tr('الجدول', 'Schedule'), icon: CalendarDays }] : []),
    ...(canTeacher && activeSessionId && canOpenLive ? [{ id: 'live' as Page, label: tr('الحلقة', 'Session'), icon: Radio }] : []),
    ...(canTeacher && activeSessionId && canRoster ? [{ id: 'roster' as Page, label: tr('الحضور', 'Roster'), icon: Users }] : []),
    { id: 'notifications' as Page, label: tr('التنبيهات', 'Alerts'), icon: Bell },
    ...(canRequests ? [{ id: 'requests' as Page, label: tr('الطلبات', 'Requests'), icon: ClipboardList }] : []),
    ...(canHistory ? [{ id: 'history' as Page, label: tr('سجلي', 'History'), icon: History }] : []),
    ...(canSubscriptions ? [{ id: 'subscriptions' as Page, label: tr('الاشتراكات', 'Subscriptions'), icon: Wallet }] : []),
    ...(canSupervisor ? [{ id: 'supervisor' as Page, label: tr('الإشراف', 'Supervisor'), icon: LayoutDashboard }] : []),
    { id: 'account' as Page, label: tr('حسابي', 'Account'), icon: UserRound },
  ]

  const more = items.length > 5 ? items.slice(4) : []
  const moreActive = more.some((item) => item.id === page)
  const renderItem = (item: typeof items[number], secondary: boolean) => {
    const Icon = item.icon
    return (
      <button key={item.id} data-tour={'teacher.nav.' + item.id}
        className={`${page === item.id ? 'active' : ''} ${secondary ? 't-nav-extra' : ''}`}
        aria-current={page === item.id ? 'page' : undefined}
        onClick={() => {
          setOpen(false)
          if (page === item.id) return
          if (item.id === 'roster' && activeSessionId) onOpenRoster(activeSessionId)
          else onNavigate(item.id)
        }}
      >
        <Icon size={20} />
        <span>{item.label}</span>
        {item.id === 'notifications' && unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}
      </button>
    )
  }
  return (
    <nav className="teacher-nav" aria-label={tr('تنقل المعلّم', 'Teacher navigation')}>
      <div className="teacher-nav-brand">
        <span className="t-brand-mark"><BookOpen size={22} /></span>
        <span><strong>{tr('بوابة المعلمين', 'Teacher Portal')}</strong><small>{tr('دار الإمام حفص', 'Dar Al-Imam Hafs')}</small></span>
      </div>
      <div className="teacher-nav-items" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 5)}, minmax(0, 1fr))` }}>
        {items.map((item) => renderItem(item, more.includes(item)))}
        {more.length > 0 && (
          <button className={`t-nav-more ${moreActive || open ? 'active' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <MoreHorizontal size={20} /><span>{tr('المزيد', 'More')}</span>
            {more.some((item) => item.id === 'notifications') && unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}
          </button>
        )}
      </div>
      {open && <Modal title={tr('المزيد', 'More')} close={() => setOpen(false)}>
        <div className="t-nav-sheet">{more.map((item) => renderItem(item, false))}</div>
      </Modal>}
    </nav>
  )
}
