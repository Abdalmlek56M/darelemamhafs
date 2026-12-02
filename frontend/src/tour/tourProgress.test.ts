// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { progressKey, readProgress, writeProgress } from './tourProgress'

describe('tour progress', () => {
  beforeEach(() => localStorage.clear())

  it('is empty before anything is saved', () => {
    expect(readProgress('admin', 'u1', 1)).toBeNull()
  })

  it('remembers per person and per tour', () => {
    writeProgress('admin', 'u1', { version: 1, status: 'inprogress', step: 3 })
    expect(readProgress('admin', 'u1', 1)).toEqual({ version: 1, status: 'inprogress', step: 3 })
    expect(readProgress('admin', 'u2', 1)).toBeNull()
    expect(readProgress('teacher', 'u1', 1)).toBeNull()
    expect(progressKey('admin', 'u1')).toBe('dar.tour.admin.u1')
  })

  it('forgets progress saved for an older version of the tour', () => {
    writeProgress('admin', 'u1', { version: 1, status: 'done', step: 0 })
    expect(readProgress('admin', 'u1', 2)).toBeNull()
  })

  it('ignores damaged values and missing user ids', () => {
    localStorage.setItem(progressKey('admin', 'u1'), '{not json')
    expect(readProgress('admin', 'u1', 1)).toBeNull()
    localStorage.setItem(progressKey('admin', 'u1'), JSON.stringify({ version: 1, status: 'weird', step: 2 }))
    expect(readProgress('admin', 'u1', 1)).toBeNull()
    writeProgress('admin', '', { version: 1, status: 'done', step: 0 })
    expect(localStorage.length).toBe(1)
    expect(readProgress('admin', '', 1)).toBeNull()
  })

  it('never throws when storage is blocked', () => {
    const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } } as unknown as Storage
    expect(() => writeProgress('admin', 'u1', { version: 1, status: 'done', step: 0 }, broken)).not.toThrow()
    expect(readProgress('admin', 'u1', 1, broken)).toBeNull()
    expect(readProgress('admin', 'u1', 1, null)).toBeNull()
  })
})
