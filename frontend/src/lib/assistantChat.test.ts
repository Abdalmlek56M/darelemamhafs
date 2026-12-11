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

import { joinSpeech, loadTurns, replyBlocks, saveTurns } from './assistantChat'

describe('assistant drawer helpers', () => {
  it('turns a reply into paragraphs and lists without any HTML', () => {
    expect(replyBlocks('الغياب:\n- فاطمة (3)\n- مريم (2)\n١. اتصلي\n٢. اكتبي\n<b>س</b>')).toEqual([
      { kind: 'p', text: 'الغياب:' },
      { kind: 'ul', items: ['فاطمة (3)', 'مريم (2)'] },
      { kind: 'ol', items: ['اتصلي', 'اكتبي'] },
      { kind: 'p', text: '<b>س</b>' },
    ])
  })
  it('joins voice pieces with single spaces and skips empty ones', () => {
    expect(joinSpeech(' كام ', '', 'طالب')).toBe('كام طالب')
  })
  it('remembers the chat for the session and ignores corrupt storage', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
    saveTurns(store, [{ from: 'user', text: 'سؤال' }, { from: 'assistant', text: 'رد' }])
    expect(loadTurns(store)).toEqual([{ from: 'user', text: 'سؤال' }, { from: 'assistant', text: 'رد' }])
    saveTurns(store, [])
    expect(loadTurns(store)).toEqual([])
    data.set('dar.assistant.turns', '{bad')
    expect(loadTurns(store)).toEqual([])
    data.set('dar.assistant.turns', JSON.stringify([{ from: 'x', text: 1 }, { from: 'user', text: 'تمام' }]))
    expect(loadTurns(store)).toEqual([{ from: 'user', text: 'تمام' }])
  })
})
