import ProfileReminder from '../portal/ProfileReminder'
import TourLauncher from '../tour/TourLauncher'
import { supervisorTour } from '../tour/data/supervisor'
import { lazy, useEffect, useMemo, useState } from 'react'
import { useUrlTabSync } from '../lib/urlTab'
import {
  AlertTriangle, Bell, BookOpen, CalendarDays, ClipboardCheck, GraduationCap, LayoutDashboard, LogOut, MessageSquareText, Sparkles,
  UserRound, Users, Wallet, 
} from 'lucide-react'
import SupervisorOverview from './SupervisorOverview'
import SupervisorStudents from './SupervisorStudents'
import SupervisorTeachers from './SupervisorTeachers'
import SupervisorCircles from './SupervisorCircles'
import SupervisorAttendance from './SupervisorAttendance'
import SupervisorAbsences from './SupervisorAbsences'
import SupervisorUnpaid from './SupervisorUnpaid'
import SupervisorTeacherNotes from './SupervisorTeacherNotes'
import SupervisorRequests from './SupervisorRequests'
import SupervisorMobileNav from './SupervisorMobileNav'
import SupervisorNotificationsDrawer from './SupervisorNotificationsDrawer'
import type { TeacherSession } from './teacherTypes'
import LazyBoundary from '../components/common/LazyBoundary'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import { clearDemoState, DEMO_STORAGE_KEY, demoModeAllowed, readDemoMode, storeDemoMode } from './demoMode'
import './supervisor.css'

const ZZErrorBomb = import.meta.env.VITE_ZZ_TEST_ERRORS === '1' ? lazy(() => import('../test/ErrorBomb')) : null

type Section = 'overview' | 'students' | 'circles' | 'teachers' | 'notes' | 'requests' | 'attendance' | 'absences' | 'unpaid'

type Props = {
  session: TeacherSession
  unread: number
  canTeacherPortal: boolean
  canLive: boolean
  canAbsences: boolean
  canStudents: boolean
  canAddStudents: boolean
  canStudentsNotes: boolean
  canCircles: boolean
  canTeachers: boolean
  canTeacherNotes: boolean
  canRequests: boolean
  canCommunicate: boolean
  canUnpaid: boolean
  canFinance: boolean
  canCorrect: boolean
  onBackToTeacher?: () => void
  onAccount: () => void
  onLogout: () => void
  onNotificationsRefresh?: () => void
}

