import ProfileReminder from './portal/ProfileReminder'
import AssistantButton from './components/assistant/AssistantButton'
import TourLauncher from './tour/TourLauncher'
import { adminTour } from './tour/data/admin'
import { lazy, useEffect, useMemo, useState, type FormEvent } from 'react'
import { AnimatePresence, m as motion } from 'framer-motion'
import { BookOpen, KeyRound, LockKeyhole, LogOut, Moon, RefreshCw, Sun } from 'lucide-react'
import SocialLinks from './components/common/SocialLinks'
import AuthPage from './pages/AuthPage'
import ConnectionCheckingView from './pages/ConnectionCheckingView'
import useDarApplication from './application/useDarApplication'
import ApplicationDialogs from './components/dialogs/ApplicationDialogs'
import Modal from './components/common/Modal'
import Field from './components/common/Field'
import ModalActions from './components/common/ModalActions'
import PersonalReminderCenter from './components/common/PersonalReminderCenter'
import QuickSearch, { type QuickSearchItem } from './components/common/QuickSearch'
import LazyBoundary from './components/common/LazyBoundary'
import DialogErrorBoundary from './components/common/DialogErrorBoundary'
import AdminMobileNav from './components/layout/AdminMobileNav'
import { useAdminBadge } from './hooks/useAdminBadge'
import { request } from './services/apiClient'
import { useUrlTabSync } from './lib/urlTab'
import MotionRoot from './components/common/MotionRoot'
import LanguageToggle from './components/common/LanguageToggle'
import { useLocale, type MessageKey } from './i18n'
import './styles/admin.css'
import { MIN_PASSWORD_LENGTH, passwordHint, passwordTooShort } from './lib/passwordRules'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const AdminRequestsPage = lazy(() => import('./pages/AdminRequestsPage'))
const MembersPage = lazy(() => import('./pages/MembersPage'))
const StudentsPage = lazy(() => import('./pages/StudentsPage'))
const TeachersPage = lazy(() => import('./pages/TeachersPage'))
const TeacherNotesPage = lazy(() => import('./pages/TeacherNotesPage'))
const CirclesPage = lazy(() => import('./pages/CirclesPage'))
const SchedulePage = lazy(() => import('./pages/SchedulePage'))
const PaymentsPage = lazy(() => import('./pages/PaymentsPage'))
const MeetPage = lazy(() => import('./meet/MeetPage'))
const UsersPage = lazy(() => import('./pages/UsersPage'))
const SystemPage = lazy(() => import('./pages/SystemPage'))
const ZZErrorBomb = import.meta.env.VITE_ZZ_TEST_ERRORS === '1' ? lazy(() => import('./test/ErrorBomb')) : null

