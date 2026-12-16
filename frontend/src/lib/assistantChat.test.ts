import { describe, expect, it } from 'vitest'
import { cleanQuestion, MAX_QUESTION, recentTurns } from './assistantChat'

describe('assistant chat helpers', () => {
  it('trims and caps the question', () => {
    expect(cleanQuestion('  كام طالب؟  \n')).toBe('كام طالب؟')
    expect(cleanQuestion('س'.repeat(MAX_QUESTION + 50))).toHaveLength(MAX_QUESTION)
  })
  it('keeps only the last six non-empty turns', () => {
    const turns = Array.from({ length: 9 }, (_, i) => ({ from: 'user' as const, text: 't' + i }))
    expect(recentTurns([...turns, { from: 'assistant', text: '  ' }]).map((t) => t.text)).toEqual(['t3', 't4', 't5', 't6', 't7', 't8'])
  })
})

import { joinSpeech, loadTurns, replyBlocks, saveTurns, suggestionsFor, surfaceFromPath, tagline } from './assistantChat'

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

describe('assistant portals', () => {
  it('maps the page address to its portal, and never mounts in the meeting room', () => {
    expect(['/', '/home', '/login', '/login/', '/portal/x', '/teacher', '/supervisor/live', '/dashboard', '/room/abc'].map(surfaceFromPath))
      .toEqual(['home', 'home', 'login', 'login', 'portal', 'teacher', 'supervisor', 'admin', null])
  })
  it('offers visitor questions on public pages, staff questions to staff, and login help on the login page', () => {
    expect(suggestionsFor('home', null)[0]).toContain('برامج الدار')
    expect(suggestionsFor('login', 'public')[0]).toContain('كلمة المرور')
    expect(suggestionsFor('admin', null)[0]).toContain('غاب')
    expect(suggestionsFor('admin', 'public')[0]).toContain('برامج الدار') // the server says this person is not signed in
    expect(suggestionsFor('supervisor', 'supervisor')[0]).toContain('نطاقي')
  })
  it('tells visitors the assistant never asks for passwords', () => {
    expect(tagline('public', 'home')).toContain('كلمة مرور')
    expect(tagline('admin', 'admin')).toContain('للتأكيد')
    expect(tagline('supervisor', 'supervisor')).toContain('لموافقة الإدارة')
    expect(tagline('teacher', 'teacher')).toContain('ما بيغيّرش')
  })
})

import { loadDraft, saveDraft, shortcutFor } from './assistantChat'
describe('draft and shortcuts', () => {
  it('saves, loads and clears the draft', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
    saveDraft(store, 'مواعيد الحلقات')
    expect(loadDraft(store)).toBe('مواعيد الحلقات')
    saveDraft(store, '   ')
    expect(loadDraft(store)).toBe('')
    expect(loadDraft(undefined)).toBe('')
  })
  it('maps keys to actions', () => {
    expect(shortcutFor({ key: 'a', altKey: true }, false, false)).toBe('toggle')
    expect(shortcutFor({ key: 'e', altKey: true }, false, false)).toBeNull()
    expect(shortcutFor({ key: 'e', altKey: true }, true, false)).toBe('expand')
    expect(shortcutFor({ key: 'm', altKey: true }, true, true)).toBe('mic')
    expect(shortcutFor({ key: 'Escape' }, true, false)).toBe('close')
    expect(shortcutFor({ key: 'Escape' }, false, false)).toBeNull()
    expect(shortcutFor({ key: 'Enter' }, true, true)).toBe('send')
    expect(shortcutFor({ key: 'Enter', shiftKey: true }, true, true)).toBeNull()
    expect(shortcutFor({ key: 'Enter', isComposing: true }, true, true)).toBeNull()
    expect(shortcutFor({ key: 'Enter' }, true, false)).toBeNull()
  })
})

it('routes academic invite and hub pages to member help and never admin prompts', () => {
  expect(surfaceFromPath('/circle/example')).toBe('portal')
  expect(surfaceFromPath('/join/example')).toBe('portal')
  expect(suggestionsFor('portal', null).join(' ')).toContain('الحفظ')
})
