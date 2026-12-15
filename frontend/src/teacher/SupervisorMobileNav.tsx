import { useState, type ComponentType } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Bell, GraduationCap, LogOut, MoreHorizontal, Sparkles, UserRound } from 'lucide-react'
import Modal from '../components/common/Modal'
import { badgeLabel, splitBottomBar } from '../domain/mobileNav'

export type SupervisorNavItem<Id extends string> = { id: Id; label: string; icon: ComponentType<{ size?: number }> }

type Props<Id extends string> = {
  items: SupervisorNavItem<Id>[]
  /** Bottom bar order: the first permitted ones fill the four slots, the rest go under "المزيد". */
  barOrder: readonly Id[]
  section: Id
  unread: number
  demo: { available: boolean; on: boolean; toggle: () => void }
  canTeacherPortal: boolean
  onGo: (id: Id) => void
  onNotifications: () => void
  onAccount: () => void
  onTeacher?: () => void
  onLogout: () => void
}

/** Phone bottom bar for the supervisor: home, attendance, requests, students, then "المزيد" (with the unread badge). */
export default function SupervisorMobileNav<Id extends string>({ items, barOrder, section, unread, demo, canTeacherPortal, onGo, onNotifications, onAccount, onTeacher, onLogout }: Props<Id>) {
  const [open, setOpen] = useState(false)
  const { bar, more } = splitBottomBar(items, barOrder)
  const badge = badgeLabel(unread)
  const close = (action: () => void) => () => { setOpen(false); action() }
  const moreActive = open || more.some((item) => item.id === section)
  return <>
    <nav className="sup-mobile-nav" aria-label="تنقل الإشراف">
      {bar.map((item) => {
        const Icon = item.icon
        return <button key={item.id} type="button" data-tour={'supervisor.bottomnav.' + item.id} className={section === item.id ? 'active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={() => onGo(item.id)}><Icon size={20} /><span>{item.label}</span></button>
      })}
      <button type="button" data-tour="supervisor.bottomnav.more" className={moreActive ? 'active' : ''} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <MoreHorizontal size={20} />{badge && <em aria-hidden="true">{badge}</em>}<span>المزيد</span>
        {badge && <span className="sr-only">{unread} تنبيه جديد</span>}
      </button>
    </nav>
    <AnimatePresence>{open && <Modal title="المزيد" close={() => setOpen(false)}>
      <div className="sup-sheet-grid">
        {more.map((item) => {
          const Icon = item.icon
          return <button key={item.id} type="button" className={section === item.id ? 'active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={close(() => onGo(item.id))}><Icon size={19} /><span>{item.label}</span></button>
        })}
        <button type="button" onClick={close(onNotifications)}><Bell size={19} /><span>التنبيهات</span>{badge && <em>{badge}</em>}</button>
        <button type="button" onClick={close(onAccount)}><UserRound size={19} /><span>حسابي</span></button>
        {canTeacherPortal && onTeacher && <button type="button" onClick={close(onTeacher)}><GraduationCap size={19} /><span>بوابة المعلمين</span></button>}
        {demo.available && <button type="button" onClick={close(demo.toggle)}><Sparkles size={19} /><span>{demo.on ? 'إيقاف البيانات التجريبية' : 'عرض نموذج بالبيانات'}</span></button>}
      </div>
      <button type="button" className="sup-sheet-logout" onClick={close(onLogout)}><LogOut size={17} /> تسجيل الخروج</button>
    </Modal>}</AnimatePresence>
  </>
}
