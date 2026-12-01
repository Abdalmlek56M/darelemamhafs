import { useCallback, useState, type MutableRefObject } from 'react'
import type {
  AdminUser, AdExpense, AttendanceRow, Circle, CollectionRow, Notice, OperatingExpense, Permission,
  SavedReport, ScheduleSlot, Session, Student, StudentAttendanceSummary, Teacher,
} from '../domain/types'
import { request } from '../services/apiClient'
import { initialLoadStatus, loadFailureMessage, type LoadStatusMap } from '../lib/loadStatus'

export const TRACKED_LOADS = ['students', 'teachers', 'circles', 'scheduleSlots', 'advertisingExpenses', 'operatingExpenses', 'reports', 'attendance', 'studentSummaries'] as const
export type TrackedLoad = (typeof TRACKED_LOADS)[number]

/** Lists a screen pages by itself: after a save they only get a "stale" signal (see ListVersions). */
export const VERSIONED_LISTS = ['students', 'teachers', 'circles', 'collections', 'users'] as const
export type VersionedList = (typeof VERSIONED_LISTS)[number]
export type ListVersions = Record<VersionedList, number>
export const initialListVersions = (): ListVersions => ({ students: 0, teachers: 0, circles: 0, collections: 0, users: 0 })

/** Lists that are only fetched while a screen or dialog that needs them is open (UI-36). */
export type LazyList = 'students' | 'collections' | 'advertisingExpenses' | 'operatingExpenses' | 'reports' | 'users' | 'attendance'
export type WantedLists = Partial<Record<LazyList, boolean>>

type HealthState = 'checking' | 'connected' | 'down'

type DarDataLoadersOptions = {
  session: Session | null
  currentMonthValue: string
  busy: boolean
  setBusy: (value: boolean) => void
  setToast: (notice: Notice) => void
  setHealth: (value: HealthState) => void
  setStudents: (value: Student[]) => void
  setTeachers: (value: Teacher[]) => void
  setCircles: (value: Circle[]) => void
  setScheduleSlots: (value: ScheduleSlot[]) => void
  setAttendanceRows: (value: AttendanceRow[]) => void
  setStudentAttendanceSummaries: (value: StudentAttendanceSummary[]) => void
  setAdvertisingExpenses: (value: AdExpense[]) => void
  setOperatingExpenses: (value: OperatingExpense[]) => void
  setCollections: (value: CollectionRow[]) => void
  setReports: (value: SavedReport[]) => void
  setUsers: (value: AdminUser[]) => void
  setPermissions: (value: Permission[]) => void
  /** When given, a lazy list is only fetched while its flag is true; otherwise it just reports "changed". */
  wanted?: MutableRefObject<WantedLists>
}

const anyOf = (session: Session | null, codes: string[]) => Boolean(session?.permissionCodes.some(code => codes.includes(code)))
const SCHEDULE_READ = ['schedule.read', 'schedule.edit', 'attendance.read', 'attendance.edit']
const ATTENDANCE_READ = ['attendance.read', 'attendance.edit']
const monthParam = (value: string) => encodeURIComponent(value)

/**
 * Data loaders for the legacy dashboard. Every loader is permission-gated here as well as on the API,
 * so the UI never renders data the session cannot read.
 *  - `loadBase` runs at sign-in: health plus the small lists every screen uses (teachers, circles, weekly slots).
 *  - Big lists (students, collections, expenses, reports, users, attendance) load when a screen needs them.
 *  - `refreshAll` is the refresh button: reloads the base and signals every open list to reload.
 */
