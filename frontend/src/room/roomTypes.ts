import type { Track } from 'livekit-client'
import type { BoardMessage, LivePacket } from './board/boardPackets'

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
  recordingMode?: 'none' | 'voice' | 'voice_screen'
  recordingPaused?: boolean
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
  /** Sound shared together with the screen. */
  screenAudioTrack?: Track | null
  screenSid?: string
  isSpeaking?: boolean
}

export type RoomChatMessage = {
  id: string
  senderIdentity: string
  senderName: string
  text: string
  sentAt: string
  /** A line about the chat itself, such as "cleared". */
  system?: boolean
}

export type RoomReaction = {
  id: string
  senderName: string
  emoji: string
}

/** identity -> when the hand went up, on this device's clock. */
export type RaisedHands = Record<string, number>

/** Sent by participants straight to each other. */
export type RoomDataPacket =
  | { type: 'hand'; raised: boolean; ageMs?: number }
  | { type: 'reaction'; id: string; senderName: string; emoji: string }
  | { type: 'host-mute'; targetIdentity: string; muted: boolean }
  | { type: 'room-access'; allowStudentScreenshare: boolean }
  | LivePacket

/** Sent only by the server. */
export type ServerMessage =
  | { type: 'chat'; id: string; senderIdentity: string; senderName: string; text: string; sentAt: string }
  | { type: 'chat-cleared'; at: string; by: string }
  | { type: 'recording'; mode: 'none' | 'voice' | 'voice_screen'; paused?: boolean; status?: 'off' | 'recording' | 'paused'; action?: string }
  | BoardMessage
