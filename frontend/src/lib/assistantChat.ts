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

/** Starter questions shown on an empty chat: one tap asks them. */
export const SUGGESTIONS = [
  'مين غاب الشهر ده أكتر من مرة؟',
  'مين عليه متأخرات رسوم؟',
  'لخّصلي وضع الشهر الحالي',
  'اكتبلي رسالة تذكير مهذبة لولي أمر',
] as const

export type ReplyBlock = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] } | { kind: 'ol'; items: string[] }

/** Splits a reply into paragraphs and lists (rendered as React text, never as HTML). */
export function replyBlocks(raw: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = []
  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const text = line.trim()
    if (!text) continue
    const bullet = /^(?:[-*•–]\s+)(.+)$/.exec(text)
    const numbered = /^(?:\d+|[٠-٩]+)[.)\-]\s+(.+)$/.exec(text)
    const last = blocks[blocks.length - 1]
    if (bullet) { if (last?.kind === 'ul') last.items.push(bullet[1]); else blocks.push({ kind: 'ul', items: [bullet[1]] }) }
    else if (numbered) { if (last?.kind === 'ol') last.items.push(numbered[1]); else blocks.push({ kind: 'ol', items: [numbered[1]] }) }
    else blocks.push({ kind: 'p', text })
  }
  return blocks
}

/** Voice typing writes into the box: what was typed before + finished phrases + the phrase being spoken. */
export function joinSpeech(...parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(' ')
}

const STORE_KEY = 'dar.assistant.turns'
const STORE_MAX = 30

export function loadTurns(store: Pick<Storage, 'getItem'> | undefined): AssistantTurn[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(STORE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((turn): turn is AssistantTurn => !!turn && (turn.from === 'user' || turn.from === 'assistant') && typeof turn.text === 'string')
      .slice(-STORE_MAX)
  } catch { return [] }
}

export function saveTurns(store: Pick<Storage, 'setItem' | 'removeItem'> | undefined, turns: AssistantTurn[]): void {
  try {
    if (turns.length === 0) store?.removeItem(STORE_KEY)
    else store?.setItem(STORE_KEY, JSON.stringify(turns.slice(-STORE_MAX)))
  } catch { /* private mode or full: the chat simply is not remembered */ }
}