function AdminShell() {
  const { dir, t, tr } = useLocale()
  const ctx = useDarApplication()
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false)
  const [passwordChanging, setPasswordChanging] = useState(false)
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const closePasswordDialog = () => { if (passwordChanging) return; setPasswordDialogOpen(false); setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' }) }
  const submitPasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (passwordForm.newPassword.length < MIN_PASSWORD_LENGTH) { ctx.setToast({ tone: 'error', text: tr(passwordTooShort(), `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`) }); return }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) { ctx.setToast({ tone: 'error', text: tr('تأكيد كلمة المرور الجديدة غير مطابق.', 'Password confirmation does not match.') }); return }
    setPasswordChanging(true)
    try {
      await request('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: passwordForm.currentPassword, newPassword: passwordForm.newPassword }) })
      ctx.setToast({ tone: 'success', text: tr('تم تغيير كلمة المرور بنجاح.', 'Password changed successfully.') })
      setPasswordDialogOpen(false)
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    } catch (error) {
      ctx.setToast({ tone: 'error', text: error instanceof Error ? error.message : tr('تعذر تغيير كلمة المرور.', 'Could not change password.') })
    } finally { setPasswordChanging(false) }
  }
  const { theme, setTheme, gate, branding, avatarVersion, avatarAvailable, setAvatarAvailable, session, setup, setSetup, login, setLogin, page, students, saving, busy, toast, setToast, has, visiblePages, refreshAll, doSetup, doLogin, quickLogin, logout, currentTitle, changePage } = ctx
  const localizedPages = useMemo(() => visiblePages.map((item) => ({ ...item, label: t(`nav.${item.id}` as MessageKey) })), [visiblePages, t])
  const localizedTitle = localizedPages.find((item) => item.id === page)?.label ?? currentTitle

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const navigate = (next: Parameters<typeof changePage>[0]) => changePage(next)
  const waiting = useAdminBadge(has, gate === 'ready' && Boolean(session), page)

  const searchItems = useMemo<QuickSearchItem[]>(() => {
    const list: QuickSearchItem[] = [
      ...localizedPages.map((item) => ({ id: `page-${item.id}`, label: item.label, group: 'صفحات' as const, onSelect: () => navigate(item.id) })),
      { id: 'act-assistant', label: tr('فتح المساعد الذكي', 'Open Smart Assistant'), hint: tr('اسأل بالكتابة أو بالصوت', 'Ask by typing or voice'), group: 'إجراءات', onSelect: () => window.dispatchEvent(new Event('dar:assistant-open')) },
      ...ctx.students.slice(0, 60).map((s) => ({ id: `st-${s.id}`, label: s.fullName, hint: s.phone ?? undefined, group: 'طلاب' as const, onSelect: () => navigate('students') })),
      ...ctx.circles.slice(0, 40).map((c) => ({ id: `ci-${c.id}`, label: c.name, group: 'حلقات' as const, onSelect: () => navigate('circles') })),
      ...ctx.teachers.slice(0, 40).map((te) => ({ id: `te-${te.id}`, label: te.fullName, group: 'معلمات' as const, onSelect: () => navigate('teachers') })),
    ]
    return list
  }, [localizedPages, ctx.students, ctx.circles, ctx.teachers, tr])

  // The open page lives in the address (?page=...): refresh keeps the place and Back goes to the previous page.
  useUrlTabSync({ key: 'page', value: page, restorable: visiblePages.map((item) => item.id), fallback: visiblePages[0]?.id ?? 'dashboard', onChange: changePage, enabled: gate === 'ready' && Boolean(session) })

  if (gate === 'checking') return <ConnectionCheckingView branding={branding} />
  if (gate === 'setup' || gate === 'login') return <AuthPage mode={gate} branding={branding} setup={setup} setSetup={setSetup} login={login} setLogin={setLogin} saving={saving} onSetup={doSetup} onLogin={doLogin} onQuickLogin={quickLogin} toast={toast} clearToast={() => setToast(null)} />
  // The authenticated shell requires a live, server-confirmed session (never a stored profile alone).
  if (gate !== 'ready' || !session) return <ConnectionCheckingView branding={branding} />

  const navButton = (item: (typeof visiblePages)[number], onSelect: () => void, keyPrefix = '') => {
    const Icon = item.icon
    return <button key={keyPrefix + item.id} type="button" data-tour={'admin.nav.' + item.id} className={'nav-item ' + (page === item.id ? 'active' : '')} aria-current={page === item.id ? 'page' : undefined} onClick={onSelect}><Icon size={18} />{item.label}{item.id === 'students' && students.length > 0 && <span className="nav-count">{students.length}</span>}</button>
  }

  return <div className={'app-shell ' + (busy ? 'is-refreshing-lists' : '')} dir={dir}>
    <aside className="sidebar glass">
      <button className="brand-button" onClick={() => navigate('dashboard')} aria-label={tr('العودة إلى لوحة التحكم', 'Back to Dashboard')}><span className="brand-mark">{branding.logoDataUrl ? <img src={branding.logoDataUrl} alt={tr('شعار الدار', 'Academy logo')} /> : <BookOpen size={24} />}</span><span className="brand-copy"><strong>{branding.brandName}</strong><span>{tr('لوحة الإدارة', 'Admin Console')}</span></span></button>
      <nav className="nav-list" aria-label={tr('القائمة الرئيسية', 'Main Navigation')}>
        {([
          ['daily', tr('العمليات اليومية', 'Daily')],
          ['academic', tr('الأكاديمية', 'Academy')],
          ['admin', tr('المالية والإدارة', 'Finance & Admin')],
        ] as const).map(([groupKey, groupTitle]) => {
          const items = localizedPages.filter((it) => it.group === groupKey)
          if (items.length === 0) return null
          return (
            <div key={groupKey} className="nav-group">
              <div className="side-section">{groupTitle}</div>
              {items.map((item) => navButton(item, () => navigate(item.id)))}
            </div>
          )
        })}
      </nav>
      <div className="sidebar-account"><span className="avatar">{avatarAvailable && <img src={'/api/auth/profile/avatar?v=' + avatarVersion} alt="" onError={() => setAvatarAvailable(false)} onLoad={() => setAvatarAvailable(true)} />}{!avatarAvailable && session.displayName.slice(0, 1)}</span><div><strong>{session.displayName}</strong><small>@{session.username}</small></div><button className="small-icon-button" title={t('common.logout')} onClick={() => void logout()}><LogOut size={15} /></button></div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <div className="welcome"><span className="eyebrow">{tr('مساحة إدارية خاصة', 'Private Admin Workspace')}</span><h1>{localizedTitle}</h1><p>{branding.brandName}</p></div>
        <div className="top-actions">
          <QuickSearch items={searchItems} />
          <AssistantButton />
          <LanguageToggle compact />
          <button className="icon-button refresh-button" data-tour="admin.topbar.refresh" title={busy ? tr('جارٍ تحديث القوائم', 'Refreshing lists') : tr('تحديث كل القوائم', 'Refresh all lists')} aria-label={tr('تحديث كل القوائم', 'Refresh all lists')} aria-busy={busy} disabled={busy} onClick={() => { void refreshAll(); window.dispatchEvent(new Event('dar:refresh-system')) }}><RefreshCw size={17} /></button>
          <TourLauncher tour={adminTour} userId={session.id} auto />
          <PersonalReminderCenter permission={ctx.notificationPermission} onEnableNotifications={ctx.enableNotifications} notify={ctx.notifySystem} />
          <button className="icon-button desktop-shell-action" aria-label={tr('تغيير كلمة المرور', 'Change Password')} title={tr('تغيير كلمة المرور', 'Change Password')} onClick={() => setPasswordDialogOpen(true)}><KeyRound size={17} /></button>
          <button className="icon-button theme-toggle desktop-shell-action" aria-label={tr('تغيير المظهر', 'Toggle Theme')} title={theme === 'dark' ? t('common.themeLight') : t('common.themeDark')} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
      </header>
      <ProfileReminder key={session.id} userId={session.id} management />
      <LazyBoundary key={page} label={t('common.loading')} page={localizedTitle || tr('لوحة الإدارة', 'Admin Console')} onHome={() => navigate('dashboard')}>
      {ZZErrorBomb && <ZZErrorBomb scope="page" />}
      <AnimatePresence mode="wait">
        {page === 'dashboard' && has('dashboard.read') && <DashboardPage ctx={ctx} />}
        {page === 'notifications' && has('dashboard.read') && <NotificationsPage ctx={ctx} />}
        {page === 'requests' && has('attendance.edit') && <AdminRequestsPage ctx={ctx} />}
        {page === 'members' && <MembersPage ctx={ctx} />}
        {page === 'students' && <StudentsPage ctx={ctx} />}
        {page === 'teachers' && <TeachersPage ctx={ctx} />}
        {page === 'teacher-notes' && has('teachers.read') && <TeacherNotesPage />}
        {page === 'circles' && <CirclesPage ctx={ctx} />}
        {page === 'schedule' && <SchedulePage ctx={ctx} />}
        {page === 'payments' && <PaymentsPage ctx={ctx} />}
        {page === 'meet' && has('meet.view') && <MeetPage ctx={ctx} />}
        {page === 'users' && <UsersPage ctx={ctx} />}
        {page === 'system' && <SystemPage ctx={ctx} />}
      </AnimatePresence>
      </LazyBoundary>
      {gate === 'ready' && visiblePages.length === 0 && <motion.section className="system-panel glass access-denied-panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><span className="system-heading-icon"><LockKeyhole size={22} /></span><h2>{tr('لا توجد صلاحيات مخصصة لهذا الحساب', 'No Permissions Assigned')}</h2><p>{tr('حسابك لا يملك صلاحية عرض أي قسم في لوحة الإدارة. اطلب من مدير الدار منح الصلاحيات المطلوبة، ثم سجّل الخروج وادخل مرة أخرى.', 'Your account does not have permission to view any management section. Ask an administrator to grant access, then sign out and back in.')}</p><button type="button" className="primary-button" onClick={() => void logout()}>{t('common.logout')}</button></motion.section>}
      <footer className="app-footer"><div>{t('home.footer.rights', { brand: branding.brandName })} <span>•</span> {tr('لوحة الإدارة الداخلية', 'Management Console')}</div><SocialLinks branding={branding} /></footer>
    </main>

    {localizedPages.length > 0 && <AdminMobileNav pages={localizedPages} page={page} waiting={{ requests: waiting.requests, notifications: waiting.notifications }} account={{ displayName: session.displayName, username: session.username, avatarUrl: avatarAvailable ? '/api/auth/profile/avatar?v=' + avatarVersion : null, initial: session.displayName.slice(0, 1), theme }} onNavigate={navigate} onAvatarError={() => setAvatarAvailable(false)} onPassword={() => setPasswordDialogOpen(true)} onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')} onLogout={() => void logout()} />}


    <DialogErrorBoundary page={localizedTitle || tr('لوحة الإدارة', 'Admin Console')} onHome={() => navigate('dashboard')}>
    {ZZErrorBomb && <ZZErrorBomb scope="dialog" />}
    <ApplicationDialogs ctx={ctx} />
    <AnimatePresence>{passwordDialogOpen && <Modal title={tr('تغيير كلمة المرور', 'Change Password')} subtitle={tr(`اكتب كلمة المرور الحالية ثم اختر كلمة مرور جديدة (${passwordHint()}).`, `Enter your current password then choose a new one (at least ${MIN_PASSWORD_LENGTH} characters).`)} close={closePasswordDialog}><form onSubmit={submitPasswordChange} className="form-grid"><Field label={tr('كلمة المرور الحالية *', 'Current Password *')} wide><input type="password" autoComplete="current-password" required value={passwordForm.currentPassword} onChange={e => setPasswordForm(f => ({ ...f, currentPassword: e.target.value }))} /></Field><Field label={tr('كلمة المرور الجديدة *', 'New Password *')} wide><input type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={passwordForm.newPassword} onChange={e => setPasswordForm(f => ({ ...f, newPassword: e.target.value }))} /></Field><Field label={tr('تأكيد كلمة المرور الجديدة *', 'Confirm New Password *')} wide><input type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={passwordForm.confirmPassword} onChange={e => setPasswordForm(f => ({ ...f, confirmPassword: e.target.value }))} /></Field><div className="wide"><ModalActions saving={passwordChanging} onCancel={closePasswordDialog} saveLabel={tr('حفظ كلمة المرور', 'Save Password')} /></div></form></Modal>}</AnimatePresence>
    </DialogErrorBoundary>
  </div>
}

export default function App() {
  return <MotionRoot><AdminShell /></MotionRoot>
}