export default function SupervisorWorkspace(props: Props) {
  const { dir, tr, t } = useLocale()
  const {
    session, unread, canTeacherPortal, canLive, canAbsences, canStudents, canAddStudents, canStudentsNotes,
    canCircles, canTeachers, canTeacherNotes, canRequests, canCommunicate, canUnpaid, canFinance, canCorrect,
    onBackToTeacher, onAccount, onLogout, onNotificationsRefresh,
  } = props
  const localizedSectionTitles: Record<Section, string> = {
    overview: tr('نظرة عامة', 'Overview'),
    students: tr('الطلاب والطالبات', 'Students'),
    circles: tr('الحلقات', 'Circles'),
    teachers: tr('المعلمون والمعلمات', 'Teachers'),
    notes: tr('ملاحظات المعلمين', 'Teacher Notes'),
    requests: tr('الطلبات والموافقات', 'Requests & Approvals'),
    attendance: tr('الحضور', 'Attendance'),
    absences: tr('الغياب', 'Absences'),
    unpaid: tr('المتأخرات', 'Overdue Payments'),
  }
  const [section, setSection] = useState<Section>('overview')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [localUnread, setLocalUnread] = useState(unread)
  const [focus, setFocus] = useState<{ section: Section; id: string } | null>(null)
  // Demo datasets are a preview aid: production builds disable them unless VITE_ENABLE_DEMO=1.
  const demoAvailable = demoModeAllowed(import.meta.env)
  const [demo, setDemo] = useState(() => readDemoMode(window.location.search, sessionStorage, demoAvailable))

  useEffect(() => { setLocalUnread(unread) }, [unread])

  useEffect(() => {
    if (!demoAvailable) return
    try {
      storeDemoMode(demo, sessionStorage)
      // Older builds kept this flag in localStorage, which left demo data enabled
      // silently on later visits; drop the legacy key.
      localStorage.removeItem(DEMO_STORAGE_KEY)
      const url = new URL(window.location.href)
      if (demo) url.searchParams.set('demo', '1')
      else url.searchParams.delete('demo')
      window.history.replaceState({}, '', url)
    } catch { /* demo preference is optional */ }
  }, [demo, demoAvailable])

  const navGroups = useMemo(() => {
    const groups = [
      {
        id: 'daily',
        label: tr('المتابعة اليومية', 'Daily Operations'),
        items: [
          { id: 'overview' as Section, label: tr('نظرة عامة', 'Overview'), icon: LayoutDashboard, show: true },
          { id: 'attendance' as Section, label: tr('الحضور', 'Attendance'), icon: CalendarDays, show: canAbsences },
          { id: 'absences' as Section, label: tr('الغياب', 'Absences'), icon: AlertTriangle, show: canAbsences },
          { id: 'requests' as Section, label: tr('الطلبات', 'Requests'), icon: ClipboardCheck, show: canRequests },
        ].filter((item) => item.show),
      },
      {
        id: 'academy',
        label: tr('الأكاديمية', 'Academy'),
        items: [
          { id: 'circles' as Section, label: tr('الحلقات', 'Circles'), icon: BookOpen, show: canCircles },
          { id: 'students' as Section, label: tr('الطلاب', 'Students'), icon: Users, show: canStudents },
          { id: 'teachers' as Section, label: tr('المعلمون', 'Teachers'), icon: GraduationCap, show: canTeachers },
          { id: 'notes' as Section, label: tr('ملاحظات المعلمين', 'Teacher Notes'), icon: MessageSquareText, show: canTeachers },
        ].filter((item) => item.show),
      },
      {
        id: 'finance',
        label: tr('المالية', 'Finance'),
        items: [
          { id: 'unpaid' as Section, label: tr('المتأخرات', 'Overdue'), icon: Wallet, show: canUnpaid },
        ].filter((item) => item.show),
      },
    ]
    return groups.filter((g) => g.items.length > 0)
  }, [canStudents, canCircles, canTeachers, canRequests, canAbsences, canUnpaid, tr])

  const navItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups])

  // Short names for the bar: the long ones stay in the side menu and page titles.
  const mobileItems = navItems.map((item) => ({ ...item, label: item.id === 'overview' ? tr('الرئيسية', 'Home') : item.id === 'requests' ? tr('الطلبات', 'Requests') : item.id === 'students' ? tr('الطلاب', 'Students') : item.id === 'teachers' ? tr('المعلمون', 'Teachers') : item.label }))

  const go = (next: Section) => {
    setSection(next)
    setFocus(null)
  }

  // The open section lives in the address (?tab=...): refresh keeps it and Back returns to the previous one.
  useUrlTabSync<Section>({ value: section, restorable: navItems.map((item) => item.id), fallback: 'overview', onChange: (next) => { setSection(next); setFocus(null) } })

  const openTeacher = (id: string) => {
    setFocus({ section: 'teachers', id })
    setSection('teachers')
  }

  const openCircle = (id: string) => {
    setFocus({ section: 'circles', id })
    setSection('circles')
  }

  const toggleDemo = () => { if (demoAvailable) setDemo((value) => !value) }

  // Logout must not leak demo state into the next account/session on this tab.
  const handleLogout = () => {
    clearDemoState(sessionStorage, localStorage)
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('demo')
      window.history.replaceState({}, '', url)
    } catch { /* the URL is best-effort */ }
    onLogout()
  }

  const barOrder = ['overview', 'attendance', 'requests', 'students'] as const

  const renderSection = () => {
    if (section === 'overview') {
      return <SupervisorOverview demo={demo} canLive={canLive} canStudents={canStudents} canCircles={canCircles} canTeachers={canTeachers} canAbsences={canAbsences} canUnpaid={canUnpaid} canRequests={canRequests} canFinance={canFinance} canCorrect={canCorrect} onNavigate={go} onDemo={demoAvailable ? toggleDemo : undefined} />
    }
    if (section === 'students') return <SupervisorStudents demo={demo}
      canIssueCertificate={session.permissionCodes.some((code) => ['users.manage', 'students.edit', 'supervisor.students.edit'].includes(code))} canNote={canStudentsNotes} onOpenCircle={canCircles ? openCircle : undefined} canCommunicate={canCommunicate} />
    if (section === 'circles') return <SupervisorCircles demo={demo} onOpenTeacher={openTeacher} focusId={focus?.section === 'circles' ? focus.id : undefined} onFocusConsumed={() => setFocus(null)} canAddStudents={canAddStudents} />
    if (section === 'teachers') return <SupervisorTeachers demo={demo} canNote={canTeacherNotes} onOpenCircle={openCircle} focusId={focus?.section === 'teachers' ? focus.id : undefined} onFocusConsumed={() => setFocus(null)} canCommunicate={canCommunicate} />
    if (section === 'notes') return <SupervisorTeacherNotes demo={demo} />
    if (section === 'requests') return <SupervisorRequests demo={demo} onReviewed={onNotificationsRefresh} />
    if (section === 'attendance') return <SupervisorAttendance demo={demo} onOpenTeacher={openTeacher} onOpenCircle={openCircle} />
    if (section === 'absences') return <SupervisorAbsences demo={demo} onOpenTeacher={openTeacher} onOpenCircle={openCircle} canCommunicate={canCommunicate} />
    return <SupervisorUnpaid demo={demo} canFinance={canFinance} canCommunicate={canCommunicate} />
  }

  return (
    <div className="supervisor-app" dir={dir}>
      <aside className="sup-sidebar">
        <div className="sup-brand">
          <span className="sup-brand-mark"><BookOpen size={20} /></span>
          <div><strong>{tr('دار الإمام حفص', 'Dar Al-Imam Hafs')}</strong><small>{tr('مساحة الإشراف', 'Supervisor Workspace')}</small></div>
        </div>
        <nav className="sup-side-nav" aria-label={tr('أقسام الإشراف', 'Supervisor sections')}>
          {navGroups.map((group) => (
            <div className="sup-nav-group" key={group.id}>
              <span className="sup-nav-group-label">{group.label}</span>
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <button key={item.id} data-tour={'supervisor.nav.' + item.id} className={section === item.id ? 'active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
                    <Icon size={18} /><span>{item.label}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
        {(demoAvailable || (canTeacherPortal && onBackToTeacher)) && (
          <div className="sup-side-extra">
            {demoAvailable && <button className={section === 'overview' && demo ? 'active' : ''} onClick={toggleDemo}>
              <Sparkles size={18} /><span>{demo ? tr('إيقاف البيانات التجريبية', 'Exit Demo Mode') : tr('عرض نموذج بالبيانات', 'Preview Demo Data')}</span>
            </button>}
            {canTeacherPortal && onBackToTeacher && <button onClick={onBackToTeacher}><GraduationCap size={18} /><span>{tr('بوابة المعلمين', 'Teacher Portal')}</span></button>}
          </div>
        )}
        <div className="sup-side-foot">
          <div className="sup-user"><span>{session.displayName.slice(0, 1)}</span><div><strong>{session.displayName}</strong><small>@{session.username}</small></div></div>
          <button className="sup-logout" onClick={handleLogout} aria-label={t('common.logout')}><LogOut size={17} /></button>
        </div>
      </aside>

      <div className="sup-main">
        <header className="sup-topbar">
          <div className="sup-mobile-brand"><span className="sup-brand-mark"><BookOpen size={18} /></span><div><strong>{tr('دار الإمام حفص', 'Dar Al-Imam Hafs')}</strong><small>{tr('مساحة الإشراف', 'Supervisor Workspace')}</small></div></div>
          <div className="sup-top-title"><span>{tr('مساحة الإشراف', 'Supervisor Workspace')}</span><h1>{localizedSectionTitles[section]}</h1></div>
          <div className="sup-top-actions">
            {demo && <button className="sup-demo-chip" onClick={toggleDemo}><Sparkles size={13} /> {tr('بيانات تجريبية', 'Demo Data')}</button>}
            <TourLauncher tour={supervisorTour} userId={session.id} auto />
            <LanguageToggle compact />
            <ThemeToggle className="sup-icon-button" />
            <button className="sup-icon-button" data-tour="supervisor.topbar.notifications" onClick={() => setNotificationsOpen(true)} aria-label={tr('التنبيهات', 'Notifications')}><Bell size={18} />{localUnread > 0 && <em>{localUnread}</em>}</button>
            <button className="sup-avatar" onClick={onAccount} aria-label={tr('حسابي', 'My Account')}>{session.displayName.slice(0, 1)}</button>
          </div>
        </header>

        {demo && (
          <div className="sup-demo-banner" role="status" aria-live="polite">
            <Sparkles size={15} />
            <span><strong>{tr('بيانات تجريبية', 'Demo Data')}</strong> — {tr('أنت تشاهد بيانات تجريبية لعرض الشكل النهائي. لا يتم حفظ أي تعديلات.', 'Viewing sample preview data. No changes are saved.')}</span>
            <button onClick={toggleDemo}>{tr('العودة للبيانات الحقيقية', 'Return to Live Data')}</button>
          </div>
        )}

        <main className="sup-content">
          <ProfileReminder key={session.id} userId={session.id} />
          <LazyBoundary key={section} page={localizedSectionTitles[section]} onHome={() => go('overview')}>
            {ZZErrorBomb && <ZZErrorBomb scope="page" />}
            {renderSection()}
          </LazyBoundary>
        </main>
      </div>

      <SupervisorMobileNav items={mobileItems} barOrder={barOrder} section={section} unread={localUnread} demo={{ available: demoAvailable, on: demo, toggle: toggleDemo }}
        canTeacherPortal={canTeacherPortal} onGo={go} onNotifications={() => setNotificationsOpen(true)} onAccount={onAccount} onTeacher={onBackToTeacher} onLogout={handleLogout} />

      <SupervisorNotificationsDrawer
        open={notificationsOpen}
        canResolve={canCorrect}
        unread={localUnread}
        onClose={() => setNotificationsOpen(false)}
        onUnreadChange={setLocalUnread}
      />
    </div>
  )
}
