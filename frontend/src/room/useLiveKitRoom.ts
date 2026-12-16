import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConnectionState, Room, Track } from 'livekit-client'
import type { LiveParticipantTile, RoomDataPacket, RoomRole } from './roomTypes'
import { roomApi } from './roomApi'
import { buildTile, WHITEBOARD_CAPTURE_TRACK_NAME } from './roomHelpers'
import { useRoomConnection } from './useRoomConnection'
import type { AttendanceKind } from './roomGateway'
import { useLocalMediaControls } from './useLocalMediaControls'
import { useAudioUnlock } from './useAudioUnlock'
import { useRaisedHands } from './useRaisedHands'
import { useRoomMessaging } from './useRoomMessaging'
import { useSpeakPermission } from './useSpeakPermission'
import { useBoard } from './board/useBoard'
import { allowsScreenShare, isGuestParticipant, isHostParticipant } from './roomPermissions'
import { createLiveApi } from './live/liveApi'
import { useRoomState } from './live/useRoomState'
import { resolvePermissions, type RecordingMode } from './live/roomState'
import { saveRoomPrefs, type RoomPrefs } from './roomPrefs'
import { useRoomRecording } from './useRoomRecording'

type Options = {
  inviteCode: string
  url: string | null
  token: string | null
  role: RoomRole
  onlyHostCanUnmute: boolean
  allowStudentScreenshare: boolean
  isChildren: boolean
  mutedByHost: boolean
  speakAllowed?: boolean
  initialRecordingMode?: RecordingMode
  initialRecordingPaused?: boolean
  /** Changes when the user asks to connect again. */
  attempt?: number
  /** Proves who a guest is on the in-meeting routes. */
  liveHeaders?: () => Record<string, string>
  /** How attendance is reported; guests report with their own key. */
  attendance?: (kind: AttendanceKind) => Promise<unknown>
  onRoomEnded: () => void
  onRemoved: () => void
}

