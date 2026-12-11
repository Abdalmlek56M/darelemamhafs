import { describe, expect, it } from 'vitest'
import { addGoal, doneOn, emptyGoals, goalsMessage, loadGoals, removeGoal, saveGoals, streak, toggleGoal } from './personalGoals'

let n = 0
const id = () => `g${++n}`
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
const two = () => addGoal(addGoal(emptyGoals, 'مراجعة صفحة', id), 'ورد الحفظ', id)

describe('personal goals', () => {
  it('adds trimmed goals, ignores empty, duplicate and the seventh', () => {
    let s = addGoal(emptyGoals, '  مراجعة   صفحة ', id)
    expect(s.goals[0].text).toBe('مراجعة صفحة')
    expect(addGoal(s, 'مراجعة صفحة', id)).toBe(s)
    expect(addGoal(s, '   ', id)).toBe(s)
    for (let i = 0; i < 8; i += 1) s = addGoal(s, `ورد ${i}`, id)
    expect(s.goals).toHaveLength(6)
  })
  it('toggles a goal for one day only and counts it', () => {
    const s = two()
    const t = toggleGoal(s, s.goals[0].id, '2026-12-11')
    expect(doneOn(t, '2026-12-11')).toBe(1)
    expect(doneOn(t, '2026-12-12')).toBe(0)
    expect(doneOn(toggleGoal(t, s.goals[0].id, '2026-12-11'), '2026-12-11')).toBe(0)
  })
  it('streak counts full days in a row; an unfinished today does not break it', () => {
    let s = two()
    for (const day of ['2026-12-09', '2026-12-10']) for (const g of s.goals) s = toggleGoal(s, g.id, day)
    expect(streak(s, '2026-12-11')).toBe(2)
    s = toggleGoal(s, s.goals[0].id, '2026-12-11')
    expect(streak(s, '2026-12-11')).toBe(2)
    s = toggleGoal(s, s.goals[1].id, '2026-12-11')
    expect(streak(s, '2026-12-11')).toBe(3)
    expect(streak(s, '2026-12-14')).toBe(0)
  })
  it('removing a goal also removes its ticks', () => {
    const s = two()
    const t = removeGoal(toggleGoal(s, s.goals[0].id, '2026-12-11'), s.goals[0].id)
    expect(t.goals).toHaveLength(1)
    expect(doneOn(t, '2026-12-11')).toBe(0)
  })
  it('saves per person and survives broken storage', () => {
    const store = memory()
    saveGoals(store, 'u1', two())
    expect(loadGoals(store, 'u1').goals).toHaveLength(2)
    expect(loadGoals(store, 'u2')).toEqual(emptyGoals)
    store.setItem('dar-portal-goals:u3', '{oops')
    expect(loadGoals(store, 'u3')).toEqual(emptyGoals)
  })
  it('messages describe the list without judging', () => {
    expect(goalsMessage(emptyGoals, '2026-12-11')).toContain('ضيف')
    const s = two()
    expect(goalsMessage(s, '2026-12-11')).toContain('ابدأ')
    expect(goalsMessage(toggleGoal(s, s.goals[0].id, '2026-12-11'), '2026-12-11')).toContain('باقي 1')
  })
})
