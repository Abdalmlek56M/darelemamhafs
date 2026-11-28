import { useCallback, useEffect, useRef, useState } from 'react'
import { ConnectionState, Room, Track } from 'livekit-client'
import type { LiveParticipantTile, RoomDataPacket, RoomRole } from './roomTypes'
import { roomApi } from './roomApi'
import { buildTile } from './roomHelpers'
import { useRoomConnection } from './useRoomConnection'
import type { AttendanceKind } from './roomGateway'
import { useLocalMediaControls } from './useLocalMediaControls'
import { useAudioUnlock } from './useAudioUnlock'
import { useRaisedHands } from './useRaisedHands'
import { useRoomMessaging } from './useRoomMessaging'
import { useSpeakPermission } from './useSpeakPermission'
import { useWhiteboard } from './useWhiteboard'
import { saveRoomPrefs, type RoomPrefs } from './roomPrefs'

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
    setScreenOn(published(Track.Source.ScreenShare))
  }, [])

  const publishPacket = useCallback(async (packet: RoomDataPacket) => {
    const room = roomRef.current
    if (!room || room.state !== ConnectionState.Connected) return
    const bytes = new TextEncoder().encode(JSON.stringify(packet))
    await room.localParticipant.publishData(bytes, { reliable: true })
  }, [])

  const selfId = useCallback(() => roomRef.current?.localParticipant.identity ?? null, [])
  const hands = useRaisedHands({ publish: publishPacket, selfId })
  const messaging = useRoomMessaging(roomRef, publishPacket)
  const board = useWhiteboard(options.inviteCode, options.role, publishPacket)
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

  const canShareScreen = options.role === 'host' || (!options.isChildren && options.allowStudentScreenshare)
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
    setTiles([])
  }, [])
  const attendance = options.attendance
    ?? ((kind: AttendanceKind) => roomApi.attendanceEvent(options.inviteCode, kind))
  const { link, error, connected, connecting } = useRoomConnection({
    inviteCode: options.inviteCode,
    url: options.url,
    token: options.token,
    isStudent: options.role !== 'host',
    roomRef,
    localMutePendingRef,
    context: {
      hands, messaging, board, permission, canUseCamera,
      onRoomEnded: options.onRoomEnded, onRemoved: options.onRemoved, attendance,
    },
    syncParticipants,
    watchAudio,
    reset,
  })

  const { toggleMic, toggleCamera, toggleScreenShare } = useLocalMediaControls({
    roomRef, localMutePendingRef, micOn, cameraOn, screenOn,
    canUnmuteMic, canUseCamera, canShareScreen, hostMuted,
    setMediaNotice: permission.setMediaNotice, syncParticipants, remember,
  })

  const notifyHostMute = (targetIdentity: string, muted: boolean) =>
    publishPacket({ type: 'host-mute', targetIdentity, muted }).catch(() => undefined)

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
    strokes: board.strokes, whiteboardOpen: board.whiteboardOpen,
    whiteboardHostActive: board.whiteboardHostActive, setWhiteboardOpen: board.setWhiteboardOpen,
    toggleWhiteboard: board.toggleWhiteboard, addStroke: board.addStroke, clearWhiteboard: board.clearWhiteboard,
    toggleMic, toggleCamera, toggleScreenShare, notifyHostMute, leaveRoom,
  }
}
