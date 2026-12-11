// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SupervisorOverview from './SupervisorOverview'

const noPermission = { canStudents: false, canCircles: false, canTeachers: false, canAbsences: false, canUnpaid: false, canFinance: false, canCorrect: false }

afterEach(cleanup)

describe('SupervisorOverview "start here"', () => {
  it('lists what waits (from the demo data) and opens the matching section', async () => {
    const onNavigate = vi.fn()
    render(<SupervisorOverview demo {...noPermission} canAbsences onNavigate={onNavigate} />)
    const heading = await screen.findByRole('heading', { name: 'ابدئي من هنا' })
    expect(heading).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: /افتحي الغياب|تواصلي معهن/ })[0])
    expect(onNavigate).toHaveBeenCalledWith('absences')
  })
  it('says nothing waits instead of showing an empty box', async () => {
    render(<SupervisorOverview demo {...noPermission} onNavigate={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('جارٍ التحميل…')).toBeNull())
    expect(screen.queryByRole('heading', { name: 'ابدئي من هنا' })).toBeNull()
  })
})
