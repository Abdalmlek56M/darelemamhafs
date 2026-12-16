import ProfileReminder from '../portal/ProfileReminder'
import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CloudUpload, LogOut, WifiOff } from 'lucide-react'
import { teacherApi, TeacherApiError } from './teacherApi'
import type {
  EarningsResponse, EndResponse, NotificationsResponse, Page, RosterResponse, Slot,
  SubscriptionsResponse, TeacherSession, TodayResponse,
} from './teacherTypes'
import TeacherLogin from './TeacherLogin'
import TeacherNav from './TeacherNav'
import LazyBoundary from '../components/common/LazyBoundary'
import { useLocale } from '../i18n'

const TeacherHome = lazy(() => import('./TeacherHome'))
const TeacherCalendar = lazy(() => import('./TeacherCalendar'))
const TeacherHistory = lazy(() => import('./TeacherHistory'))
const LiveRoomsPanel = lazy(() => import('../liveRooms/LiveRoomsPanel'))
const TeacherLive = lazy(() => import('./TeacherLive'))
const TeacherRoster = lazy(() => import('./TeacherRoster'))
const TeacherNotifications = lazy(() => import('./TeacherNotifications'))
const TeacherSubscriptions = lazy(() => import('./TeacherSubscriptions'))
const TeacherAccount = lazy(() => import('./TeacherAccount'))
const TeacherRequests = lazy(() => import('./TeacherRequests'))
const SupervisorWorkspace = lazy(() => import('./SupervisorWorkspace'))
const ZZErrorBomb = import.meta.env.VITE_ZZ_TEST_ERRORS === '1' ? lazy(() => import('../test/ErrorBomb')) : null

const PAGE_TITLES: Record<string, string> = { home: 'اليوم', live: 'الحلقة', roster: 'الحضور', notifications: 'التنبيهات', subscriptions: 'الاشتراكات', account: 'حسابي', requests: 'الطلبات', calendar: 'التقويم', history: 'السجل' }
import { loginErrorMessage } from '../lib/userMessages'
import { useTeacherOutbox } from './useTeacherOutbox'
import './teacher.css'
import './calendar-history.css'
import './staff-layout.css'

type Props = { mode: 'teacher' | 'supervisor' }

function has(session: TeacherSession | null, permission: string) {
  return !!session?.permissionCodes.includes(permission)
}

import { useTeacherAppState } from './useTeacherAppState'

type TeacherAppState = ReturnType<typeof useTeacherAppState>

