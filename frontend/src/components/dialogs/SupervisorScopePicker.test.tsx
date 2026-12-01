// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import SupervisorScopePicker from './SupervisorScopePicker'
import { overridingPermissionNames, scopeError, scopeMode, scopeSummary } from '../../domain/supervisorScope'

const circles = ['حلقة النور', 'حلقة الفجر', 'حلقة الهدى', 'حلقة البشرى'].map((name, index) => ({ id: `c${index}`, name }))

function Harness({ permissionCodes = ['supervisor.circles.read'], start = [] as string[] }) {
  const [mode, setMode] = useState(scopeMode(start, []))
  const [circleIds, setCircleIds] = useState(start)
  return (
    <SupervisorScopePicker
      mode={mode} onModeChange={setMode} circles={circles} teachers={[]} circleIds={circleIds} teacherIds={[]}
      permissionCodes={permissionCodes} error={scopeError(mode, circleIds.length, 0)}
      onChange={(patch) => patch.scopeCircleIds && setCircleIds(patch.scopeCircleIds)}
    />
  )
}

describe('supervisor scope picker (SUP-04)', () => {
  afterEach(cleanup)

  it('starts on "all" when no scope rows exist and shows the summary', () => {
    render(<Harness />)
    expect(screen.getByText('كل الحلقات والمعلمات')).toBeTruthy()
    expect(screen.queryByLabelText('بحث في الحلقات')).toBeNull()
  })

  it('picks three circles with taps and summarises them', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('radio', { name: 'محدد' }))
    for (const name of ['حلقة النور', 'حلقة الفجر', 'حلقة الهدى']) fireEvent.click(screen.getByLabelText(name))
    expect(screen.getByText('3 حلقات')).toBeTruthy()
  })

  it('filters by name and reports an empty "specific" choice as an error', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('radio', { name: 'محدد' }))
    expect(screen.getByRole('alert').textContent).toContain('اختر حلقة')
    fireEvent.change(screen.getByLabelText('بحث في الحلقات'), { target: { value: 'الفجر' } })
    expect(screen.queryByLabelText('حلقة النور')).toBeNull()
    expect(screen.getByLabelText('حلقة الفجر')).toBeTruthy()
  })

  it('clears the selection when going back to "all"', () => {
    render(<Harness start={['c1']} />)
    fireEvent.click(screen.getByRole('radio', { name: 'الكل' }))
    expect(screen.getByText('كل الحلقات والمعلمات')).toBeTruthy()
  })

  it('warns when an administrative permission still opens every circle', () => {
    render(<Harness permissionCodes={['supervisor.circles.read', 'meet.manage']} start={['c1']} />)
    expect(screen.getByRole('note').textContent).toContain('إدارة التسجيل وربط الحلقات')
  })

  it('pure helpers', () => {
    expect(scopeSummary('specific', 1, 2)).toBe('1 حلقة و معلمتان')
    expect(scopeError('all', 0, 0)).toBeNull()
    expect(overridingPermissionNames(['dashboard.read'])).toEqual([])
  })
})