export function useLiveKitRoom(options: Options) {
  const roomRef = useRef<Room | null>(null)
  const localMutePendingRef = useRef(false)

  const [tiles, setTiles] = useState<LiveParticipantTile[]>([])
  const [micOn, setMicOn] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [screenOn, setScreenOn] = useState(false)
  const [liveScreenShareAllowed, setLiveScreenShareAllowed] = useState<boolean | null>(null)
  const [roomAllowsShare, setRoomAllowsShare] = useState(options.allowStudentScreenshare)
  useEffect(() => { setRoomAllowsShare(options.allowStudentScreenshare) }, [options.allowStudentScreenshare])
  const { audioBlocked, watchAudio, startAudio } = useAudioUnlock(roomRef)

  const syncParticipants = useCallback((room: Room) => {
    const next: LiveParticipantTile[] = [buildTile(room.localParticipant, true)]
    for (const remote of room.remoteParticipants.values()) {
      next.push(buildTile(remote, false))
    }
    setTiles(next)
    const published = (source: Track.Source) => {
      const publication = room.localParticipant.getTrackPublication(source)
      return Boolean(publication && !publication.isMuted)
    }
    setMicOn(published(Track.Source.Microphone))
    setCameraOn(published(Track.Source.Camera))
    const screenPub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)
    setScreenOn(Boolean(screenPub && !screenPub.isMuted && screenPub.trackName !== WHITEBOARD_CAPTURE_TRACK_NAME))
    if (room.localParticipant.permissions) {
      setLiveScreenShareAllowed(allowsScreenShare(room.localParticipant.permissions))
    }
  }, [])

  const publishPacket = useCallback(async (packet: RoomDataPacket) => {
    const room = roomRef.current
    if (!room || room.state !== ConnectionState.Connected) return
    const bytes = new TextEncoder().encode(JSON.stringify(packet))
    await room.localParticipant.publishData(bytes, { reliable: true })
  }, [])

  const selfId = useCallback(() => roomRef.current?.localParticipant.identity ?? null, [])
  const hands = useRaisedHands({ publish: publishPacket, selfId })
  const headersRef = useRef(options.liveHeaders)
  headersRef.current = options.liveHeaders
  const api = useMemo(() => createLiveApi(options.inviteCode, () => headersRef.current?.() ?? {}), [options.inviteCode])
  const [problem, setProblem] = useState<{ text: string; at: number } | null>(null)
  const report = useCallback((text: string) => setProblem({ text, at: Date.now() }), [])
  const messaging = useRoomMessaging(roomRef, publishPacket, api, report)
  const shared = useRoomState(api, report)
  const rules = { isChildren: options.isChildren, allowStudentScreenshare: roomAllowsShare }
  const rulesRef = useRef(rules)
  rulesRef.current = rules

  /** Whether a participant's live drawing may be shown, by what the server says they may do. */
  const mayShow = useCallback((sender: { identity: string; metadata?: string }, layer: string) => {
    const seat = { identity: sender.identity, isHost: isHostParticipant(sender), isGuest: isGuestParticipant(sender) }
    const permissions = resolvePermissions(shared.stateRef.current, seat, rulesRef.current)
    return layer === 'board' ? permissions.draw : permissions.annotate
  }, [shared.stateRef])
  const boardSelf = useCallback(() => selfId() ?? 'me', [selfId])
  const restores = useCallback(() => options.role === 'host', [options.role])
  const board = useBoard({ api, selfId: boardSelf, publish: publishPacket, allowed: mayShow, onError: report, canRestore: restores })
  const remember = useCallback((choice: Partial<RoomPrefs>) => saveRoomPrefs(options.inviteCode, choice), [options.inviteCode])
  const permission = useSpeakPermission({
    role: options.role,
    onlyHostCanUnmute: options.onlyHostCanUnmute,
    mutedByHost: options.mutedByHost,
    speakAllowed: Boolean(options.speakAllowed),
  }, {
    lowerHand: hands.lowerMine,
    openMic: () => {
      const room = roomRef.current
      if (!room) return
      void room.localParticipant.setMicrophoneEnabled(true)
        .then(() => remember({ micOn: true }))
        .catch(() => undefined)
        .then(() => syncParticipants(room))
    },
    closeMic: () => {
      const room = roomRef.current
      if (!room) return
      setMicOn(false)
      remember({ micOn: false })
      void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined)
      syncParticipants(room)
    },
  })

  const myIdentity = tiles.find((tile) => tile.isLocal)?.identity ?? ''
  const me = { identity: myIdentity, isHost: options.role === 'host', isGuest: tiles.find((tile) => tile.isLocal)?.isGuest }
  const permissions = resolvePermissions(shared.state, me, rules)
  const canShareScreen = options.role === 'host'
    ? true
    : (permissions.share || liveScreenShareAllowed === true)
  const canUseCamera = options.role === 'host' || !options.isChildren
  const { canUnmuteMic, hostMuted } = permission

  useEffect(() => {
    const room = roomRef.current
    if (!room || room.state !== ConnectionState.Connected) return
    if (!canUnmuteMic && micOn) {
      localMutePendingRef.current = true
      void room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined)
    }
  }, [canUnmuteMic, micOn])

  const reset = useCallback(() => {
    setMicOn(false)
    setCameraOn(false)
    setScreenOn(false)
    setLiveScreenShareAllowed(null)
    setTiles([])
  }, [])
  const attendance = options.attendance
    ?? ((kind: AttendanceKind) => roomApi.attendanceEvent(options.inviteCode, kind))
  const recordingEventRef = useRef<((msg: { mode: RecordingMode; paused?: boolean; action?: string }) => void) | null>(null)
  const { link, error, connected, connecting } = useRoomConnection({
    inviteCode: options.inviteCode,
    url: options.url,
    token: options.token,
    attempt: options.attempt,
    isStudent: options.role !== 'host',
    roomRef,
    localMutePendingRef,
    context: {
      hands, messaging, board, shared, permission, canUseCamera,
      onScreenSharePermission: (allowed: boolean) => {
        setLiveScreenShareAllowed(allowed)
        if (!allowed && roomRef.current) {
          void roomRef.current.localParticipant.setScreenShareEnabled(false).catch(() => undefined)
        }
      },
      onRoomAccessSync: (allowStudentScreenshare: boolean) => {
        setRoomAllowsShare(allowStudentScreenshare)
        setLiveScreenShareAllowed(null)
        if (!allowStudentScreenshare && roomRef.current && options.role !== 'host') {
          void roomRef.current.localParticipant.setScreenShareEnabled(false).catch(() => undefined)
        }
      },
      onRecordingEvent: (msg) => recordingEventRef.current?.(msg),
      onRoomEnded: options.onRoomEnded, onRemoved: options.onRemoved, attendance,
    },
    syncParticipants,
    watchAudio,
    reset,
  })

  const recording = useRoomRecording({
    api,
    connected,
    isHost: options.role === 'host',
    initialMode: options.initialRecordingMode,
    initialPaused: options.initialRecordingPaused,
    stateMode: shared.state.recording,
    statePaused: shared.state.recordingPaused,
    stateLoaded: shared.loaded,
    onNotice: report,
  })
  recordingEventRef.current = recording.receiveBroadcast

  const { toggleMic, toggleCamera, toggleScreenShare } = useLocalMediaControls({
    roomRef, localMutePendingRef, micOn, cameraOn, screenOn,
    canUnmuteMic, canUseCamera, canShareScreen, hostMuted,
    setMediaNotice: permission.setMediaNotice, syncParticipants, remember,
  })

  const notifyHostMute = (targetIdentity: string, muted: boolean) =>
    publishPacket({ type: 'host-mute', targetIdentity, muted }).catch(() => undefined)

  const notifyRoomAccess = (allowStudentScreenshare: boolean) =>
    publishPacket({ type: 'room-access', allowStudentScreenshare }).catch(() => undefined)

  const leaveRoom = async () => {
    const room = roomRef.current
    if (room) {
      await attendance('leave').catch(() => undefined)
      await room.disconnect()
    }
  }

  return {
    link, connected, connecting, error, tiles, audioBlocked, startAudio,
    mediaNotice: permission.mediaNotice, hostMuted,
    micOn, cameraOn, screenOn, canUnmuteMic, canUseCamera, canShareScreen,
    handRaised: hands.handRaised, raisedHands: hands.raisedHands,
    toggleHandRaise: hands.toggleHandRaise,
    chat: messaging.chat, reactions: messaging.reactions,
    sendChat: messaging.sendChat, sendReaction: messaging.sendReaction,
    runCommand: messaging.runCommand, board, shared, permissions, problem, report, recording,
    toggleMic, toggleCamera, toggleScreenShare, notifyHostMute, notifyRoomAccess, leaveRoom,
    room: connected ? roomRef.current : null,
  }
}
