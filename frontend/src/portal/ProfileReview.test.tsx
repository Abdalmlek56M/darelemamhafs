// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { request } from '../services/apiClient'
import CompleteProfileGate from './CompleteProfileGate'
import ProfileReminder from './ProfileReminder'
import ReviewButton from '../components/accounts/ReviewButton'

vi.mock('../services/apiClient', () => ({ request: vi.fn() }))
const api = vi.mocked(request)
const record = {
  id: 'u', revision: 'rev', profileCompleted: true, reviewRequestedAt: '2026-12-16T10:00:00Z',
  firstName: 'منى', middleName: 'محمد', lastName: 'علي', country: 'مصر', nationality: 'مصرية',
  phone: '+12025550111', isWhatsappConfirmed: true, dateOfBirth: '1999-04-02',
  nativeLanguage: 'العربية', maritalStatus: 'prefer_not_to_say', gender: 'female',
}
beforeEach(() => {
  api.mockReset()
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
})
afterEach(cleanup)
it('keeps the required form closed on load failure and allows retry', async () => {
  api.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(record)
  render(<CompleteProfileGate onCompleted={vi.fn()} onLogout={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'إعادة المحاولة' }))
  expect(await screen.findByDisplayValue('منى')).toBeTruthy()
})
it('defers an explicit request locally and does not dismiss it on the server', async () => {
  api.mockResolvedValue(record)
  const view = render(<ProfileReminder userId="u" />)
  fireEvent.click(await screen.findByRole('button', { name: 'لاحقًا' }))
  expect(screen.queryByRole('button', { name: 'تحديث بياناتي' })).toBeNull()
  expect(api).toHaveBeenCalledTimes(1)
  view.unmount()
  render(<ProfileReminder userId="u" />)
  expect(await screen.findByText('طلبت الإدارة مراجعة بياناتك')).toBeTruthy()
})
it('never displays a reminder from another session', async () => {
  api.mockResolvedValue(record)
  render(<ProfileReminder userId="other" />)
  await waitFor(() => expect(api).toHaveBeenCalled())
  expect(screen.queryByText('طلبت الإدارة مراجعة بياناتك')).toBeNull()
})
it('staff can defer missing details and management uses its own cookie route', async () => {
  api.mockResolvedValue({ ...record, profileCompleted: false, reviewRequestedAt: null })
  render(<ProfileReminder userId="u" management />)
  expect(await screen.findByRole('button', { name: 'لاحقًا' })).toBeTruthy()
  expect(api.mock.calls[0][0]).toBe('/api/auth/my-profile')
})
it('submits the loaded revision and asks for a reload on stale saves', async () => {
  api.mockResolvedValueOnce(record).mockRejectedValueOnce({ status: 409 })
  const onCompleted = vi.fn()
  render(<CompleteProfileGate onCompleted={onCompleted} onLogout={vi.fn()} />)
  await screen.findByDisplayValue('منى')
  fireEvent.submit(document.querySelector('form')!)
  expect(await screen.findByText('إعادة تحميل البيانات')).toBeTruthy()
  expect(JSON.parse(String(api.mock.calls[1][1]?.body)).revision).toBe('rev')
  expect(JSON.parse(String(api.mock.calls[1][1]?.body)).gender).toBe('female')
  expect(onCompleted).not.toHaveBeenCalled()
})
it('blocks submission when gender is missing', async () => {
  api.mockResolvedValueOnce({ ...record, gender: null })
  render(<CompleteProfileGate onCompleted={vi.fn()} onLogout={vi.fn()} />)
  await screen.findByDisplayValue('منى')
  fireEvent.submit(document.querySelector('form')!)
  expect(await screen.findByText('النوع مطلوب.')).toBeTruthy()
  expect(api).toHaveBeenCalledTimes(1)
})
it('requires confirmation and sends a request only to the selected account', async () => {
  api.mockResolvedValue({ reviewRequestedAt: record.reviewRequestedAt })
  render(<ReviewButton user={{ id: 'u', displayName: 'منى', username: 'm', isActive: true, isLocked: false }} />)
  fireEvent.click(screen.getByText('طلب تحديث البيانات'))
  expect(api).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('تأكيد الطلب'))
  expect(await screen.findByText('بانتظار التحديث')).toBeTruthy()
  expect(api).toHaveBeenCalledWith('/api/admin/users/u/profile-review', { method: 'POST' })
})
