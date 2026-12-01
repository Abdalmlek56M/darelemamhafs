import { describe, expect, it } from 'vitest'
import { idleLoadStatus, initialLoadStatus, loadFailureMessage } from './loadStatus'

describe('loadStatus', () => {
  it('starts idle for every key, never "loaded"', () => {
    const map = initialLoadStatus(['a', 'b'] as const)
    expect(map.a).toEqual(idleLoadStatus)
    expect(map.b.loadedOnce).toBe(false)
  })
  it('uses the error message, otherwise the Arabic fallback', () => {
    expect(loadFailureMessage(new Error('x'))).toBe('x')
    expect(loadFailureMessage('boom')).toBe('تعذر الاتصال بالخادم.')
  })
})
