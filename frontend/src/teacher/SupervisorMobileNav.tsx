import { useState, type ComponentType } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Bell, GraduationCap, LogOut, MoreHorizontal, Sparkles, UserRound } from 'lucide-react'
import Modal from '../components/common/Modal'
import { badgeLabel, splitBottomBar } from '../domain/mobileNav'
import { useLocale } from '../i18n'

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

/** Phone bottom bar for the supervisor: home, attendance, requests, students, then "More" (with the unread badge). */
export default function SupervisorMobileNav<Id extends string>({ items, barOrder, section, unread, demo, canTeacherPortal, onGo, onNotifications, onAccount, onTeacher, onLogout }: Props<Id>) {
  const { tr } = useLocale()
  const [open, setOpen] = useState(false)
  const { bar, more } = splitBottomBar(items, barOrder)
  const badge = badgeLabel(unread)
  const close = (action: () => void) => () => { setOpen(false); action() }
  const moreActive = open || more.some((item) => item.id === section)
  return <>
    <nav className="sup-mobile-nav" style={{ gridTemplateColumns: `repeat(${bar.length + 1}, minmax(0, 1fr))` }} aria-label={tr('تنقل الإشراف', 'Supervisor navigation')}>
      {bar.map((item) => {
        const Icon = item.icon
        return <button key={item.id} type="button" data-tour={'supervisor.bottomnav.' + item.id} className={section === item.id ? 'active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={() => onGo(item.id)}><Icon size={20} /><span>{item.label}</span></button>
      })}
      <button type="button" data-tour="supervisor.bottomnav.more" className={moreActive ? 'active' : ''} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <MoreHorizontal size={20} />{badge && <em aria-hidden="true">{badge}</em>}<span>{tr('المزيد', 'More')}</span>
        {badge && <span className="sr-only">{tr(`${unread} تنبيه جديد`, `${unread} new notifications`)}</span>}
      </button>
    </nav>
    <AnimatePresence>{open && <Modal title={tr('المزيد', 'More')} close={() => setOpen(false)}>
      <div className="sup-sheet-grid">
        {more.map((item) => {
          const Icon = item.icon
          return <button key={item.id} type="button" className={section === item.id ? 'active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={close(() => onGo(item.id))}><Icon size={19} /><span>{item.label}</span></button>
        })}
        <button type="button" onClick={close(onNotifications)}><Bell size={19} /><span>{tr('التنبيهات', 'Notifications')}</span>{badge && <em>{badge}</em>}</button>
        <button type="button" onClick={close(onAccount)}><UserRound size={19} /><span>{tr('حسابي', 'My Account')}</span></button>
        {canTeacherPortal && onTeacher && <button type="button" onClick={close(onTeacher)}><GraduationCap size={19} /><span>{tr('بوابة المعلمين', 'Teacher Portal')}</span></button>}
        {demo.available && <button type="button" onClick={close(demo.toggle)}><Sparkles size={19} /><span>{demo.on ? tr('إيقاف البيانات التجريبية', 'Exit Demo') : tr('عرض نموذج بالبيانات', 'Preview Demo')}</span></button>}
      </div>
      <button type="button" className="sup-sheet-logout" onClick={close(onLogout)}><LogOut size={17} /> {tr('تسجيل الخروج', 'Sign Out')}</button>
    </Modal>}</AnimatePresence>
  </>
}
