import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { teacherApi, TeacherApiError } from './teacherApi'
import type {
  EarningsResponse, EndResponse, Page, RosterResponse, Slot, SubscriptionsResponse, TeacherSession, TodayResponse,
  NotificationsResponse,
} from './teacherTypes'
import type { TeacherCalendarSession } from './teacherCalendarTypes'
import { loginErrorMessage } from '../lib/userMessages'
import { useTeacherOutbox } from './useTeacherOutbox'
import { roomApi } from '../room/roomApi'
import { useUrlTabSync } from '../lib/urlTab'

/** Screens a refresh may return to. A running class or roster is not restored (it needs its live state). */
const restorablePages: Page[] = ['home', 'notifications', 'subscriptions', 'account', 'requests', 'calendar', 'history', 'supervisor']

function has(session: TeacherSession | null, permission: string) {
  return !!session?.permissionCodes.includes(permission)
}
export function useTeacherAppState(mode: 'teacher' | 'supervisor') {
  const [session, setSession] = useState<TeacherSession | null>(null)
  const [checking, setChecking] = useState(true)
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [page, setPage] = useState<Page>(mode === 'supervisor' ? 'supervisor' : 'home')

  const [today, setToday] = useState<TodayResponse | null>(null)
  const [earnings, setEarnings] = useState<EarningsResponse | null>(null)
  const [todayLoading, setTodayLoading] = useState(false)
  const [todayError, setTodayError] = useState<string | null>(null)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [activeSlot, setActiveSlot] = useState<Slot | null>(null)
  const [endResult, setEndResult] = useState<EndResponse | null>(null)

  const [roster, setRoster] = useState<RosterResponse | null>(null)
  const [rosterLoading, setRosterLoading] = useState(false)
  const [rosterError, setRosterError] = useState<string | null>(null)

  const [notifications, setNotifications] = useState<NotificationsResponse | null>(null)
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifError, setNotifError] = useState<string | null>(null)

  const [subscriptions, setSubscriptions] = useState<SubscriptionsResponse | null>(null)
  const [subsLoading, setSubsLoading] = useState(false)
  const [subsError, setSubsError] = useState<string | null>(null)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const todayRequested = useRef(false)
  const notificationsRequested = useRef(false)

  const canTeacher = has(session, 'teacher.portal')
  const outbox = useTeacherOutbox(session)
  const canSupervisor = has(session, 'supervisor.portal')
  const canSubscriptions = has(session, 'teacher.subscriptions.read')
  const canEarnings = has(session, 'teacher.earnings.self')
  const canSelfPassword = has(session, 'account.password.self')
  const canTeacherRequests = has(session, 'teacher.requests')
  const canFinance = has(session, 'finance.read')
  const canUnpaid = has(session, 'supervisor.unpaid') || canFinance
  const canLive = has(session, 'supervisor.live')
  const canAbsences = has(session, 'supervisor.absences')
  const canStudents = has(session, 'supervisor.students.read')
  const canAddStudents = has(session, 'supervisor.students.create')
  const canStudentsNotes = has(session, 'supervisor.students.notes')
  const canCircles = has(session, 'supervisor.circles.read')
  const canTeachers = has(session, 'supervisor.teachers.read')
  const canTeacherNotes = has(session, 'supervisor.teachers.notes')
  const canRequests = has(session, 'supervisor.attendance.requests')
  const canCommunicate = has(session, 'supervisor.communication')
  const canCorrect = has(session, 'supervisor.attendance.correct') || has(session, 'attendance.edit')
  const unread = notifications?.counts.unread ?? 0

  const loadToday = useCallback(async () => {
    if (!has(session, 'teacher.portal')) return null
    setTodayLoading(true)
    setTodayError(null)
    try {
      const data = await teacherApi.today()
      setToday(data)
      if (canEarnings) {
        try { setEarnings(await teacherApi.earnings()) } catch { /* optional if the permission is missing */ }
      } else {
        setEarnings(null)
      }
      return data
    } catch (err) {
      if (err instanceof TeacherApiError && err.status === 401) {
        setSession(null)
        return null
      }
      setTodayError(err instanceof TeacherApiError ? err.message : 'تعذر تحميل حلقاتك.')
      return null
    } finally {
      setTodayLoading(false)
    }
  }, [session, canEarnings])

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true)
    setNotifError(null)
    try {
      setNotifications(await teacherApi.notifications('all'))
    } catch (err) {
      setNotifError(err instanceof TeacherApiError ? err.message : 'تعذر تحميل التنبيهات.')
    } finally {
      setNotifLoading(false)
    }
  }, [])

  const loadSubscriptions = useCallback(async () => {
    setSubsLoading(true)
    setSubsError(null)
    try {
      setSubscriptions(await teacherApi.subscriptions())
    } catch (err) {
      setSubsError(err instanceof TeacherApiError ? err.message : 'تعذر تحميل الاشتراكات.')
    } finally {
      setSubsLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    teacherApi.me()
      .then((me) => {
        if (!mounted) return
        setSession(me)
        const teacher = me.permissionCodes.includes('teacher.portal')
        const supervisor = me.permissionCodes.includes('supervisor.portal')
        setPage(mode === 'supervisor' && supervisor ? 'supervisor' : teacher ? 'home' : supervisor ? 'supervisor' : 'home')
      })
      .catch((err) => {
        if (mounted && !(err instanceof TeacherApiError)) setLoginError('تعذر الاتصال بالخادم.')
      })
      .finally(() => { if (mounted) setChecking(false) })
    return () => { mounted = false }
  }, [mode])

  useEffect(() => {
    if (!session || !canTeacher || !session.teacherId || todayRequested.current) return
    todayRequested.current = true
    void loadToday()
  }, [session, canTeacher, loadToday])

  // Poll just before the next slot so the start button unlocks without a manual refresh.
  useEffect(() => {
    if (!session || !canTeacher || !today) return
    const next = today.slots
      .filter(slot => !slot.sessionId && slot.sessionStatus !== 'completed' && !slot.canStart && (slot.minutesUntilStart ?? 0) > 0)
      .sort((a, b) => (a.minutesUntilStart ?? 0) - (b.minutesUntilStart ?? 0))[0]
    if (!next) return
    const delay = Math.min(Math.max((next.minutesUntilStart ?? 1) * 60_000 + 1_500, 1_000), 60_000)
    const timer = window.setTimeout(() => void loadToday(), delay)
    return () => window.clearTimeout(timer)
  }, [session, canTeacher, today, loadToday])

  useEffect(() => {
    if (!session || notificationsRequested.current) return
    notificationsRequested.current = true
    void loadNotifications()
  }, [session, loadNotifications])

  useEffect(() => {
    if (!session) return
    if (page === 'notifications') void loadNotifications()
    if (page === 'subscriptions' && canSubscriptions) void loadSubscriptions()
  }, [page, session, canSubscriptions, loadNotifications, loadSubscriptions])

  const login = async (username: string, password: string, rememberMe: boolean, turnstileToken?: string) => {
    setLoginBusy(true)
    setLoginError(null)
    try {
      const signedIn = await teacherApi.login(username, password, rememberMe, turnstileToken)
      todayRequested.current = false
      notificationsRequested.current = false
      setSession(signedIn)
      setError(null)
      try {
        const raw = localStorage.getItem('dar-teacher-profiles')
        const old = raw ? JSON.parse(raw) : []
        const profiles = Array.isArray(old) ? old.filter((item) => item && typeof item.username === 'string') : []
        const next = [
          { username: signedIn.username, displayName: signedIn.displayName, lastUsedAt: new Date().toISOString() },
          ...profiles.filter((item) => String(item.username).toLowerCase() !== signedIn.username.toLowerCase()),
        ].slice(0, 5)
        localStorage.setItem('dar-teacher-profiles', JSON.stringify(next))
        localStorage.setItem('dar-teacher-last-username', signedIn.username)
      } catch { /* saved profiles are a convenience; never block login */ }
      const teacher = signedIn.permissionCodes.includes('teacher.portal')
      const supervisor = signedIn.permissionCodes.includes('supervisor.portal')
      setPage(mode === 'supervisor' && supervisor ? 'supervisor' : teacher ? 'home' : supervisor ? 'supervisor' : 'home')
    } catch (err) {
      setLoginError(err instanceof TeacherApiError && err.status === 401 ? loginErrorMessage(401, err.message, err.serverMessage) : err instanceof TeacherApiError ? err.message : 'تعذر تسجيل الدخول.')
    } finally {
      setLoginBusy(false)
    }
  }

  const logout = async () => {
    try {
      await Promise.allSettled([
        teacherApi.logout(),
        fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }),
      ])
    } catch { /* clear local state anyway */ }
    setSession(null)
    setPage('home')
    setToday(null)
    setEarnings(null)
    setNotifications(null)
    setActiveSessionId(null)
    setActiveSlot(null)
    setRoster(null)
    todayRequested.current = false
    notificationsRequested.current = false
    window.location.replace('/login')
  }

  const start = async (slot: Slot) => {
    setBusy(true)
    setError(null)
    try {
      const started = await teacherApi.start(slot.id)
      // Auto-link teacher/session to the circle's LiveKit room when meetings are configured.
      void roomApi.openCircleRoom({ circleId: slot.circleId, sessionId: started.sessionId }).catch(() => undefined)
      setActiveSessionId(started.sessionId)
      const data = await loadToday()
      setActiveSlot(data?.slots.find((item) => item.sessionId === started.sessionId) ?? { ...slot, sessionId: started.sessionId, sessionStatus: started.status })
      setPage('live')
    } catch (err) {
      setError(err instanceof TeacherApiError ? err.message : 'تعذر بدء الحلقة.')
    } finally {
      setBusy(false)
    }
  }

  const openLive = async (sessionId: string) => {
    let slot = today?.slots.find((item) => item.sessionId === sessionId) ?? null
    if (!slot) {
      const data = await loadToday()
      slot = data?.slots.find((item) => item.sessionId === sessionId) ?? null
    }
    setActiveSessionId(sessionId)
    setActiveSlot(slot)
    setPage('live')
  }

  const rosterVersion = useRef(0)
  const loadRoster = async (sessionId: string, calendar?: TeacherCalendarSession) => {
    const version = ++rosterVersion.current
    setRoster(null)
    setRosterLoading(true)
    setRosterError(null)
    try {
      const data = await teacherApi.roster(sessionId)
      if (version !== rosterVersion.current) return
      setRoster({ ...data, circleName: calendar?.circleName, sessionStatus: data.sessionStatus ?? calendar?.sessionStatus })
    } catch (err) {
      if (version === rosterVersion.current) setRosterError(err instanceof TeacherApiError ? err.message : 'تعذر تحميل الطلاب.')
    } finally {
      if (version === rosterVersion.current) setRosterLoading(false)
    }
  }

  const openRoster = async (sessionId: string, calendar?: TeacherCalendarSession) => {
    setActiveSessionId(sessionId)
    const slot = today?.slots.find((item) => item.sessionId === sessionId) ?? (activeSlot?.sessionId === sessionId ? activeSlot : null)
    setActiveSlot(slot)
    setEndResult(null)
    setPage('roster')
    await loadRoster(sessionId, calendar)
  }

  const end = async (note: string) => {
    if (!activeSessionId) return
    setBusy(true)
    setError(null)
    try {
      const result = await teacherApi.end(activeSessionId, note)
      setEndResult(result)
      await Promise.all([loadRoster(activeSessionId), loadToday(), loadNotifications()])
      setPage('roster')
    } catch (err) {
      setError(err instanceof TeacherApiError ? err.message : 'تعذر إنهاء الحلقة.')
      throw err
    } finally {
      setBusy(false)
    }
  }

  const submit = async (marks: { enrollmentId: string; status: 'present' | 'excused' | 'absent'; note?: string }[]) => {
    if (!activeSessionId || roster?.sessionId !== activeSessionId || (roster.sessionStatus ?? liveSlot?.sessionStatus) !== 'awaiting_attendance')
      throw new Error('الحصة غير متاحة لتسجيل الحضور.')
    const counts = { present: marks.filter((mark) => mark.status === 'present').length, excused: marks.filter((mark) => mark.status === 'excused').length, absent: marks.filter((mark) => mark.status === 'absent').length, total: marks.length }
    setBusy(true)
    setError(null)
    try {
      if (!navigator.onLine) {
        await outbox.enqueue(activeSessionId, marks)
        return { ...counts, queued: true }
      }
      const result = await teacherApi.submit(activeSessionId, marks)
      await Promise.all([loadToday(), loadNotifications()])
      return result
    } catch (err) {
      if (!(err instanceof TeacherApiError) || err.status === 0) {
        try {
          await outbox.enqueue(activeSessionId, marks)
          return { ...counts, queued: true }
        } catch {
          setError('تعذر حفظ الحضور محليًا. أعد المحاولة عندما يعود الاتصال.')
          throw err
        }
      }
      setError(err.message)
      throw err
    } finally {
      setBusy(false)
    }
  }

  const read = async (id: string) => {
    try {
      await teacherApi.read(id)
      setNotifications((current) => current ? {
        ...current,
        counts: { ...current.counts, unread: Math.max(0, current.counts.unread - 1) },
        notifications: current.notifications.map((item) => item.id === id ? { ...item, readAt: new Date().toISOString() } : item),
      } : current)
    } catch { /* reading is best-effort */ }
  }

  const readAll = async () => {
    try {
      await teacherApi.readAll()
      setNotifications((current) => current ? {
        ...current,
        counts: { ...current.counts, unread: 0 },
        notifications: current.notifications.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })),
      } : current)
    } catch { /* reading is best-effort */ }
  }

  const resolve = async (id: string, note: string) => {
    await teacherApi.resolve(id, note)
    setNotifications((current) => current ? {
      ...current,
      counts: { ...current.counts, open: Math.max(0, current.counts.open - 1) },
      notifications: current.notifications.map((item) => item.id === id ? { ...item, status: 'resolved', resolutionNote: note } : item),
    } : current)
  }

  const openAction = (url: string) => {
    if (url.startsWith('/teacher/roster/')) {
      const id = url.split('/').pop()
      if (id) void openRoster(id)
      return
    }
    setPage(url.startsWith('/supervisor') ? 'supervisor' : 'home')
  }

  useUrlTabSync<Page>({ key: 'view', value: page, restorable: restorablePages, fallback: mode === 'supervisor' ? 'supervisor' : 'home', onChange: setPage, enabled: Boolean(session) })

  useEffect(() => {
    if (!session) return
    if (page === 'home' && !canTeacher && canSupervisor) setPage('supervisor')
    if (page === 'supervisor' && !canSupervisor && canTeacher) setPage('home')
  }, [session, page, canTeacher, canSupervisor])

  const liveSlot = useMemo(() => today?.slots.find((item) => !!activeSessionId && item.sessionId === activeSessionId) ?? activeSlot, [activeSlot, today, activeSessionId])

  return {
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
  }
}
