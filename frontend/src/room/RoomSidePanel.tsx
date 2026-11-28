import { useState, type FormEvent } from 'react'
import { Send, X } from 'lucide-react'
import type { LiveParticipantTile, ModerationAction, RaisedHands, RoomChatMessage, RoomParticipantRecord, RoomRole } from './roomTypes'
import RoomParticipantsTab from './RoomParticipantsTab'
import RoomCountBadge from './RoomCountBadge'

type Props = {
  tab: 'participants' | 'chat'
  onTabChange: (tab: 'participants' | 'chat') => void
  onClose: () => void
  role: RoomRole
  onlyHostCanUnmute: boolean
  tiles: LiveParticipantTile[]
  dbParticipants: RoomParticipantRecord[]
  raisedHands: RaisedHands
  chat: RoomChatMessage[]
  unreadChat: number
  onSendChat: (text: string) => Promise<void>
  onModerate?: (action: ModerationAction, userId: string) => void
}

export default function RoomSidePanel({
  tab, onTabChange, onClose, role, onlyHostCanUnmute, tiles, dbParticipants, raisedHands, chat, unreadChat, onSendChat, onModerate,
}: Props) {
  const [draft, setDraft] = useState('')

  const submitChat = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    void onSendChat(draft)
    setDraft('')
  }

  return (
    <aside className="room-side-panel glass" aria-label={tab === 'participants' ? 'قائمة المشاركين' : 'المحادثة'}>
      <div className="room-side-tabs">
        <button type="button" className={tab === 'participants' ? 'active' : ''} onClick={() => onTabChange('participants')}>
          المشاركون ({tiles.length})
        </button>
        <button type="button" className={tab === 'chat' ? 'active' : ''} onClick={() => onTabChange('chat')}>
          المحادثة ({chat.length}) <RoomCountBadge count={unreadChat} label="رسائل جديدة" tone="chat" />
        </button>
        <button type="button" className="icon-button" aria-label="إغلاق اللوحة" onClick={onClose}><X size={16} /></button>
      </div>

      {tab === 'participants' ? (
        <RoomParticipantsTab
          role={role}
          onlyHostCanUnmute={onlyHostCanUnmute}
          tiles={tiles}
          dbParticipants={dbParticipants}
          raisedHands={raisedHands}
          onModerate={onModerate}
        />
      ) : (
        <div className="room-chat-wrap">
          <div className="room-chat-messages">
            {chat.length === 0 && <p className="muted-text">لا توجد رسائل بعد.</p>}
            {chat.map((msg) => (
              <div className="room-chat-item" key={msg.id}>
                <strong>{msg.senderName}</strong>
                <p>{msg.text}</p>
              </div>
            ))}
          </div>
          <form className="room-chat-form" onSubmit={submitChat}>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="اكتب رسالة…" maxLength={500} />
            <button type="submit" className="primary-button compact-button" aria-label="إرسال"><Send size={15} /></button>
          </form>
        </div>
      )}
    </aside>
  )
}
