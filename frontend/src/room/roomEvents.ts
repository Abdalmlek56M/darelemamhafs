import { DisconnectReason, RoomEvent, type Room } from 'livekit-client'
import type { RoomDataPacket, ServerMessage } from './roomTypes'
import { allowsScreenShare, isHostParticipant, isMicrophone, microphoneChange } from './roomPermissions'
import type { useRaisedHands } from './useRaisedHands'
import type { useRoomMessaging } from './useRoomMessaging'
import type { useSpeakPermission } from './useSpeakPermission'
import type { Board } from './board/useBoard'
import type { RoomStateHandle } from './live/useRoomState'

/** The hooks the room's events talk to, read fresh on every event. */
export type RoomHandlers = {
  hands: ReturnType<typeof useRaisedHands>
  messaging: ReturnType<typeof useRoomMessaging>
  board: Pick<Board, 'receive' | 'receiveLive' | 'sync'>
  shared: Pick<RoomStateHandle, 'acceptMetadata' | 'refresh'>
  permission: ReturnType<typeof useSpeakPermission>
  onScreenSharePermission?: (allowed: boolean) => void
  onRoomAccessSync?: (allowStudentScreenshare: boolean) => void
  onRecordingEvent?: (msg: { mode: 'none' | 'voice' | 'voice_screen'; paused?: boolean; action?: string }) => void
}

type Binding = {
  isStudent: boolean
  isActive: () => boolean
  latest: () => RoomHandlers
  /** Set while this app itself is muting, so it is not mistaken for the host. */
  localMutePendingRef: { current: boolean }
  /** Re-reads the participant list and my own media state. */
  refresh: () => void
  onReconnecting: () => void
  onReconnected: () => void
  onDisconnected: (reason?: DisconnectReason) => void
}

/** Every change that can alter who is in the room, what they publish or who is speaking. */
const LIST_EVENTS = [
  RoomEvent.TrackPublished, RoomEvent.TrackUnpublished, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
  RoomEvent.TrackSubscriptionPermissionChanged, RoomEvent.ParticipantMetadataChanged,
  RoomEvent.ParticipantNameChanged, RoomEvent.Connected, RoomEvent.ActiveSpeakersChanged,
] as const

type Sender = { identity: string; name?: string; metadata?: string }

function receiveData(room: Room, latest: RoomHandlers, payload: Uint8Array, participant?: Sender) {
  try {
    const packet = JSON.parse(new TextDecoder().decode(payload)) as RoomDataPacket | ServerMessage
    // LiveKit names the sender of every participant's packet; only the server's have none.
    if (!participant) {
      if (packet.type === 'board') latest.board.receive(packet)
      else if (packet.type === 'recording') latest.onRecordingEvent?.(packet)
      else latest.messaging.receiveServer(packet as ServerMessage)
      return
    }
    const peer = packet as RoomDataPacket
    if (peer.type === 'wb-live' || peer.type === 'wb-live-end' || peer.type === 'wb-laser') {
      latest.board.receiveLive(peer, participant)
    } else if (peer.type === 'hand') {
      const age = Number.isFinite(peer.ageMs) ? peer.ageMs : 0
      latest.hands.receiveHand(participant.identity, peer.raised === true, age)
    } else if (peer.type === 'host-mute') {
      if (!isHostParticipant(participant) || peer.targetIdentity !== room.localParticipant.identity) return
      if (peer.muted) latest.permission.revoke()
      else latest.permission.grant()
    } else if (peer.type === 'room-access') {
      if (!isHostParticipant(participant)) return
      latest.onRoomAccessSync?.(Boolean(peer.allowStudentScreenshare))
    } else {
      latest.messaging.receive(peer, participant.name || 'مشارك')
    }
  } catch { /* ignore malformed data packets */ }
}

export function bindRoomEvents(room: Room, b: Binding) {
  const refresh = () => { if (b.isActive()) b.refresh() }
  for (const event of LIST_EVENTS) room.on(event, refresh)

  room.on(RoomEvent.ParticipantConnected, () => {
    refresh()
    b.latest().hands.announceMine()
  })
  room.on(RoomEvent.ParticipantDisconnected, (p) => {
    refresh()
    b.latest().hands.forget(p.identity)
  })
  room.on(RoomEvent.TrackMuted, (pub, participant) => {
    if (!b.isActive()) return
    if (participant.identity === room.localParticipant.identity && isMicrophone(pub.source)) {
      if (b.localMutePendingRef.current) b.localMutePendingRef.current = false
      else if (b.isStudent) b.latest().permission.revoke()
    }
    refresh()
  })
  room.on(RoomEvent.ParticipantPermissionsChanged, (before, participant) => {
    if (!b.isActive() || !b.isStudent || participant.identity !== room.localParticipant.identity) return
    const change = microphoneChange(before, participant.permissions)
    if (change === 'revoked') b.latest().permission.revoke()
    else if (change === 'granted') b.latest().permission.grant()
    if (participant.permissions) {
      b.latest().onScreenSharePermission?.(allowsScreenShare(participant.permissions))
    }
  })
  room.on(RoomEvent.DataReceived, (payload, participant) => { if (b.isActive()) receiveData(room, b.latest(), payload, participant) })
  room.on(RoomEvent.RoomMetadataChanged, (metadata: string) => { if (b.isActive()) b.latest().shared.acceptMetadata(metadata) })

  const reconnecting = () => { if (b.isActive()) b.onReconnecting() }
  room.on(RoomEvent.Reconnecting, reconnecting)
  room.on(RoomEvent.SignalReconnecting, reconnecting)
  room.on(RoomEvent.Reconnected, () => {
    if (!b.isActive()) return
    b.onReconnected()
    refresh()
    // Whatever was announced while the connection was down is read again.
    void b.latest().shared.refresh()
    void b.latest().board.sync()
  })
  room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => { if (b.isActive()) b.onDisconnected(reason) })
}