export default function useDarDataLoaders({
  session, currentMonthValue, busy, setBusy, setToast, setHealth,
  setStudents, setTeachers, setCircles, setScheduleSlots, setAttendanceRows, setStudentAttendanceSummaries,
  setAdvertisingExpenses, setOperatingExpenses, setCollections, setReports, setUsers, setPermissions, wanted,
}: DarDataLoadersOptions) {
  const [loadStatus, setLoadStatus] = useState<LoadStatusMap<TrackedLoad>>(() => initialLoadStatus(TRACKED_LOADS))
  const [listVersions, setListVersions] = useState<ListVersions>(initialListVersions)
  const mark = useCallback((key: TrackedLoad, patch: Partial<LoadStatusMap<TrackedLoad>[TrackedLoad]>) => {
    setLoadStatus(current => ({ ...current, [key]: { ...current[key], ...patch } }))
  }, [])
  const touch = useCallback((key: VersionedList) => setListVersions(current => ({ ...current, [key]: current[key] + 1 })), [])
  const isWanted = useCallback((key: LazyList) => !wanted || wanted.current[key] === true, [wanted])
  /** Runs a loader and records loading / failed / loaded for `key`; the error still reaches the caller. */
  const track = useCallback(async <T,>(key: TrackedLoad, run: () => Promise<T>): Promise<T> => {
    mark(key, { loading: true, error: null })
    try {
      const result = await run()
      mark(key, { loading: false, loadedOnce: true })
      return result
    } catch (error) {
      mark(key, { loading: false, error: loadFailureMessage(error) })
      throw error
    }
  }, [mark])
  const can = useCallback((code: string) => Boolean(session?.permissionCodes.includes(code)), [session])

  const checkHealth = useCallback(async () => {
    try {
      const result = await request<{ status?: string; database?: string }>('/health')
      setHealth(result.status === 'ok' || result.database === 'connected' ? 'connected' : 'down')
    } catch { setHealth('down') }
  }, [setHealth])

  // `quiet` = the screen asked for the data itself (no "saved something" signal for the paged lists).
  const loadStudents = useCallback(async (quiet = false) => {
    if (!can('students.read')) return
    if (isWanted('students')) setStudents(await track('students', () => request<Student[]>('/api/students')))
    if (!quiet) touch('students')
  }, [can, setStudents, isWanted, touch, track])

  const loadTeachers = useCallback(async () => {
    if (!can('teachers.read')) return
    setTeachers(await track('teachers', () => request<Teacher[]>('/api/teachers')))
    touch('teachers')
  }, [can, setTeachers, track, touch])

  const loadCircles = useCallback(async () => {
    if (!can('circles.read')) return
    setCircles(await track('circles', () => request<Circle[]>('/api/circles')))
    touch('circles')
  }, [can, setCircles, track, touch])

  const loadScheduleSlots = useCallback(async () => {
    if (!anyOf(session, SCHEDULE_READ)) return
    setScheduleSlots(await track('scheduleSlots', () => request<ScheduleSlot[]>('/api/schedule-slots')))
  }, [session, setScheduleSlots, track])

  const loadAttendance = useCallback(async (target = currentMonthValue) => {
    if (!anyOf(session, ATTENDANCE_READ) || !isWanted('attendance')) return
    const summaries = track('studentSummaries', () => request<StudentAttendanceSummary[]>(`/api/student-attendance/session-summary?month=${monthParam(target)}`))
      .catch(() => null)
    setAttendanceRows(await track('attendance', () => request<AttendanceRow[]>(`/api/teacher-attendance?month=${monthParam(target)}`)))
    // A failed summary keeps old numbers off the screen: the page reads loadStatus.studentSummaries.
    const studentSummaries = await summaries
    if (studentSummaries) setStudentAttendanceSummaries(studentSummaries)
  }, [session, currentMonthValue, setAttendanceRows, setStudentAttendanceSummaries, track, isWanted])

  const loadAdvertisingExpenses = useCallback(async (target = currentMonthValue) => {
    if (!can('finance.read') || !isWanted('advertisingExpenses')) return
    setAdvertisingExpenses(await track('advertisingExpenses', () => request<AdExpense[]>(`/api/advertising-expenses?month=${monthParam(target)}`)))
  }, [can, currentMonthValue, setAdvertisingExpenses, track, isWanted])

  const loadOperatingExpenses = useCallback(async (target = currentMonthValue) => {
    if (!can('finance.read') || !isWanted('operatingExpenses')) return
    setOperatingExpenses(await track('operatingExpenses', () => request<OperatingExpense[]>(`/api/operating-expenses?month=${monthParam(target)}`)))
  }, [can, currentMonthValue, setOperatingExpenses, track, isWanted])

  const loadCollections = useCallback(async (target = currentMonthValue, quiet = false) => {
    if (!can('finance.read')) return
    if (isWanted('collections')) setCollections(await request<CollectionRow[]>(`/api/collections?month=${monthParam(target)}`))
    if (!quiet) touch('collections')
  }, [can, currentMonthValue, setCollections, isWanted, touch])

  const loadReports = useCallback(async (target = currentMonthValue) => {
    if (!can('finance.read') || !isWanted('reports')) return
    setReports(await track('reports', () => request<SavedReport[]>(`/api/collection-reports?month=${monthParam(target)}`)))
  }, [can, currentMonthValue, setReports, track, isWanted])

  const loadUsers = useCallback(async (quiet = false) => {
    if (!can('users.manage')) return
    if (isWanted('users')) {
      const [accountRows, permissionRows] = await Promise.all([
        request<AdminUser[]>('/api/admin/users'),
        request<Permission[]>('/api/admin/permissions'),
      ])
      setUsers(accountRows)
      setPermissions(permissionRows)
    }
    if (!quiet) touch('users')
  }, [can, setUsers, setPermissions, isWanted, touch])

  /** Sign-in load: only what every screen needs. Failures are recorded per list and shown by the screens. */
  const loadBase = useCallback(async () => {
    const results = await Promise.allSettled([checkHealth(), loadTeachers(), loadCircles(), loadScheduleSlots()])
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
    if (failure) setToast({ tone: 'error', text: failure.reason instanceof Error ? failure.reason.message : 'تعذر تحميل بعض البيانات.' })
  }, [checkHealth, loadTeachers, loadCircles, loadScheduleSlots, setToast])

  const refreshAll = useCallback(async () => {
    if (busy) return
    setBusy(true)
    const jobs: Promise<unknown>[] = [checkHealth(), loadTeachers(), loadCircles(), loadScheduleSlots(), loadStudents(), loadAttendance(),
      loadCollections(), loadReports(), loadAdvertisingExpenses(), loadOperatingExpenses(), loadUsers()]
    try {
      const results = await Promise.allSettled(jobs)
      const failures = results.filter(result => result.status === 'rejected') as PromiseRejectedResult[]
      if (failures.length) {
        setToast({ tone: 'error', text: failures[0].reason instanceof Error ? failures[0].reason.message : 'تعذر تحديث بعض البيانات.' })
      }
    } finally {
      setBusy(false)
    }
  }, [busy, checkHealth, loadTeachers, loadCircles, loadScheduleSlots, loadStudents, loadAttendance, loadAdvertisingExpenses, loadOperatingExpenses, loadCollections, loadReports, loadUsers, setBusy, setToast])

  return {
    checkHealth, loadStudents, loadTeachers, loadCircles, loadScheduleSlots, loadAttendance,
    loadAdvertisingExpenses, loadOperatingExpenses, loadCollections, loadReports, loadUsers,
    loadBase, refreshAll, loadStatus, listVersions,
  }
}
