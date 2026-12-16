// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import CircleJoinPage from './CircleJoinPage'
import { circleHubApi, type PublicCircleInvite } from './circleHubApi'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const BASE_INVITE: PublicCircleInvite = {
  circleId: '11111111-1111-4111-8111-111111111111',
  circleName: 'حلقة الإتقان',
  circleCode: 'C-01',
  teacherName: 'الشيخ أحمد',
  scheduleText: 'السبت والثلاثاء 7 مساءً',
  circleType: 'group',
  isChildren: false,
  description: 'حلقة مراجعة وحفظ متقن برواية حفص.',
  inviteEnabled: true,
  isActive: true,
  authenticated: false,
  profileCompleted: true,
  studentAccount: true,
  membershipStatus: 'none',
  pendingRequestId: null,
  reviewNote: null,
}

describe('CircleJoinPage', () => {
  it('offers registration & sign-in links with next redirect for unauthenticated visitors', async () => {
    vi.spyOn(circleHubApi, 'getPublicInvite').mockResolvedValue(BASE_INVITE)
    render(<CircleJoinPage code="abc12345" />)

    await waitFor(() => expect(screen.getByText('حلقة الإتقان')).toBeTruthy())
    const regLink = screen.getByRole('link', { name: /إنشاء حساب جديد والانضمام/ }) as HTMLAnchorElement
    expect(regLink.getAttribute('href')).toContain('/login?mode=register&next=%2Fjoin%2Fabc12345')
  })

  it('submits a join request when authenticated and not yet a member', async () => {
    const getSpy = vi.spyOn(circleHubApi, 'getPublicInvite')
      .mockResolvedValueOnce({ ...BASE_INVITE, authenticated: true })
      .mockResolvedValueOnce({ ...BASE_INVITE, authenticated: true, membershipStatus: 'pending' })
    const submitSpy = vi.spyOn(circleHubApi, 'submitJoinRequest').mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      circleId: BASE_INVITE.circleId,
      circleName: BASE_INVITE.circleName,
      teacherName: BASE_INVITE.teacherName,
      status: 'pending',
      note: 'أحفظ 5 أجزاء',
      reviewNote: null,
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    })

    render(<CircleJoinPage code="abc12345" />)
    await waitFor(() => expect(screen.getByRole('button', { name: /إرسال طلب الانضمام/ })).toBeTruthy())
    fireEvent.change(screen.getByPlaceholderText(/مستواي الحالي/), { target: { value: 'أحفظ 5 أجزاء' } })
    fireEvent.click(screen.getByRole('button', { name: /إرسال طلب الانضمام/ }))

    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('abc12345', 'أحفظ 5 أجزاء'))
    await waitFor(() => expect(screen.getByText(/طلبك قيد المراجعة/)).toBeTruthy())
    expect(getSpy).toHaveBeenCalledTimes(2)
  })
})

it('directs a guardian to linked children without offering a join request', async () => {
  vi.spyOn(circleHubApi, 'getPublicInvite').mockResolvedValue({ ...BASE_INVITE, authenticated: true, studentAccount: false })
  render(<CircleJoinPage code="abc12345" />)
  expect(await screen.findByText('الدعوة مخصّصة لحساب الطالب')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /إرسال طلب الانضمام/ })).toBeNull()
})

it('preserves the invitation while completing a student profile', async () => {
  vi.spyOn(circleHubApi, 'getPublicInvite').mockResolvedValue({ ...BASE_INVITE, authenticated: true, profileCompleted: false })
  render(<CircleJoinPage code="abc12345" />)
  expect((await screen.findByRole('link', { name: /استكمال البيانات/ })).getAttribute('href')).toBe('/portal?next=%2Fjoin%2Fabc12345')
})
