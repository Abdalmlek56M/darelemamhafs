import { describe, expect, it } from 'vitest'
import { planSessionActions } from './sessionActions'

describe('planSessionActions (one main action, the rest under "المزيد")', () => {
  it('not marked yet: main = teacher present; students, absent, cancel and substitute under more', () => {
    expect(planSessionActions(undefined)).toEqual({ primary: 'present', more: ['students', 'absent', 'cancelled', 'substitute'] })
  })
  it('teacher present: main = student list; the other two statuses and substitute under more', () => {
    expect(planSessionActions('present')).toEqual({ primary: 'students', more: ['absent', 'cancelled', 'substitute'] })
  })
  it('absent: main = student list; she can still be marked present', () => {
    expect(planSessionActions('absent')).toEqual({ primary: 'students', more: ['present', 'cancelled', 'substitute'] })
  })
})
