import type { Track } from 'livekit-client'

export type RoomRole = 'host' | 'participant'
export type AdmissionStatus = 'pending' | 'admitted' | 'denied' | 'banned'
export type RoomAccessMode = 'private' | 'public'

export type RoomAccessPatch = {
  accessMode: RoomAccessMode
  guestAccess: boolean
  waitingRoomEnabled: boolean
  allowStudentScreenshare: boolean
}

export type LiveKitRoomInfo = {
  id: string
  roomName: string
  inviteCode: string
  invitePath: string
  circleId: string
  circleName: string
  isChildren: boolean
  sessionId: string | null
  title: string
  accessMode: RoomAccessMode
  /** Open to people without an account. */
  guestAccess?: boolean
  waitingRoomEnabled: boolean
  allowStudentScreenshare: boolean
  onlyHostCanUnmute: boolean
  status: 'open' | 'ended'
  createdAt: string
}

export type RoomMetaResponse = {
  enabled: boolean
  room: LiveKitRoomInfo
  role: RoomRole
  admissionStatus: AdmissionStatus
  mutedByHost: boolean
  removed?: boolean
  speakAllowed?: boolean
}

export type RoomTokenResponse = {
  admitted: boolean
  admissionStatus: AdmissionStatus
  removed?: boolean
  token?: string
  url?: string
  roomName?: string
  role: RoomRole
  onlyHostCanUnmute?: boolean
  allowStudentScreenshare?: boolean
  mutedByHost?: boolean
  speakAllowed?: boolean
  room: LiveKitRoomInfo
}

export type RoomParticipantRecord = {
  userId: string
  username: string
  displayName: string
  role: RoomRole
  admissionStatus: AdmissionStatus
  mutedByHost: boolean
  firstJoinedAt: string | null
  lastJoinedAt: string | null
  lastLeftAt: string | null
  attendedSeconds: number
  attendedMinutes: number
  isConnected: boolean
  /** Removed by the host and not admitted again yet. */
  removed?: boolean
  /** Pending and asking to enter right now. */
  isWaiting?: boolean
  /** The host allowed this person to speak and has not muted them since. */
  speakAllowed?: boolean
  isGuest?: boolean
}

export type ModerationAction = 'mute' | 'unmute' | 'remove' | 'ban' | 'admit' | 'deny'

export type LiveParticipantTile = {
  identity: string
  name: string
  isLocal: boolean
  isHost: boolean
  isGuest?: boolean
  micEnabled: boolean
  cameraEnabled: boolean
  screenEnabled: boolean
  videoTrack: Track | null
  screenTrack: Track | null
  audioTrack: Track | null
}

export type RoomChatMessage = {
  id: string
  senderIdentity: string
  senderName: string
  text: string
  sentAt: string
}

export type RoomReaction = {
  id: string
  senderName: string
  emoji: string
}

export type WhiteboardStroke = {
  id: string
  points: number[]
  color: string
  width: number
}

/** identity -> when the hand went up, on this device's clock. */
export type RaisedHands = Record<string, number>

export type RoomDataPacket =
  | { type: 'chat'; id: string; senderName: string; text: string; sentAt: string }
  | { type: 'hand'; raised: boolean; ageMs?: number }
  | { type: 'reaction'; id: string; senderName: string; emoji: string }
  | { type: 'wb-stroke'; stroke: WhiteboardStroke }
  | { type: 'wb-clear' }
  | { type: 'wb-state'; open: boolean }
  | { type: 'wb-sync-request' }
  | { type: 'wb-sync'; open: boolean; strokes: WhiteboardStroke[]; append?: boolean }
  | { type: 'host-mute'; targetIdentity: string; muted: boolean }
