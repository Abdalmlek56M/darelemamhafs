/** What the host decided for everyone in the room. Only the server writes it. */
export type DrawMode = 'host' | 'everyone' | 'selected'
export type PinKind = 'person' | 'screen'
export type RoomPin = { identity: string; kind: PinKind }
export type BoardPattern = 'none' | 'grid' | 'dots'
export type PermissionName = 'draw' | 'annotate' | 'share' | 'files'
export type SeatGrant = Partial<Record<PermissionName, boolean | null>>

export type RecordingMode = 'none' | 'voice' | 'voice_screen'
export type RecordingStatus = 'off' | 'recording' | 'paused'

export type RoomState = {
  pin: RoomPin | null
  board: { open: boolean; mode: DrawMode; background: string; pattern: BoardPattern }
  annotateMode: DrawMode
  chat: { locked: boolean; clearedAt: string | null; clearedBy: string | null }
  recording: RecordingMode
  recordingPaused: boolean
  grants: Record<string, SeatGrant>
}

export type VersionedRoomState = { version: number; state: RoomState }

export type RoomStateChange = {
  pin?: RoomPin
  unpin?: boolean
  boardOpen?: boolean
  drawMode?: DrawMode
  annotateMode?: DrawMode
  background?: string
  pattern?: BoardPattern
  chatLocked?: boolean
  grant?: { identity: string; permission: PermissionName; allowed: boolean }
}

export const INITIAL_ROOM_STATE: RoomState = {
  pin: null,
  board: { open: false, mode: 'host', background: 'white', pattern: 'none' },
  annotateMode: 'host',
  chat: { locked: false, clearedAt: null, clearedBy: null },
  recording: 'none',
  recordingPaused: false,
  grants: {},
}

export type Seat = { identity: string; isHost: boolean; isGuest?: boolean }
export type RoomRules = { isChildren: boolean; allowStudentScreenshare: boolean }
export type SeatPermissions = Record<PermissionName, boolean>

/** The same rules the server enforces; used to show the right buttons and to judge live drawing. */
export function resolvePermissions(state: RoomState, seat: Seat, rules: RoomRules): SeatPermissions {
  if (seat.isHost) return { draw: true, annotate: true, share: true, files: true }
  const grant = state.grants[seat.identity] ?? {}
  const restricted = Boolean(seat.isGuest) || rules.isChildren
  const surface = (mode: DrawMode, allowed: boolean | null | undefined) => {
    if (mode === 'everyone') return allowed ?? !seat.isGuest
    return mode === 'selected' && allowed === true
  }
  return {
    draw: surface(state.board.mode, grant.draw),
    annotate: surface(state.annotateMode, grant.annotate),
    share: !rules.isChildren && (seat.isGuest ? grant.share === true : (grant.share ?? rules.allowStudentScreenshare)),
    files: !restricted && grant.files === true,
  }
}

/** Reads the server's copy, filling anything an older room has not stored yet. */
export function readRoomState(raw: unknown): RoomState {
  const value = (raw ?? {}) as Partial<RoomState>
  const rec = value.recording === 'voice' || value.recording === 'voice_screen' ? value.recording : 'none'
  return {
    pin: value.pin ?? null,
    board: { ...INITIAL_ROOM_STATE.board, ...value.board },
    annotateMode: value.annotateMode ?? 'host',
    chat: { ...INITIAL_ROOM_STATE.chat, ...value.chat },
    recording: rec,
    recordingPaused: rec !== 'none' && value.recordingPaused === true,
    grants: value.grants ?? {},
  }
}
