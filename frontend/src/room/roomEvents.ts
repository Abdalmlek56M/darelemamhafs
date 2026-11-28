import { DisconnectReason, RoomEvent, type Room } from 'livekit-client'
import type { RoomDataPacket } from './roomTypes'
import { isGuestParticipant, isHostParticipant, isMicrophone, microphoneChange } from './roomPermissions'
import type { useRaisedHands } from './useRaisedHands'
import type { useRoomMessaging } from './useRoomMessaging'
import type { useSpeakPermission } from './useSpeakPermission'
import type { useWhiteboard } from './useWhiteboard'

/** The hooks the room's events talk to, read fresh on every event. */
export type RoomHandlers = {
  hands: ReturnType<typeof useRaisedHands>
  messaging: ReturnType<typeof useRoomMessaging>
  board: ReturnType<typeof useWhiteboard>
  permission: ReturnType<typeof useSpeakPermission>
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

/** Every change that can alter who is in the room or what they publish. */
const LIST_EVENTS = [
  RoomEvent.TrackPublished, RoomEvent.TrackUnpublished, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
  RoomEvent.TrackSubscriptionPermissionChanged, RoomEvent.ParticipantMetadataChanged,
  RoomEvent.ParticipantNameChanged, RoomEvent.Connected,
] as const

function receiveData(room: Room, latest: RoomHandlers, payload: Uint8Array, participant?: { identity: string; metadata?: string }) {
  try {
    const packet = JSON.parse(new TextDecoder().decode(payload)) as RoomDataPacket
    const sender = participant?.identity ?? 'unknown'
    const fromHost = isHostParticipant(participant)
    // Guests cannot change the whiteboard; they may only ask to be sent its drawing.
    if (packet.type.startsWith('wb-') && packet.type !== 'wb-sync-request' && isGuestParticipant(participant)) return
    if (latest.messaging.receive(packet, sender) || latest.board.receive(packet, fromHost)) return
    if (packet.type === 'hand') {
      latest.hands.receiveHand(sender, packet.raised, packet.ageMs)
    } else if (packet.type === 'host-mute' && fromHost && packet.targetIdentity === room.localParticipant.identity) {
      if (packet.muted) latest.permission.revoke()
      else latest.permission.grant()
    }
  } catch { /* ignore malformed data packets */ }
}

export function bindRoomEvents(room: Room, b: Binding) {
  const refresh = () => { if (b.isActive()) b.refresh() }
  for (const event of LIST_EVENTS) room.on(event, refresh)

  room.on(RoomEvent.ParticipantConnected, () => {
    refresh()
    b.latest().board.welcome()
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
  })
  room.on(RoomEvent.DataReceived, (payload, participant) => receiveData(room, b.latest(), payload, participant))

  const reconnecting = () => { if (b.isActive()) b.onReconnecting() }
  room.on(RoomEvent.Reconnecting, reconnecting)
  room.on(RoomEvent.SignalReconnecting, reconnecting)
  room.on(RoomEvent.Reconnected, () => {
    if (!b.isActive()) return
    b.onReconnected()
    refresh()
  })
  room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => { if (b.isActive()) b.onDisconnected(reason) })
}
