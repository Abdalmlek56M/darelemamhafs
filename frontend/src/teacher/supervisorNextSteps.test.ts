import { describe, expect, it } from 'vitest'
import { supervisorNextSteps } from './supervisorNextSteps'

const base = { missingTeachers: 0, absentStudents: 0, pendingRequests: 0, unpaid: 0, canAbsences: true, canRequests: true, canUnpaid: true }

describe('supervisorNextSteps', () => {
  it('is empty when nothing waits', () => expect(supervisorNextSteps(base)).toEqual([]))
  it('orders by urgency: unregistered class, requests, absent students, unpaid', () => {
    const steps = supervisorNextSteps({ ...base, missingTeachers: 2, absentStudents: 4, pendingRequests: 1, unpaid: 3 })
    expect(steps.map((step) => step.id)).toEqual(['teachers-missing', 'requests', 'students-absent', 'unpaid'])
    expect(steps[0].tone).toBe('bad')
  })
  it('skips what the account may not open', () => {
    const steps = supervisorNextSteps({ ...base, missingTeachers: 1, absentStudents: 1, pendingRequests: 1, unpaid: 1, canAbsences: false, canUnpaid: false })
    expect(steps.map((step) => step.id)).toEqual(['requests'])
  })
  it('uses the singular for one', () => {
    expect(supervisorNextSteps({ ...base, absentStudents: 1 })[0].text).toBe('طالبة غائبة اليوم')
  })
})
