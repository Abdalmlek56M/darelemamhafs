import { useCallback, useState, type RefObject } from 'react'
import type { Room } from 'livekit-client'
import type { LiveApi } from './live/liveApi'
import { isText } from './board/shapeCheck'
import type { RoomChatMessage, RoomDataPacket, RoomReaction, ServerMessage } from './roomTypes'

const REACTION_MS = 3000
const KEPT_MESSAGES = 100
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

/**
 * Chat goes through the server (which can close it) and quick reactions go straight to the
 * others. A message I send appears at once and is taken back if the server refuses it.
 */
export function useRoomMessaging(
  roomRef: RefObject<Room | null>,
  publish: (packet: RoomDataPacket) => Promise<void>,
  api: LiveApi,
  onError: (message: string) => void,
) {
  const [chat, setChat] = useState<RoomChatMessage[]>([])
  const [reactions, setReactions] = useState<RoomReaction[]>([])

  const addMessage = useCallback((message: RoomChatMessage) => setChat((prev) =>
    (prev.some((m) => m.id === message.id) ? prev : [...prev.slice(1 - KEPT_MESSAGES), message])), [])

  const showReaction = (reaction: RoomReaction) => {
    setReactions((prev) => [...prev.slice(-4), reaction])
    window.setTimeout(() => setReactions((prev) => prev.filter((item) => item.id !== reaction.id)), REACTION_MS)
  }

  /** From another participant. Returns true when the packet was a reaction. */
  const receive = useCallback((packet: RoomDataPacket, senderName: string) => {
    if (packet.type !== 'reaction' || !isText(packet.id, 64) || !isText(packet.emoji, 8)) return false
    // Named by the room, not by the packet, so nobody reacts under another name.
    showReaction({ id: packet.id, senderName, emoji: packet.emoji })
    return true
  }, [])

  /** From the server. */
  const receiveServer = useCallback((message: ServerMessage) => {
    if (message.type === 'chat') {
      addMessage({
        id: message.id, senderIdentity: message.senderIdentity, senderName: message.senderName,
        text: message.text, sentAt: message.sentAt,
      })
      return true
    }
    if (message.type !== 'chat-cleared') return false
    setChat([{
      id: `cleared-${message.at}`, senderIdentity: '', senderName: '', system: true,
      text: `مسح ${message.by} المحادثة`, sentAt: message.at,
    }])
    return true
  }, [addMessage])

  const sendReaction = async (emoji: string) => {
    const room = roomRef.current
    if (!room) return
    const reaction = { id: newId(), senderName: room.localParticipant.name || 'أنا', emoji }
    showReaction(reaction)
    await publish({ type: 'reaction', ...reaction }).catch(() => undefined)
  }

  /** Resolves to false when the message was not delivered, so the text can be kept. */
  const sendChat = async (text: string): Promise<boolean> => {
    const clean = text.trim()
    const room = roomRef.current
    if (!clean || !room) return false
    const id = newId()
    addMessage({
      id, senderIdentity: room.localParticipant.identity, senderName: room.localParticipant.name || 'أنا',
      text: clean, sentAt: new Date().toISOString(),
    })
    try {
      await api.sendChat(id, clean)
      return true
    } catch (error) {
      setChat((prev) => prev.filter((message) => message.id !== id))
      onError(error instanceof Error ? error.message : 'تعذر إرسال الرسالة.')
      return false
    }
  }

  const runCommand = async (name: string) => {
    await api.runCommand(name).catch((error: unknown) =>
      onError(error instanceof Error ? error.message : 'تعذر تنفيذ الأمر.'))
  }

  return { chat, reactions, receive, receiveServer, sendChat, sendReaction, runCommand }
}
