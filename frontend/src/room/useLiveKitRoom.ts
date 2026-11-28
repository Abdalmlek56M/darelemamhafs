import { useCallback, useEffect, useRef, useState } from 'react'
import { ConnectionState, DisconnectReason, Room, RoomEvent, Track } from 'livekit-client'
import type { LiveParticipantTile, RoomDataPacket, RoomRole } from './roomTypes'
import { roomApi } from './roomApi'
import { buildTile, resolveDisconnectOutcome } from './roomHelpers'
import { isHostParticipant, isMicrophone, microphoneChange } from './roomPermissions'
import { useLocalMediaControls } from './useLocalMediaControls'
import { useAudioUnlock } from './useAudioUnlock'
import { useRaisedHands } from './useRaisedHands'
import { useRoomMessaging } from './useRoomMessaging'
import { useSpeakPermission } from './useSpeakPermission'
import { useWhiteboard } from './useWhiteboard'
import { saveRoomPrefs, type RoomPrefs } from './roomPrefs'
import { restoreLocalMedia } from './restoreLocalMedia'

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
  onRoomEnded: () => void
  onRemoved: () => void
}

export function useLiveKitRoom(options: Options) {
  const roomRef = useRef<Room | null>(null)
  const localMutePendingRef = useRef(false)

  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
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

  // The connection effect must not reconnect when a handler changes, so it reads them here.
  const latestRef = useRef({ options, hands, messaging, board, permission, canUseCamera })
  latestRef.current = { options, hands, messaging, board, permission, canUseCamera }

  useEffect(() => {
    if (!options.url || !options.token) return
    let active = true
    const room = new Room({ adaptiveStream: true, dynacast: true })
    roomRef.current = room
    const latest = () => latestRef.current
    const isStudent = options.role !== 'host'

    const refresh = () => { if (active) syncParticipants(room) }
    room.on(RoomEvent.ParticipantConnected, () => {
      refresh()
      latest().board.welcome()
      latest().hands.announceMine()
    })
    room.on(RoomEvent.ParticipantDisconnected, (p) => {
      refresh()
      latest().hands.forget(p.identity)
    })
    for (const event of [
      RoomEvent.TrackPublished, RoomEvent.TrackUnpublished, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
      RoomEvent.TrackSubscriptionPermissionChanged,
    ] as const) room.on(event, refresh)
    room.on(RoomEvent.TrackMuted, (pub, participant) => {
      if (!active) return
      if (participant.identity === room.localParticipant.identity && isMicrophone(pub.source)) {
        if (localMutePendingRef.current) localMutePendingRef.current = false
        else if (isStudent) latest().permission.revoke()
      }
      refresh()
    })
    const unwatchAudio = watchAudio(room)
    room.on(RoomEvent.ParticipantPermissionsChanged, (before, participant) => {
      if (!active || !isStudent || participant.identity !== room.localParticipant.identity) return
      const change = microphoneChange(before, participant.permissions)
      if (change === 'revoked') latest().permission.revoke()
      else if (change === 'granted') latest().permission.grant()
    })
    room.on(RoomEvent.DataReceived, (payload, participant) => {
      try {
        const packet = JSON.parse(new TextDecoder().decode(payload)) as RoomDataPacket
        const sender = participant?.identity ?? 'unknown'
        const { hands: handState, messaging: talk, board: wb, permission: speak } = latest()
        if (talk.receive(packet, sender) || wb.receive(packet, isHostParticipant(participant))) return
        if (packet.type === 'hand') {
          handState.receiveHand(sender, packet.raised, packet.ageMs)
        } else if (packet.type === 'host-mute' && isHostParticipant(participant)
          && packet.targetIdentity === room.localParticipant.identity) {
          if (packet.muted) speak.revoke()
          else speak.grant()
        }
      } catch { /* ignore malformed data packets */ }
    })
    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (!active) return
      setConnected(false)
      setMicOn(false)
      setCameraOn(false)
      setScreenOn(false)
      setTiles([])
      void roomApi.attendanceEvent(options.inviteCode, 'leave').catch(() => undefined)
      const outcome = resolveDisconnectOutcome(reason)
      if (outcome.kind === 'local') return
      void room.disconnect().catch(() => undefined)
      if (outcome.kind === 'ended') latest().options.onRoomEnded()
      else latest().options.onRemoved()
    })

    const connect = async () => {
      setConnecting(true)
      setError(null)
      try {
        await room.connect(options.url!, options.token!)
        if (!active) { await room.disconnect(); return }
        localMutePendingRef.current = true
        // Camera and microphone start off; only this device's own recent choice turns them back on.
        await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined)
        await room.localParticipant.setCameraEnabled(false).catch(() => undefined)
        localMutePendingRef.current = false
        await restoreLocalMedia(room.localParticipant, options.inviteCode, {
          mic: latest().permission.canUnmuteMic, camera: latest().canUseCamera,
        })
        if (!active) return
        setConnected(true)
        syncParticipants(room)
        latest().board.restore()
        await roomApi.attendanceEvent(options.inviteCode, 'join').catch(() => undefined)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'تعذر الاتصال بغرفة الاجتماع.')
      } finally {
        if (active) setConnecting(false)
      }
    }
    void connect()

    const heartbeat = window.setInterval(() => {
      if (room.state === ConnectionState.Connected) {
        void roomApi.attendanceEvent(options.inviteCode, 'heartbeat').catch(() => undefined)
      }
    }, 30000)

    return () => {
      active = false
      window.clearInterval(heartbeat)
      unwatchAudio()
      if (room.state === ConnectionState.Connected) {
        void roomApi.attendanceEvent(options.inviteCode, 'leave').catch(() => undefined)
      }
      void room.disconnect()
      roomRef.current = null
    }
  }, [options.inviteCode, options.url, options.token, options.role, publishPacket, syncParticipants, watchAudio])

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
      await roomApi.attendanceEvent(options.inviteCode, 'leave').catch(() => undefined)
      await room.disconnect()
    }
  }

  return {
    connected, connecting, error, tiles, audioBlocked, startAudio,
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
