import type { ReactNode } from 'react'
import { Copy, MessageSquare, MonitorUp, PencilLine, Users, X } from 'lucide-react'
import type { LiveKitRoomInfo, RoomAccessPatch, RoomRole } from './roomTypes'
import RoomAccessSettings from './RoomAccessSettings'
import RoomHostSettings, { type HostSettings } from './RoomHostSettings'
import RoomRecordingControl from './RoomRecordingControl'
import type { RoomRecordingViewState } from './useRoomRecording'

const REACTIONS = ['👍', '❤️', '🤲', '👏']

type Props = {
  room: LiveKitRoomInfo
  role: RoomRole
  screenOn: boolean
  canShareScreen: boolean
  whiteboardOpen: boolean
  participantCount: number
  waitingBadge: ReactNode
  chatBadge: ReactNode
  copied: boolean
  onToggleScreenShare: () => void
  onToggleWhiteboard?: () => void
  onTogglePanel: (tab: 'participants' | 'chat') => void
  onClose: () => void
  onSendReaction: (emoji: string) => void
  onCopyInvite: () => void
  onUpdateAccess?: (patch: RoomAccessPatch) => void
  hostSettings?: HostSettings
  recording?: RoomRecordingViewState
}

/** The "More" sheet: secondary actions, reactions and the host's entry settings. */
export default function RoomMoreSheet({
  room, role, screenOn, canShareScreen, whiteboardOpen, participantCount, waitingBadge, chatBadge, copied,
  onToggleScreenShare, onToggleWhiteboard, onTogglePanel, onClose, onSendReaction, onCopyInvite, onUpdateAccess,
  hostSettings, recording,
}: Props) {
  const thenClose = (action: () => void) => () => { action(); onClose() }

  return (
    <div className="room-sheet-backdrop" onClick={onClose}>
      <div className="room-more-sheet glass" role="dialog" aria-label="المزيد من الأدوات" onClick={(e) => e.stopPropagation()}>
        <div className="room-sheet-head">
          <strong>أدوات إضافية</strong>
          <button type="button" className="icon-button" aria-label="إغلاق القائمة" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="room-more-grid">
          {canShareScreen && (
            <button type="button" className={screenOn ? 'primary-button' : 'secondary-button'} onClick={thenClose(onToggleScreenShare)}>
              <MonitorUp size={18} /> {screenOn ? 'إيقاف مشاركة الشاشة' : 'مشاركة الشاشة'}
            </button>
          )}
          {onToggleWhiteboard && (
            <button type="button" className={whiteboardOpen ? 'primary-button' : 'secondary-button'} onClick={thenClose(onToggleWhiteboard)}>
              <PencilLine size={18} /> {whiteboardOpen ? 'إخفاء السبورة' : 'فتح السبورة'}
            </button>
          )}
          <button type="button" className="secondary-button" onClick={thenClose(() => onTogglePanel('participants'))}>
            <Users size={18} /> المشاركون ({participantCount}) {waitingBadge}
          </button>
          <button type="button" className="secondary-button" onClick={thenClose(() => onTogglePanel('chat'))}>
            <MessageSquare size={18} /> المحادثة {chatBadge}
          </button>
          <button type="button" className="secondary-button" onClick={onCopyInvite}>
            <Copy size={18} /> {copied ? 'تم نسخ الرابط' : 'نسخ رابط الدعوة'}
          </button>
        </div>

        <div className="room-more-reactions" aria-label="تفاعلات سريعة">
          <span>تفاعل سريع:</span>
          <div className="room-reactions-bar">
            {REACTIONS.map((emoji) => (
              <button key={emoji} type="button" className="secondary-button room-reaction-btn" onClick={thenClose(() => onSendReaction(emoji))}>
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {recording && <RoomRecordingControl recording={recording} compact onActionDone={onClose} />}

        {role === 'host' && !room.isChildren && onUpdateAccess && (
          <RoomAccessSettings room={room} onUpdateAccess={onUpdateAccess} />
        )}
        {hostSettings && <RoomHostSettings {...hostSettings} />}
      </div>
    </div>
  )
}
