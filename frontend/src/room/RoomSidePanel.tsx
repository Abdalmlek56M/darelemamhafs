import { X } from 'lucide-react'
import type { ComponentProps } from 'react'
import RoomParticipantsTab from './RoomParticipantsTab'
import RoomCountBadge from './RoomCountBadge'
import ChatPanel from './chat/ChatPanel'

type Props = {
  tab: 'participants' | 'chat'
  onTabChange: (tab: 'participants' | 'chat') => void
  onClose: () => void
  unreadChat: number
  participants: ComponentProps<typeof RoomParticipantsTab>
  chat: ComponentProps<typeof ChatPanel>
}

export default function RoomSidePanel({ tab, onTabChange, onClose, unreadChat, participants, chat }: Props) {
  return (
    <aside className="room-side-panel glass" aria-label={tab === 'participants' ? 'قائمة المشاركين' : 'المحادثة'}>
      <div className="room-side-tabs">
        <button type="button" className={tab === 'participants' ? 'active' : ''} onClick={() => onTabChange('participants')}>
          المشاركون ({participants.tiles.length})
        </button>
        <button type="button" className={tab === 'chat' ? 'active' : ''} onClick={() => onTabChange('chat')}>
          المحادثة ({chat.messages.filter((m) => !m.system).length}) <RoomCountBadge count={unreadChat} label="رسائل جديدة" tone="chat" />
        </button>
        <button type="button" className="icon-button" aria-label="إغلاق اللوحة" onClick={onClose}><X size={16} /></button>
      </div>

      {tab === 'participants' ? <RoomParticipantsTab {...participants} /> : <ChatPanel {...chat} />}
    </aside>
  )
}
