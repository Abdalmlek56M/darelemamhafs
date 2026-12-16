// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TeacherRoster from './TeacherRoster'
import type { RosterResponse, Slot } from './teacherTypes'
afterEach(cleanup)
vi.mock('../portal/StudentHifzPanel', () => ({
  default: ({ studentId, circleId, canWrite }: { studentId: string; circleId: string; canWrite: boolean }) =>
    <div>{[studentId, circleId, canWrite].join('/')}</div>,
}))

vi.mock('../room/roomApi', () => ({
  roomApi: {
    sessionSuggestedAttendance: vi.fn(async () => ({
      roomId: 'r-1',
      teacherAttendedMinutes: 45,
      students: [
        { studentId: 's-1', userId: 'u-1', attendedMinutes: 40, suggestedStatus: 'present' },
        { studentId: 's-2', userId: 'u-2', attendedMinutes: 0, suggestedStatus: 'absent' },
      ],
    })),
  },
}))

const slot: Slot = {
  id: 'slot-1',
  circleId: 'c-1',
  circleName: 'حلقة الفجر',
  startsAt: '08:00',
  endsAt: '09:00',
  durationMinutes: 60,
  studentCount: 2,
  canStart: false,
  isCurrent: true,
  isNext: false,
  minutesUntilStart: 0,
  lateMinutes: 0,
  sessionId: 'sess-1',
  sessionStatus: 'awaiting_attendance',
  startedAt: '2026-11-28T06:00:00Z',
  endedAt: '2026-11-28T06:45:00Z',
  actualDurationMinutes: 45,
  payableDurationMinutes: 45,
  payBasis: 'actual',
  overtimeMinutes: 0,
  undertimeMinutes: 15,
  note: null,
  attendanceId: null,
}

const roster: RosterResponse = {
  sessionId: 'sess-1',
  date: '2026-11-28',
  slotId: 'slot-1',
  students: [
    { enrollmentId: 'e-1', studentId: 's-1', studentCode: 'ST-1', studentName: 'مريم', enrollmentStatus: 'active', eligibleForDate: true, eligibilityReason: null, status: null, note: null },
    { enrollmentId: 'e-2', studentId: 's-2', studentCode: 'ST-2', studentName: 'سارة', enrollmentStatus: 'active', eligibleForDate: true, eligibilityReason: null, status: null, note: null },
  ],
}

describe('TeacherRoster LiveKit attendance suggestions (Mission 5)', () => {
  const props = { roster, slot, endResult: null, hourlyRate: 0, loading: false, busy: false, error: null,
    canEarnings: false, onBack: vi.fn(), onDone: vi.fn(), onSubmit: vi.fn() }

  it('limits bulk changes to visible students and protects individual marks from bulk changes and suggestions', async () => {
    render(<TeacherRoster {...props} />)
    const suggestions = await screen.findByText('تطبيق اقتراحات الغرفة')
    const search = screen.getByPlaceholderText('ابحث باسم الطالب أو الكود')
    fireEvent.change(search, { target: { value: 'مريم' } })
    fireEvent.click(within(document.querySelector<HTMLElement>('.t-bulk')!).getByText(/غائب/))
    expect(screen.getByText('1 غائب')).toBeTruthy()
    fireEvent.click(suggestions)
    expect(screen.getByText('2 حاضر')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('group', { name: 'حالة مريم' })).getByText('بعذر'))
    fireEvent.change(search, { target: { value: '' } })
    fireEvent.click(within(document.querySelector<HTMLElement>('.t-bulk')!).getByText(/غائب/))
    fireEvent.click(suggestions)
    expect(screen.getByText('1 بعذر')).toBeTruthy()
    expect(screen.getByText('1 غائب')).toBeTruthy()
  })

  it('does not allow replacing completed attendance or infer present from missing history', () => {
    render(<TeacherRoster {...props} slot={{ ...slot, sessionStatus: 'completed' }} />)
    expect(screen.queryByRole('button', { name: /تسجيل الحضور/ })).toBeNull()
    expect(screen.queryByRole('group', { name: /حالة/ })).toBeNull()
    expect(screen.getByText('0 حاضر')).toBeTruthy()
    expect(screen.getByText('2 بلا تسجيل')).toBeTruthy()
  })

  it('opens academic tracking only for the selected student and the session circle', async () => {
    render(<TeacherRoster {...props} canWriteHifz />)
    fireEvent.click(screen.getByRole('button', { name: 'متابعة الحفظ – مريم' }))
    expect(await screen.findByText('s-1/c-1/true')).toBeTruthy()
  })

  it('shows attended minutes from the LiveKit room and applies suggestions on click while keeping manual submit intact', async () => {
    const onSubmit = vi.fn(async () => ({ present: 1, excused: 0, absent: 1, total: 2 }))
    render(
      <TeacherRoster
        roster={roster}
        slot={slot}
        endResult={null}
        hourlyRate={100}
        loading={false}
        busy={false}
        error={null}
        canEarnings={false}
        onBack={vi.fn()}
        onSubmit={onSubmit}
        onDone={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(screen.getByText(/40 د في الغرفة/)).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'تطبيق اقتراحات الغرفة' }))
    fireEvent.click(screen.getByRole('button', { name: /تسجيل الحضور/ }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith([
        { enrollmentId: 'e-1', status: 'present' },
        { enrollmentId: 'e-2', status: 'absent' },
      ])
    })
  })
})
