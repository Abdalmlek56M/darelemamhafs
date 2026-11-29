import { useEffect, useRef } from 'react'
import type { RoomChatMessage } from '../roomTypes'
import ChatComposer from './ChatComposer'
import '../room-chat.css'

type Props = {
  messages: RoomChatMessage[]
  isHost: boolean
  locked: boolean
  onSend: (text: string) => Promise<boolean | void>
  onCommand: (name: string) => void
}

export default function ChatPanel({ messages, isHost, locked, onSend, onCommand }: Props) {
  const list = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages.length])

  return (
    <div className="room-chat-wrap">
      <div className="room-chat-messages" ref={list}>
        {messages.length === 0 && <p className="muted-text">لا توجد رسائل بعد.</p>}
        {messages.map((message) => (message.system
          ? <p className="room-chat-system" key={message.id} role="status">{message.text}</p>
          : (
            <div className="room-chat-item" key={message.id}>
              <strong>{message.senderName}</strong>
              <p dir="auto">{message.text}</p>
            </div>
          )))}
      </div>
      <ChatComposer isHost={isHost} locked={locked} onSend={onSend} onCommand={onCommand} />
    </div>
  )
}
