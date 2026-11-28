import { useEffect, useRef, useState } from 'react'
import type { RoomChatMessage } from './roomTypes'

export const CHAT_TOAST_MS = 4000

/**
 * Counts messages that arrived while the chat was closed and offers the newest one as a toast.
 * Tracks the last seen message id because the chat list is trimmed to its newest entries.
 */
export function useChatUnread(chat: RoomChatMessage[], chatOpen: boolean) {
  const lastId = chat.at(-1)?.id ?? null
  const [seenId, setSeenId] = useState<string | null>(lastId)
  const [toast, setToast] = useState<RoomChatMessage | null>(null)
  const announcedRef = useRef<string | null>(lastId)

  useEffect(() => {
    if (chatOpen) {
      setSeenId(lastId)
      setToast(null)
      announcedRef.current = lastId
      return
    }
    const latest = chat.at(-1)
    if (latest && latest.id !== announcedRef.current) {
      announcedRef.current = latest.id
      setToast(latest)
    }
  }, [chat, chatOpen, lastId])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), CHAT_TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [toast])

  const unread = chatOpen ? 0 : chat.length - 1 - chat.findIndex((m) => m.id === seenId)
  return { unread, toast: chatOpen ? null : toast }
}
