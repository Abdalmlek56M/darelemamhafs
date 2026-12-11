import { addCairoDays } from '../lib/cairoDate'

/** The member's own daily checklist ("ورد اليوم"). It lives on this device only; nothing here is a school record. */
export type Goal = { id: string; text: string }
export type GoalsState = { goals: Goal[]; done: Record<string, string[]> }

export const MAX_GOALS = 6
export const MAX_GOAL_LENGTH = 60
const KEEP_DAYS = 60
export const emptyGoals: GoalsState = { goals: [], done: {} }

const storageKey = (userKey: string) => `dar-portal-goals:${userKey || 'anon'}`

export function loadGoals(storage: Pick<Storage, 'getItem'>, userKey: string): GoalsState {
  try {
    const raw = JSON.parse(storage.getItem(storageKey(userKey)) ?? 'null') as Partial<GoalsState> | null
    if (!raw || !Array.isArray(raw.goals) || typeof raw.done !== 'object' || raw.done === null) return emptyGoals
    const goals = raw.goals.filter((g): g is Goal => !!g && typeof g.id === 'string' && typeof g.text === 'string').slice(0, MAX_GOALS)
    const done: Record<string, string[]> = {}
    for (const [day, ids] of Object.entries(raw.done)) if (Array.isArray(ids)) done[day] = ids.filter((id): id is string => typeof id === 'string')
    return { goals, done }
  } catch { return emptyGoals }
}

export function saveGoals(storage: Pick<Storage, 'setItem'>, userKey: string, state: GoalsState): void {
  try { storage.setItem(storageKey(userKey), JSON.stringify(state)) } catch { /* private mode or full: the checklist still works this visit */ }
}

/** Returns the new state, or the same one when the text is empty, a duplicate, or the list is full. */
export function addGoal(state: GoalsState, text: string, newId: () => string): GoalsState {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, MAX_GOAL_LENGTH)
  if (!clean || state.goals.length >= MAX_GOALS || state.goals.some((g) => g.text === clean)) return state
  return { ...state, goals: [...state.goals, { id: newId(), text: clean }] }
}

export function removeGoal(state: GoalsState, id: string): GoalsState {
  const done: Record<string, string[]> = {}
  for (const [day, ids] of Object.entries(state.done)) done[day] = ids.filter((x) => x !== id)
  return { goals: state.goals.filter((g) => g.id !== id), done }
}

export function toggleGoal(state: GoalsState, id: string, day: string): GoalsState {
  if (!state.goals.some((g) => g.id === id)) return state
  const current = state.done[day] ?? []
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
  const done = { ...state.done, [day]: next }
  const days = Object.keys(done).sort()
  for (const old of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete done[old]
  return { ...state, done }
}

export const doneOn = (state: GoalsState, day: string): number => state.goals.filter((g) => (state.done[day] ?? []).includes(g.id)).length
const completeOn = (state: GoalsState, day: string) => state.goals.length > 0 && doneOn(state, day) === state.goals.length

/** Days in a row with every goal done. Today not finished yet does not break the streak (it ends yesterday). */
export function streak(state: GoalsState, today: string): number {
  let day = completeOn(state, today) ? today : addCairoDays(today, -1)
  let count = 0
  while (completeOn(state, day) && count <= KEEP_DAYS) { count += 1; day = addCairoDays(day, -1) }
  return count
}

/** One short, honest line: it only describes the checklist, never judges the person. */
export function goalsMessage(state: GoalsState, today: string): string {
  if (state.goals.length === 0) return 'ضيف ورد صغير تحافظ عليه كل يوم، مثلًا «مراجعة صفحة».'
  const done = doneOn(state, today)
  if (done === state.goals.length) return 'ما شاء الله! خلصت ورد النهارده. بارك الله في وقتك.'
  if (done === 0) return 'ابدأ بأسهل واحد، والباقي هيمشي.'
  return `باقي ${state.goals.length - done} وتخلّص. كمّل بإذن الله.`
}
