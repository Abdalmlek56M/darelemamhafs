import type { StageView } from './useRoomStage'

/** How this device last looked at one room, so leaving or refreshing does not lose it. */
export type RoomPrefs = {
  micOn: boolean
  cameraOn: boolean
  panelTab: 'participants' | 'chat' | null
  view: StageView
  pinnedId: string | null
  screenId: string | null
  /** The pin for everyone that this device last followed. */
  pinKey: string
  /** Null until the user opens or closes the whiteboard. */
  boardOpen: boolean | null
}

/** After this long the camera and microphone must not come back on by themselves. */
export const PREFS_MAX_AGE_MS = 12 * 60 * 60 * 1000

export const DEFAULT_PREFS: RoomPrefs = {
  micOn: false, cameraOn: false, panelTab: null, view: 'screen', pinnedId: null, screenId: null, pinKey: '', boardOpen: null,
}

const keyOf = (inviteCode: string) => `dar-room:v1:${inviteCode}`

const oneOf = <T,>(value: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed.includes(value as T) ? (value as T) : fallback)
const text = (value: unknown) => (typeof value === 'string' && value ? value : null)

function stored(inviteCode: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(keyOf(inviteCode)) ?? 'null')
    if (!value || typeof value !== 'object') return null
    const savedAt = (value as { savedAt?: unknown }).savedAt
    const fresh = typeof savedAt === 'number' && Date.now() - savedAt < PREFS_MAX_AGE_MS
    return fresh ? (value as Record<string, unknown>) : null
  } catch {
    return null // Blocked storage or a damaged value: start from the defaults.
  }
}

/** Every field is checked on its own; anything missing or unexpected falls back to the default. */
export function readRoomPrefs(inviteCode: string): RoomPrefs {
  const raw = stored(inviteCode)
  if (!raw) return { ...DEFAULT_PREFS }
  return {
    micOn: raw.micOn === true,
    cameraOn: raw.cameraOn === true,
    panelTab: oneOf(raw.panelTab, ['participants', 'chat', null] as const, null),
    view: oneOf(raw.view, ['screen', 'whiteboard', 'pinned', 'room', 'grid'] as const, 'screen'),
    pinnedId: text(raw.pinnedId),
    screenId: text(raw.screenId),
    pinKey: text(raw.pinKey) ?? '',
    boardOpen: oneOf(raw.boardOpen, [true, false, null] as const, null),
  }
}

export const hasRoomPrefs = (inviteCode: string) => stored(inviteCode) !== null

export function saveRoomPrefs(inviteCode: string, patch: Partial<RoomPrefs>) {
  if (!inviteCode) return
  try {
    const next = { ...readRoomPrefs(inviteCode), ...patch, savedAt: Date.now() }
    window.localStorage.setItem(keyOf(inviteCode), JSON.stringify(next))
  } catch { /* private mode or full storage: the room still works, it just forgets */ }
}
