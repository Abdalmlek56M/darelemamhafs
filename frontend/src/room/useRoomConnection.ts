import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { ConnectionState, DisconnectReason, Room } from 'livekit-client'
import type { AttendanceKind } from './roomGateway'
import { resolveDisconnectOutcome } from './roomHelpers'
import { bindRoomEvents, type RoomHandlers } from './roomEvents'
import { restoreLocalMedia } from './restoreLocalMedia'

export const HEARTBEAT_MS = 30000

/** Where this device stands with the live room. `lost` and `duplicate` need the user to act. */
export type RoomLink = 'connecting' | 'online' | 'reconnecting' | 'lost' | 'duplicate'

export type ConnectionContext = RoomHandlers & {
  canUseCamera: boolean
  onRoomEnded: () => void
  onRemoved: () => void
  attendance: (kind: AttendanceKind) => Promise<unknown>
}

type Params = {
  inviteCode: string
  url: string | null
  token: string | null
  isStudent: boolean
  roomRef: MutableRefObject<Room | null>
  localMutePendingRef: MutableRefObject<boolean>
  context: ConnectionContext
  syncParticipants: (room: Room) => void
  watchAudio: (room: Room) => () => void
  /** Empties the participant list and media state once the room is gone. */
  reset: () => void
}

/** Owns one LiveKit connection per token: connect, follow its state, report attendance. */
export function useRoomConnection(params: Params) {
  const { inviteCode, url, token, isStudent, syncParticipants, watchAudio } = params
  const [link, setLink] = useState<RoomLink>('connecting')
  const [error, setError] = useState<string | null>(null)
  // The connection effect must not reconnect when a handler changes, so it reads them here.
  const latestRef = useRef(params)
  latestRef.current = params

  useEffect(() => {
    if (!url || !token) return
    let active = true
    const { roomRef, localMutePendingRef } = latestRef.current
    const room = new Room({ adaptiveStream: true, dynacast: true })
    roomRef.current = room
    const context = () => latestRef.current.context
    const report = (kind: AttendanceKind) => context().attendance(kind).catch(() => undefined)

    bindRoomEvents(room, {
      isStudent,
      isActive: () => active,
      latest: context,
      localMutePendingRef,
      refresh: () => syncParticipants(room),
      onReconnecting: () => setLink('reconnecting'),
      onReconnected: () => setLink('online'),
      onDisconnected: (reason?: DisconnectReason) => {
        latestRef.current.reset()
        void report('leave')
        if (reason === DisconnectReason.CLIENT_INITIATED) return
        const outcome = resolveDisconnectOutcome(reason)
        setLink(outcome.kind === 'duplicate' ? 'duplicate' : 'lost')
        if (outcome.kind !== 'ended' && outcome.kind !== 'removed') return
        void room.disconnect().catch(() => undefined)
        if (outcome.kind === 'ended') context().onRoomEnded()
        else context().onRemoved()
      },
    })
    const unwatchAudio = watchAudio(room)

    /** Camera and microphone start off; only this device's own recent choice turns them back on. */
    const prepareMedia = async () => {
      localMutePendingRef.current = true
      await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined)
      await room.localParticipant.setCameraEnabled(false).catch(() => undefined)
      localMutePendingRef.current = false
      await restoreLocalMedia(room.localParticipant, inviteCode, {
        mic: context().permission.canUnmuteMic, camera: context().canUseCamera,
      })
      if (active && room.state === ConnectionState.Connected) syncParticipants(room)
    }

    const connect = async () => {
      setLink('connecting')
      setError(null)
      try {
        await room.connect(url, token)
        if (!active) { await room.disconnect(); return }
        // Show who is here at once: a device permission prompt below can stay open indefinitely.
        setLink('online')
        syncParticipants(room)
        context().board.restore()
        void report('join')
        await prepareMedia()
      } catch (err) {
        if (!active) return
        setLink('lost')
        setError(err instanceof Error ? err.message : 'تعذر الاتصال بغرفة الاجتماع.')
      }
    }
    void connect()

    const heartbeat = window.setInterval(() => {
      if (room.state === ConnectionState.Connected) void report('heartbeat')
    }, HEARTBEAT_MS)

    return () => {
      active = false
      window.clearInterval(heartbeat)
      unwatchAudio()
      if (room.state === ConnectionState.Connected) void report('leave')
      void room.disconnect()
      roomRef.current = null
    }
  }, [inviteCode, url, token, isStudent, syncParticipants, watchAudio])

  return { link, error, connected: link === 'online', connecting: link === 'connecting' }
}
