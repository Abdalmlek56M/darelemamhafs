import { useEffect, useState } from 'react'
import type { RoomChatMessage } from './roomTypes'

/**
 * Counts messages that arrived while the chat was closed. Tracks the last seen message id
 * because the chat list is trimmed to its newest entries.
 */
export function useChatUnread(chat: RoomChatMessage[], chatOpen: boolean) {
  const lastId = chat.at(-1)?.id ?? null
  const [seenId, setSeenId] = useState<string | null>(lastId)

  useEffect(() => {
    if (chatOpen) setSeenId(lastId)
  }, [chatOpen, lastId])

  return { unread: chatOpen ? 0 : chat.length - 1 - chat.findIndex((m) => m.id === seenId) }
}
