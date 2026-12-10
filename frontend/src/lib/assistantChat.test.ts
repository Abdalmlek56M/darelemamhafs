import { describe, expect, it } from 'vitest'
import { canUseAssistant, cleanQuestion, MAX_QUESTION, recentTurns } from './assistantChat'

describe('assistant chat helpers', () => {
  it('trims and caps the question', () => {
    expect(cleanQuestion('  كام طالب؟  \n')).toBe('كام طالب؟')
    expect(cleanQuestion('س'.repeat(MAX_QUESTION + 50))).toHaveLength(MAX_QUESTION)
  })
  it('keeps only the last six non-empty turns', () => {
    const turns = Array.from({ length: 9 }, (_, i) => ({ from: 'user' as const, text: 't' + i }))
    expect(recentTurns([...turns, { from: 'assistant', text: '  ' }]).map((t) => t.text)).toEqual(['t3', 't4', 't5', 't6', 't7', 't8'])
  })
  it('is available only with the settings permission', () => {
    expect(canUseAssistant((code) => code === 'settings.manage')).toBe(true)
    expect(canUseAssistant(() => false)).toBe(false)
  })
})
