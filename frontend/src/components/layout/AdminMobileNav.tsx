import { useState, type ComponentType } from 'react'
import { AnimatePresence } from 'framer-motion'
import { MoreHorizontal } from 'lucide-react'
import Modal from '../common/Modal'
import AdminAccountActions from './AdminAccountActions'
import { badgeLabel, mobileNavLabels, splitMobilePages } from '../../domain/mobileNav'
import type { Page } from '../../domain/types'

type NavPage = { id: Page; label: string; icon: ComponentType<{ size?: number }> }
type Props = {
  pages: NavPage[]
  page: Page
  /** Waiting items per page id (requests, notifications): their sum is the badge on "more". */
  waiting: Partial<Record<Page, number>>
  account: Omit<Parameters<typeof AdminAccountActions>[0], 'onPassword' | 'onTheme' | 'onLogout'>
  onNavigate: (page: Page) => void
  onAvatarError?: () => void
  onPassword: () => void
  onTheme: () => void
  onLogout: () => void
}

/**
 * Phone navigation: one bottom bar (home, attendance, students, payments, more). Everything else,
 * including requests and notifications, sits in the "more" sheet; its badge counts what waits for you.
 */
export default function AdminMobileNav({ pages, page, waiting, account, onNavigate, onPassword, onTheme, onLogout, onAvatarError }: Props) {
  const [moreOpen, setMoreOpen] = useState(false)
  const { bar, more } = splitMobilePages(pages)
  const badge = more.reduce((sum, item) => sum + (waiting[item.id] ?? 0), 0)
  const badgeText = badgeLabel(badge)
  const go = (next: Page) => { setMoreOpen(false); onNavigate(next) }
  const moreActive = moreOpen || more.some((item) => item.id === page)
  return <>
    <nav className="admin-mobile-nav" aria-label="التنقل السريع">
      {bar.map((item) => {
        const Icon = item.icon
        const active = page === item.id
        return <button key={item.id} type="button" data-tour={'admin.bottomnav.' + item.id} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} onClick={() => go(item.id)}><Icon size={20} /><span>{mobileNavLabels[item.id] ?? item.label}</span></button>
      })}
      <button type="button" data-tour="admin.bottomnav.more" className={moreActive ? 'active' : ''} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>
        <span className="admin-nav-icon"><MoreHorizontal size={20} />{badgeText && <b className="admin-nav-badge" aria-hidden="true">{badgeText}</b>}</span>
        <span>المزيد</span>
        {badgeText && <span className="sr-only">{badge} تنبيه ينتظرك</span>}
      </button>
    </nav>
    <AnimatePresence>{moreOpen && <Modal title="المزيد" close={() => setMoreOpen(false)}>
      <div className="admin-more-grid">
        {more.length === 0 && <p className="admin-more-empty">كل الأقسام في الشريط السفلي.</p>}
        {more.map((item) => {
          const Icon = item.icon
          const active = page === item.id
          const showBadge = (waiting[item.id] ?? 0) > 0
          return <button key={item.id} type="button" data-tour={'admin.more.' + item.id} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} onClick={() => go(item.id)}><Icon size={20} /><span>{mobileNavLabels[item.id] ?? item.label}</span>{showBadge && <i className="admin-more-dot" aria-hidden="true" />}</button>
        })}
      </div>
      <AdminAccountActions {...account} onAvatarError={onAvatarError} onPassword={() => { setMoreOpen(false); onPassword() }} onTheme={onTheme} onLogout={onLogout} />
    </Modal>}</AnimatePresence>
  </>
}
