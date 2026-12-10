/** Pure helpers for the school assistant drawer (ADR-0011): the server keeps the last 6 turns and 2000 characters. */
export type AssistantTurn = { from: 'user' | 'assistant'; text: string }

export const MAX_QUESTION = 2000
const MAX_HISTORY = 6

export function cleanQuestion(raw: string): string {
  return raw.replace(/\s+\n/g, '\n').trim().slice(0, MAX_QUESTION)
}

export function recentTurns(turns: AssistantTurn[]): AssistantTurn[] {
  return turns.filter((turn) => turn.text.trim() !== '').slice(-MAX_HISTORY)
}

/** The drawer is for administrators only until a dedicated permission exists. */
export function canUseAssistant(has: (code: string) => boolean): boolean {
  return has('settings.manage')
}
