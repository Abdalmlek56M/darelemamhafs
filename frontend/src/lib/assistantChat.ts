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

export type Surface = 'home' | 'login' | 'portal' | 'teacher' | 'supervisor' | 'admin'
export type Tier = 'public' | 'member' | 'teacher' | 'supervisor' | 'admin'

/** Which portal the person is looking at (a hint for tone and starter questions: the server decides who they really are). */
export function surfaceFromPath(path: string): Surface | null {
  if (path === '/' || path === '/home') return 'home'
  if (path === '/login' || path.startsWith('/login/')) return 'login'
  if (path.startsWith('/join/') || path.startsWith('/circle/') || path === '/portal' || path.startsWith('/portal/')) return 'portal'
  if (path === '/teacher' || path.startsWith('/teacher/')) return 'teacher'
  if (path === '/supervisor' || path.startsWith('/supervisor/')) return 'supervisor'
  if (path === '/room' || path.startsWith('/room/')) return null
  return 'admin'
}

export const SURFACE_LABEL: Record<Surface, string> = {
  home: 'الصفحة الرئيسية', login: 'تسجيل الدخول', portal: 'بوابة الطالب وولي الأمر',
  teacher: 'بوابة المعلمين', supervisor: 'بوابة الإشراف', admin: 'لوحة الإدارة',
}
export const TIER_LABEL: Record<Tier, string> = { public: 'زائر', member: 'طالب / ولي أمر', teacher: 'معلم / معلمة', supervisor: 'مشرف / مشرفة', admin: 'إدارة' }

const VISITOR = ['إيه برامج الدار وحلقاتها؟', 'إزاي أسجّل في الدار؟', 'إزاي أتواصل مع الإدارة؟', 'إيه مواعيد الحلقات؟'] as const
const STAFF: Record<'teacher' | 'supervisor' | 'admin', readonly string[]> = {
  admin: ['مين غاب الشهر ده أكتر من مرة؟', 'مين عليه متأخرات رسوم؟', 'لخّصلي وضع الشهر الحالي', 'اكتبلي رسالة تذكير مهذبة لولي أمر'],
  supervisor: ['مين غاب الشهر ده في نطاقي؟', 'مين عليه متأخرات عندي؟', 'اكتبلي رسالة متابعة لولي أمر غائب', 'اشرحلي أتابع طلبات الغياب إزاي'],
  teacher: ['اشرحلي أسجّل الحضور إزاي', 'اكتبلي رسالة تشجيع لولي أمر طالب', 'إزاي أقدّم طلب غياب أو تصحيح؟', 'مين غاب من طلابي الشهر ده؟'],
}
const LOGIN = ['نسيت كلمة المرور، أعمل إيه؟', 'أدخل منين: طالب ولا معلم ولا إدارة؟', 'مش عارف أدخل، أتواصل مع مين؟', 'إزاي أسجّل في الدار؟'] as const
const MEMBER = ['إيه موعد حلقتي الجاية؟', 'فين سجل الحفظ والمراجعة؟', 'إزاي أتابع حضور ابني؟', 'إزاي أتواصل مع الإدارة؟'] as const

/** Starter questions: what a person on this page, with this role, most likely wants to ask. */
export function suggestionsFor(surface: Surface | null, tier: Tier | null): readonly string[] {
  const effective: Tier = tier ?? (surface === 'admin' ? 'admin' : surface === 'supervisor' ? 'supervisor' : surface === 'teacher' ? 'teacher' : surface === 'portal' ? 'member' : 'public')
  if (effective === 'admin' || effective === 'supervisor' || effective === 'teacher') return STAFF[effective]
  if (surface === 'login') return LOGIN
  return effective === 'member' ? MEMBER : VISITOR
}

/** One line under the title: what the assistant can do for whoever is asking. */
export function tagline(tier: Tier | null, surface: Surface | null): string {
  if (tier === 'public' || (tier === null && (surface === 'home' || surface === 'login')))
    return 'بيجاوب عن الدار وبرامجها. عمره ما بيطلب كلمة مرور ولا بيانات خاصة.'
  if (tier === 'admin' || (tier === null && surface === 'admin'))
    return 'بيقرأ بيانات الدار ويقترح الإجراءات للتأكيد قبل التنفيذ.'
  if (tier === 'supervisor' || (tier === null && surface === 'supervisor'))
    return 'بيتابع الحلقات والغياب ويجهّز مسودات لموافقة الإدارة.'
  return 'بيجاوب ويلخّص ويكتب مسودات. ما بيغيّرش أي بيانات.'
}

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

const DRAFT_KEY = 'dar-assistant-draft'
/** The half-written question survives closing the window, a reload and a failed send. */
export function loadDraft(store: Pick<Storage, 'getItem'> | undefined): string {
  try { return (store?.getItem(DRAFT_KEY) ?? '').slice(0, MAX_QUESTION) } catch { return '' }
}
export function saveDraft(store: Pick<Storage, 'setItem' | 'removeItem'> | undefined, text: string): void {
  try { if (text.trim()) store?.setItem(DRAFT_KEY, text.slice(0, MAX_QUESTION)); else store?.removeItem(DRAFT_KEY) } catch { /* storage full or blocked */ }
}

export type AssistantShortcut = 'toggle' | 'close' | 'expand' | 'mic' | 'send' | null
type KeyLike = { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; isComposing?: boolean }

/** Keyboard map: Alt+A open/close, Alt+E expand, Alt+M microphone, Esc close, Enter send (Shift+Enter = new line). Never while an IME is composing. */
export function shortcutFor(event: KeyLike, open: boolean, inBox: boolean): AssistantShortcut {
  if (event.isComposing) return null
  const key = event.key.toLowerCase()
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    if (key === 'a' || key === 'ش') return 'toggle'
    if (open && (key === 'e' || key === 'ث')) return 'expand'
    if (open && (key === 'm' || key === 'ة')) return 'mic'
  }
  if (!open) return null
  if (event.key === 'Escape') return 'close'
  if (inBox && event.key === 'Enter' && !event.shiftKey) return 'send'
  return null
}
