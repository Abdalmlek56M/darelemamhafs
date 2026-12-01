// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TeacherNotesPage from './TeacherNotesPage'
import * as apiClient from '../services/apiClient'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('teacher notes use the shared responsive table (11.3)', () => {
  it('shows each note once as a table row and once as a card', async () => {
    const note = { date: '2026-12-01', teacherId: 't1', teacherName: 'أ. زينب', circleName: 'حلقة النور', kind: 'student', studentName: 'سارة', studentCode: 'S-1', note: 'تحتاج مراجعة' }
    vi.spyOn(apiClient, 'requestPage').mockResolvedValue({ data: { notes: [note], teachers: [], banner: null }, meta: { page: 1, pageSize: 50, total: 1, truncated: false } } as never)
    render(<TeacherNotesPage />)
    expect((await screen.findAllByText('تحتاج مراجعة')).length).toBe(2)
    expect(document.querySelector('.rt-cards.rt-lg')).not.toBeNull()
  })
  it('a failed request shows the retry card, not an empty list', async () => {
    vi.spyOn(apiClient, 'requestPage').mockRejectedValue(new Error('x'))
    render(<TeacherNotesPage />)
    expect((await screen.findByRole('alert')).textContent).toContain('تعذر تحميل ملاحظات المعلمات')
  })
})
