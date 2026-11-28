import { useCallback, useState, type RefObject } from 'react'
import type { Room } from 'livekit-client'
import type { RoomChatMessage, RoomDataPacket, RoomReaction } from './roomTypes'

const REACTION_MS = 3000
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

/** In-meeting chat and quick reactions. */
export function useRoomMessaging(roomRef: RefObject<Room | null>, publish: (packet: RoomDataPacket) => Promise<void>) {
  const [chat, setChat] = useState<RoomChatMessage[]>([])
  const [reactions, setReactions] = useState<RoomReaction[]>([])

  const addMessage = (message: RoomChatMessage) => setChat((prev) => [...prev.slice(-99), message])

  const showReaction = (reaction: RoomReaction) => {
    setReactions((prev) => [...prev.slice(-4), reaction])
    window.setTimeout(() => setReactions((prev) => prev.filter((item) => item.id !== reaction.id)), REACTION_MS)
  }

  /** Returns true when the packet was a message or a reaction. */
  const receive = useCallback((packet: RoomDataPacket, sender: string) => {
    if (packet.type === 'chat') {
      addMessage({ id: packet.id, senderIdentity: sender, senderName: packet.senderName, text: packet.text, sentAt: packet.sentAt })
    } else if (packet.type === 'reaction') {
      showReaction({ id: packet.id, senderName: packet.senderName, emoji: packet.emoji })
    } else {
      return false
    }
    return true
  }, [])

  const sendReaction = async (emoji: string) => {
    const room = roomRef.current
    if (!room) return
    const reaction = { id: newId(), senderName: room.localParticipant.name || 'أنا', emoji }
    showReaction(reaction)
    await publish({ type: 'reaction', ...reaction }).catch(() => undefined)
  }

  const sendChat = async (text: string) => {
    const clean = text.trim()
    const room = roomRef.current
    if (!clean || !room) return
    const message: RoomChatMessage = {
      id: newId(),
      senderIdentity: room.localParticipant.identity,
      senderName: room.localParticipant.name || 'أنا',
      text: clean,
      sentAt: new Date().toISOString(),
    }
    addMessage(message)
    await publish({ type: 'chat', id: message.id, senderName: message.senderName, text: message.text, sentAt: message.sentAt }).catch(() => undefined)
  }

  return { chat, reactions, receive, sendChat, sendReaction }
}
