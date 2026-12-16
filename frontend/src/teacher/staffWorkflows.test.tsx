// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import SupervisorWorkspace from './SupervisorWorkspace'
import SupervisorAttendance from './SupervisorAttendance'
import SupervisorAbsences from './SupervisorAbsences'
import SupervisorTeacherNotes from './SupervisorTeacherNotes'
import SupervisorNotificationsDrawer from './SupervisorNotificationsDrawer'
import TeacherRequests from './TeacherRequests'
import TeacherHome from './TeacherHome'
import type { Slot, TodayResponse } from './teacherTypes'
import { demoStudents, demoStudentDetail } from './supervisorDemo'
import { teacherApi } from './teacherApi'
import { defaultMeta } from '../lib/pagination'

vi.mock('../portal/StudentHifzPanel', () => ({
  default: ({ circleId, canWrite, canIssueCertificate }: { circleId: string; canWrite: boolean; canIssueCertificate: boolean }) =>
    <div>{[circleId || 'none', canWrite, canIssueCertificate].join('/')}</div>,
}))
vi.mock('../tour/TourLauncher', () => ({ default: () => null }))
vi.mock('../liveRooms/LiveRoomsPanel', () => ({ default: () => <div data-testid="rooms" /> }))

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/') })

const slot = { id: 'today', circleId: 'a', circleName: 'حلقة اليوم', isCurrent: true, canStart: true,
  startsAt: '12:00', endsAt: '13:00', sessionStatus: null, studentCount: 3 } as Slot
const today: TodayResponse = { date: '2026-12-16', slots: [slot], teacher: { id: 't', name: 'معلّم', hourlyRate: null },
  dayOfWeek: 3, currentSlotId: slot.id, nextSlotId: null }

it('exposes filter state and date labels and omits inaccessible profile links', async () => {
  render(<><SupervisorAttendance demo /><SupervisorTeacherNotes demo /><SupervisorAbsences demo /></>)
  expect(screen.getByLabelText('تاريخ الغياب')).toBeTruthy()
  expect(screen.getByRole('button', { name: /المعلمون/, pressed: true })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'ملاحظات الحصص' }))
  expect(screen.getByRole('button', { name: 'ملاحظات الحصص', pressed: true })).toBeTruthy()
  await screen.findAllByText('حلقة النور')
  expect(document.querySelector('.sup-link')).toBeNull()
})

it('announces the notification drawer as a dialog and exposes the chosen filter', async () => {
  vi.spyOn(teacherApi, 'notificationsPage').mockResolvedValue({ data: { counts: { open: 0, unread: 0 }, notifications: [] }, meta: defaultMeta(0, 1, 10) })
  render(<SupervisorNotificationsDrawer open unread={0} canResolve={false} onClose={vi.fn()} onUnreadChange={vi.fn()} />)
  expect(screen.getByRole('dialog', { name: 'مركز التنبيهات' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'المدفوعات' }))
  expect(await screen.findByRole('button', { name: 'المدفوعات', pressed: true })).toBeTruthy()
})

it('prioritizes a running class over another current slot and the room list', () => {
  const live: Slot = { ...slot, id: 'live', sessionId: 'running', sessionStatus: 'in_progress', isCurrent: false }
  const noop = vi.fn()
  render(<TeacherHome today={{ ...today, slots: [slot, live] }} earnings={null} loading={false} error={null}
    onRefresh={noop} onStart={noop} onOpenLive={noop} onOpenRoster={noop} onNotifications={noop}
    onCalendar={noop} onHistory={noop} onLogout={noop} onSubscriptions={noop} canSubscriptions={false} canEarnings={false} unread={0} />)
  const button = screen.getByRole('button', { name: 'فتح الحلقة الجارية' })
  expect(button.compareDocumentPosition(screen.getByTestId('rooms')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  fireEvent.click(button)
  expect(noop).toHaveBeenCalledWith('running')
})

it('clears a stale choice and uses the selected date’s calendar before sending a request', async () => {
  const date = '2026-12-17'
  vi.spyOn(teacherApi, 'teacherRequestsPage').mockResolvedValue({ data: { requests: [], count: 0 }, meta: defaultMeta(0, 1, 10) })
  vi.spyOn(teacherApi, 'teacherCalendar').mockResolvedValue({ from: date, to: date, days: [{ date, dayOfWeek: 4, sessions: [
    { ...slot, slotId: 'tomorrow', circleName: 'حلقة الغد', actualMinutes: null, payableMinutes: null },
  ] }] })
  const send = vi.spyOn(teacherApi, 'createTeacherRequest').mockResolvedValue({} as Awaited<ReturnType<typeof teacherApi.createTeacherRequest>>)
  render(<TeacherRequests today={today} canCalendar />)
  const select = screen.getByLabelText('الحلقة') as HTMLSelectElement
  fireEvent.change(select, { target: { value: 'today' } })
  fireEvent.change(screen.getByLabelText('تاريخ الحصة'), { target: { value: date } })
  expect(select.value).toBe('')
  expect(screen.queryByText(/حلقة اليوم/)).toBeNull()
  await screen.findByText(/حلقة الغد/)
  fireEvent.change(select, { target: { value: 'tomorrow' } })
  fireEvent.change(screen.getByLabelText('السبب'), { target: { value: 'سبب الغياب' } })
  fireEvent.click(screen.getByText('إرسال الطلب'))
  await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'absence', date, scheduleSlotId: 'tomorrow', reason: 'سبب الغياب' }))
})

it.each([['supervisor.students.notes', 'true/false'], ['supervisor.students.edit', 'false/true']])(
  'requires a circle and separates certificate rights from notes for %s', async (permission, expected) => {
    const student = demoStudents[0]
    const detail = demoStudentDetail(student.id)
    detail.student.circles.push({ id: 'other', name: 'حلقة أخرى' })
    vi.spyOn(teacherApi, 'supervisorStudentsPage').mockResolvedValue({ data: { students: [student], count: 1 }, meta: defaultMeta(1, 1, 10) })
    vi.spyOn(teacherApi, 'supervisorStudent').mockResolvedValue(detail)
    const noop = vi.fn()
    render(<SupervisorWorkspace session={{ id: 'u', username: 'supervisor', displayName: 'مشرف', teacherId: null, email: null,
      permissionCodes: ['supervisor.portal', 'supervisor.students.read', permission] }} canTeacherPortal={false} unread={0}
      canLive={false} canAbsences={false} canStudents canAddStudents={false} canStudentsNotes={permission.endsWith('.notes')}
      canCircles={false} canTeachers={false} canTeacherNotes={false} canRequests={false} canCommunicate={false}
      canUnpaid={false} canFinance={false} canCorrect={false} onAccount={noop} onLogout={noop} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'الطلاب' })[0])
    fireEvent.click(await screen.findByRole('button', { name: /مريم أحمد/ }))
    const select = await screen.findByLabelText('حلقة المتابعة')
    expect(screen.getByText('none/false/false')).toBeTruthy()
    fireEvent.change(select, { target: { value: 'other' } })
    expect(screen.getByText('other/' + expected)).toBeTruthy()
  },
)