export default function TeacherAppView(props: TeacherAppState) {
  const { dir, tr } = useLocale()
  const {
    session, setSession, checking, setChecking,
    loginBusy, setLoginBusy, loginError, setLoginError,
    page, setPage, today, setToday,
    earnings, setEarnings, todayLoading, setTodayLoading,
    todayError, setTodayError, activeSessionId, setActiveSessionId,
    activeSlot, setActiveSlot, endResult, setEndResult,
    roster, setRoster, rosterLoading, setRosterLoading,
    rosterError, setRosterError, notifications, setNotifications,
    notifLoading, setNotifLoading, notifError, setNotifError,
    subscriptions, setSubscriptions, subsLoading, setSubsLoading,
    subsError, setSubsError, busy, setBusy,
    error, setError, todayRequested, notificationsRequested,
    canTeacher, outbox, canSupervisor, canSubscriptions,
    canEarnings, canSelfPassword, canTeacherRequests, canFinance,
    canUnpaid, canLive, canAbsences, canStudents,
    canAddStudents, canStudentsNotes, canCircles, canTeachers,
    canTeacherNotes, canRequests, canCommunicate, canCorrect,
    unread, loadToday, loadNotifications, loadSubscriptions,
    login, logout, start, openLive,
    loadRoster, openRoster, end, submit,
    read, readAll, resolve, openAction,
    liveSlot,
  } = props
  if (checking) return <div className="teacher-app"><div className="t-empty">{tr('جارٍ التحقق من الجلسة…', 'Verifying session…')}</div></div>
  if (!session) return <div className="teacher-app" dir={dir}><TeacherLogin busy={loginBusy} error={loginError} onLogin={login} /></div>

  if (!canTeacher && !canSupervisor) {
    return <div className="teacher-app" dir={dir}><div className="t-login"><div className="t-login-card"><h1>{tr('لا يوجد وصول', 'No Access')}</h1><p className="t-muted">{tr('هذا الحساب غير مرتبط بصلاحية معلم أو مشرف. راجع المدير.', 'This account is not assigned Teacher or Supervisor permissions. Contact an admin.')}</p><button className="t-secondary" onClick={() => void logout()}><LogOut size={16} /> {tr('خروج', 'Sign Out')}</button></div></div></div>
  }

  if (canTeacher && !session.teacherId && page !== 'supervisor') {
    return (
      <div className="teacher-app" dir={dir}>
        <div className="t-login">
          <div className="t-login-card" role="alert">
            <h1>{tr('الحساب غير مرتبط بملف معلم', 'Account Not Linked to a Teacher Profile')}</h1>
            <p className="t-muted">{tr('هذا الحساب غير مرتبط بسجل معلم بعد. اطلب من الإدارة ربط الحساب بسجل المعلم ثم أعد المحاولة.', 'Ask administration to link this account to a teacher profile, then try again.')}</p>
            <button className="t-secondary" onClick={() => void logout()}><LogOut size={16} /> {tr('تسجيل الخروج', 'Sign Out')}</button>
          </div>
        </div>
      </div>
    )
  }

  const canCalendar = canTeacher && has(session, 'teacher.calendar')
  const canHistory = canTeacher && has(session, 'teacher.history.self')
  const canRoster = canTeacher && has(session, 'teacher.students.read')
  const canAttend = canTeacher && has(session, 'teacher.attendance')
  const activeStatus = (roster?.sessionId === activeSessionId && roster?.sessionStatus) || liveSlot?.sessionStatus
  const restricted = (page === 'calendar' && !canCalendar) || (page === 'history' && !canHistory)
    || (page === 'requests' && !canTeacherRequests) || (page === 'subscriptions' && !canSubscriptions)
    || (page === 'roster' && !canRoster) || (page === 'live' && !canAttend)

  if (page === 'supervisor' && canSupervisor) {
    return (
      <LazyBoundary key="supervisor" label="جارٍ تحميل مساحة الإشراف…" page="مساحة الإشراف" onHome={() => setPage(canTeacher ? 'home' : 'supervisor')}>
      <SupervisorWorkspace
        session={session}
        unread={unread}
        canTeacherPortal={canTeacher}
        canLive={canLive}
        canAbsences={canAbsences}
        canStudents={canStudents}
        canAddStudents={canAddStudents}
        canStudentsNotes={canStudentsNotes}
        canCircles={canCircles}
        canTeachers={canTeachers}
        canTeacherNotes={canTeacherNotes}
        canRequests={canRequests}
        canCommunicate={canCommunicate}
        canUnpaid={canUnpaid}
        canFinance={canFinance}
        canCorrect={canCorrect}
        onBackToTeacher={canTeacher ? () => setPage('home') : undefined}
        onAccount={() => setPage('account')}
        onLogout={() => void logout()}
        onNotificationsRefresh={() => void loadNotifications()}
      />
      </LazyBoundary>
    )
  }

  return (
    <div dir={dir} className={`teacher-app teacher-shell ${page === 'supervisor' ? 'is-supervisor' : ''} ${(!outbox.online || outbox.pending > 0 || outbox.legacy > 0) ? 'has-connectivity' : ''}`}>
      {(!outbox.online || outbox.pending > 0 || outbox.legacy > 0) && (
        <div className={`t-connectivity-banner ${outbox.online ? 'is-pending' : 'is-offline'}`} role="status">
          {outbox.online ? <CloudUpload size={14} /> : <WifiOff size={14} />}
          <span>{outbox.online ? `${outbox.pending} تسجيل حضور بانتظار الإرسال.` : 'لا يوجد اتصال. الحضور الذي تسجله سيُحفظ على الجهاز ويُرسل تلقائيًا.'}</span>
          {outbox.legacy > 0 && <span className="t-outbox-legacy">{outbox.legacy} تسجيل حضور قديم بحاجة للنقل إلى حسابك.</span>}
          {outbox.needsReview > 0 && <span className="t-outbox-warn">{outbox.needsReview} تسجيل بحاجة لمراجعة يدوية.</span>}
          {outbox.lastError && <span className="t-outbox-error">{outbox.lastError}</span>}
          {outbox.online && outbox.legacy > 0 && (
            <button type="button" className="t-outbox-claim" onClick={() => void outbox.claimLegacy()}>نقل إلى حسابي</button>
          )}
          {outbox.online && outbox.pending > 0 && (
            <button type="button" className="t-outbox-retry" onClick={() => void outbox.retryAll()}>إعادة المحاولة</button>
          )}
        </div>
      )}
      <main className="teacher-main">
          <ProfileReminder key={session.id} userId={session.id} />
        <LazyBoundary key={page} label="جارٍ تحميل الصفحة…" page={PAGE_TITLES[page] || 'بوابة المعلمين'} onHome={() => setPage('home')}>
        {ZZErrorBomb && <ZZErrorBomb scope="page" />}
        {restricted && <div className="t-empty">لا يملك هذا الحساب صلاحية فتح هذه الصفحة.</div>}
        {page === 'home' && canTeacher && (
          <TeacherHome
            today={today}
            earnings={earnings}
            loading={todayLoading}
            error={todayError ?? error}
            onRefresh={() => void loadToday()}
            onStart={(slot) => void start(slot)}
            onOpenLive={(id) => void openLive(id)}
            onOpenRoster={(id) => void openRoster(id)}
            onNotifications={() => setPage('notifications')}
            onSubscriptions={() => setPage('subscriptions')}
            busy={busy}
            canAttend={canAttend}
            canRoster={canRoster}
            onCalendar={canCalendar ? () => setPage('calendar') : undefined}
            onHistory={canHistory ? () => setPage('history') : undefined}
            onRequests={canTeacherRequests ? () => setPage('requests') : undefined}
            onLogout={() => void logout()}
            canSubscriptions={canSubscriptions}
            canEarnings={canEarnings}
            unread={unread}
            tourUserId={session.id}
          />
        )}
        {page === 'live' && canAttend && !activeSessionId && <div className="t-empty">لا توجد حلقة جارية.</div>}
        {page === 'live' && canAttend && activeSessionId && (
          <TeacherLive
            slot={liveSlot}
            sessionId={activeSessionId}
            hourlyRate={today?.teacher.hourlyRate ?? 0}
            scheduledMinutes={liveSlot?.durationMinutes ?? 90}
            startedAt={liveSlot?.startedAt ?? null}
            busy={busy}
            error={error}
            canEarnings={canEarnings}
            onBack={() => setPage('home')}
            onEnd={end}
          />
        )}
        {page === 'roster' && canRoster && !activeSessionId && <div className="t-empty">لا توجد حلقة جارية.</div>}
        {page === 'roster' && canRoster && activeSessionId && (
          <TeacherRoster
            key={activeSessionId}
            canAttend={canAttend}
            canWriteHifz={canAttend || has(session, 'teacher.notes.write')}
            roster={roster?.sessionId === activeSessionId ? roster : null}
            slot={liveSlot}
            endResult={endResult}
            hourlyRate={today?.teacher.hourlyRate ?? 0}
            loading={rosterLoading}
            busy={busy}
            error={rosterError ?? error}
            canEarnings={canEarnings}
            onBack={() => setPage('home')}
            onSubmit={submit}
            onDone={() => { setPage('home'); setRoster(null); setActiveSessionId(null); setActiveSlot(null); setEndResult(null) }}
          />
        )}
        {page === 'notifications' && (
          <TeacherNotifications
            loading={notifLoading}
            error={notifError}
            canResolve={canCorrect}
            busy={busy}
            onRefresh={() => void loadNotifications()}
            onRead={(id) => void read(id)}
            onReadAll={() => void readAll()}
            onResolve={resolve}
            onAction={openAction}
            onUnreadChange={(value) => setNotifications((current) => current ? { ...current, counts: { ...current.counts, unread: value } } : current)}
          />
        )}
        {page === 'subscriptions' && canSubscriptions && (
          <TeacherSubscriptions
            data={subscriptions}
            loading={subsLoading}
            error={subsError}
            onRefresh={() => void loadSubscriptions()}
            onBack={() => setPage('home')}
          />
        )}
        {page === 'account' && (
          <TeacherAccount
            session={session}
            canSelfPassword={canSelfPassword}
            onBack={canTeacher || canSupervisor ? () => setPage(canTeacher ? 'home' : 'supervisor') : undefined}
            onLogout={() => void logout()}
          />
        )}
        {page === 'requests' && canTeacherRequests && <TeacherRequests today={today} canCalendar={canCalendar} />}
        {page === 'calendar' && canCalendar && <TeacherCalendar canAttend={canAttend} canRoster={canRoster} onBack={() => setPage('home')} onOpenLive={(id) => void openLive(id)} onOpenRoster={(id, item) => void openRoster(id, item)} />}
        {page === 'history' && canHistory && <TeacherHistory onBack={() => setPage('home')} />}
        </LazyBoundary>
      </main>

      <TeacherNav
        page={page}
        unread={unread}
        canTeacher={canTeacher}
        canRequests={canTeacherRequests}
        canCalendar={canCalendar}
        canHistory={canHistory}
        canSupervisor={canSupervisor}
        canSubscriptions={canSubscriptions}
        canOpenLive={canAttend && activeStatus === 'in_progress'}
        canRoster={canRoster && (activeStatus === 'in_progress' || activeStatus === 'awaiting_attendance')}
        activeSessionId={activeSessionId}
        onNavigate={setPage}
        onOpenRoster={(sessionId) => void openRoster(sessionId)}
      />
    </div>
  )
}
