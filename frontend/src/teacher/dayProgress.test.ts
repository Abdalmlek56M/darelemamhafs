import { describe, expect, it } from 'vitest'
import { dayProgress } from './dayProgress'

describe('dayProgress', () => {
  it('never presents a cancelled class as remaining work', () => {
    expect(dayProgress([{ sessionStatus: 'completed' }, { sessionStatus: 'cancelled' }]))
      .toMatchObject({ total: 1, done: 1, remaining: 0, percent: 100 })
  })
  it('counts each state once and the percent of finished circles', () => {
    const p = dayProgress([{ sessionStatus: 'completed' }, { sessionStatus: 'completed' }, { sessionStatus: 'in_progress' }, { sessionStatus: 'awaiting_attendance' }, { sessionStatus: null }])
    expect(p).toEqual({ total: 5, done: 2, running: 1, awaiting: 1, remaining: 1, percent: 40 })
  })
  it('is all zeros for a day with no circles (no division by zero)', () => {
    expect(dayProgress([])).toEqual({ total: 0, done: 0, running: 0, awaiting: 0, remaining: 0, percent: 0 })
  })
})
