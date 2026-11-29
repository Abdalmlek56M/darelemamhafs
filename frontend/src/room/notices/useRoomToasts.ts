import { useEffect, useRef } from 'react'
import type { RoomChatMessage, RoomReaction } from '../roomTypes'
import { useToasts } from './useToasts'

type Sources = {
  chat: RoomChatMessage[]
  chatOpen: boolean
  openChat: () => void
  reactions: RoomReaction[]
  chatLocked: boolean
  isHost: boolean
  /** A refusal or failure to report. */
  problem?: { text: string; at: number } | null
}

/** Turns what happens in the room into stacked notices. */
export function useRoomToasts({ chat, chatOpen, openChat, reactions, chatLocked, isHost, problem }: Sources) {
  const toasts = useToasts()
  const { push, removeTone } = toasts
  const seenChat = useRef(chat.at(-1)?.id)
  const seenReactions = useRef(new Set(reactions.map((r) => r.id)))
  const wasLocked = useRef(chatLocked)

  useEffect(() => {
    const latest = chat.at(-1)
    if (!latest || latest.id === seenChat.current) return
    seenChat.current = latest.id
    if (chatOpen) return
    if (latest.system) push({ key: 'chat-system', text: latest.text, tone: 'info' })
    else push({ key: `chat:${latest.senderIdentity}`, text: `${latest.senderName}: ${latest.text}`, tone: 'chat', onOpen: openChat })
  }, [chat, chatOpen, openChat, push])

  useEffect(() => {
    if (chatOpen) removeTone('chat')
  }, [chatOpen, removeTone])

  useEffect(() => {
    for (const reaction of reactions) {
      if (seenReactions.current.has(reaction.id)) continue
      seenReactions.current.add(reaction.id)
      push({ key: `reaction:${reaction.emoji}:${reaction.senderName}`, text: `${reaction.emoji} ${reaction.senderName}`, tone: 'info' })
    }
  }, [reactions, push])

  useEffect(() => {
    if (chatLocked === wasLocked.current) return
    wasLocked.current = chatLocked
    if (!isHost) push({ key: 'chat-lock', text: chatLocked ? 'المضيف أغلق المحادثة' : 'المضيف فتح المحادثة', tone: 'info' })
  }, [chatLocked, isHost, push])

  useEffect(() => {
    if (problem) push({ key: `problem:${problem.text}`, text: problem.text, tone: 'warning' })
  }, [problem, push])

  return toasts
}
