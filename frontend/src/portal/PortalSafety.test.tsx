// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { resolvePostLoginPath } from '../lib/roleRedirect'
import StudentHifzPanel from './StudentHifzPanel'
import PortalOverview from './PortalOverview'
const api = vi.hoisted(() => vi.fn())
vi.mock('../services/apiClient', () => ({request: (p:string) => p.endsWith('my-requests') ? Promise.resolve([]) : api(p)}))
afterEach(()=>{cleanup();api.mockReset()})
const first = { studentId:'one', summary:{totalLogs:1, excellentCount:0, distinctJuz:1, certificateCount:1}, logs:[], certificates:[{id:'cert',title:'شهادة سارة',verificationCode:'ABC',achievementDetail:'مشاركة',issuedOn:'2026-12-12'}] }
it('discards the previous preview and certificate when a sibling request fails', async()=>{
  api.mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('offline'))
  const {rerender}=render(<StudentHifzPanel studentId="one" studentName="سارة" />)
  fireEvent.click(await screen.findByText('عرض وطباعة'))
  rerender(<StudentHifzPanel studentId="two" studentName="يوسف" />)
  await screen.findByRole('alert')
  expect(screen.queryAllByText('شهادة سارة')).toHaveLength(0)
  expect(screen.queryByText('عرض وطباعة')).toBeNull()
  expect(screen.getByRole('button',{name:/إعادة المحاولة/})).toBeTruthy()
})
it('rejects a reply belonging to a different student', async()=>{
  api.mockResolvedValue(first)
  render(<StudentHifzPanel studentId="two" studentName="يوسف" />)
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.queryByText('عرض وطباعة')).toBeNull()
})
it('distinguishes practice from mastery',async()=>{
  api.mockResolvedValue(first)
  render(<StudentHifzPanel studentId="one" studentName="سارة" />)
  await screen.findByText('عرض وطباعة')
  expect(screen.queryByText('أجزاء مُنجزة')).toBeNull()
})
it('separates an outage from an unlinked account and supports retry',async()=>{
  api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({students:[]})
  render(<PortalOverview />)
  fireEvent.click(await screen.findByRole('button',{name:/إعادة المحاولة/}))
  expect(await screen.findByText('انضم إلى حلقتك')).toBeTruthy()
})
it('restores a valid internal invite without allowing foreign paths',()=>{
  expect(resolvePostLoginPath([], '/join/abc12345')).toBe('/join/abc12345')
  for(const path of ['/join/abc12345/../../../','//other','/join/ab?next=x','/join/abc12345%2f'])expect(resolvePostLoginPath([],path)).toBe('/portal')
})

it('keeps the selected child visible and labels the schedule in Cairo time', async()=>{
  api.mockResolvedValue({students:[{id:'one',fullName:'سارة',circles:[],schedule:[{dayOfWeek:0,startsAt:'16:00',durationMinutes:60,circleName:'حلقة النور'}],attendance:{present:0}}]})
  render(<PortalOverview />)
  await screen.findByText('حلقة النور')
  expect(screen.getByText(/4:00 م/)).toBeTruthy()
})

const passage = { id:'recitation', logDate:'2026-12-16', entryType:'hifz', grade:'needs_review', circleId:'c',
  circleName:'حلقة النور', surahName:'البقرة', ayahFrom:1, ayahTo:5, juzNumber:1, tajweedNotes:'مراجعة المدود' }

it('shows a recent review passage and starts a fresh evaluation without copying the old grade', async () => {
  api.mockResolvedValue({ ...first, logs: [passage] })
  render(<StudentHifzPanel studentId="one" studentName="سارة" circleId="c" canWrite />)
  fireEvent.click(await screen.findByRole('button', { name: 'تقييم المراجعة' }))
  expect(screen.getByDisplayValue('البقرة')).toBeTruthy()
  expect(screen.getByDisplayValue('اختر التقدير')).toBeTruthy()
  expect(screen.getByDisplayValue('مراجعة')).toBeTruthy()
})

it('only proposes a review for the latest assessment of the same passage in the same circle', async () => {
  api.mockResolvedValue({ ...first, logs: [{...passage,id:'new',grade:'good'},passage] })
  render(<StudentHifzPanel studentId="one" studentName="سارة" circleId="c" />)
  await screen.findByText('عرض وطباعة')
  expect(screen.queryByText('موضع يحتاج مراجعة')).toBeNull()
})

it('does not reassign another circle’s review to the current teacher', async () => {
  api.mockResolvedValue({ ...first, logs: [passage] })
  render(<StudentHifzPanel studentId="one" studentName="سارة" circleId="other" canWrite />)
  await screen.findByText('عرض وطباعة')
  expect(screen.queryByText('تقييم المراجعة')).toBeNull()
})
