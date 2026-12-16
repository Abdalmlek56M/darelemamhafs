import { useEffect, useRef, type ReactNode } from 'react'
import { Copy, MessageSquare, MonitorUp, PencilLine, Users, X } from 'lucide-react'
import type { LiveKitRoomInfo, RoomAccessPatch, RoomRole } from './roomTypes'
import RoomAccessSettings from './RoomAccessSettings'
import RoomHostSettings, { type HostSettings } from './RoomHostSettings'
import RoomRecordingControl from './RoomRecordingControl'
import type { RoomRecordingViewState } from './useRoomRecording'
import { useLocale } from '../i18n'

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
  const { tr } = useLocale()
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeButton.current?.focus()
    const trigger = document.querySelector<HTMLButtonElement>('[data-tour="room.more"]')
    return () => trigger?.focus()
  }, [])
  const thenClose = (action: () => void) => () => { action(); onClose() }

  return (
    <div className="room-sheet-backdrop" onClick={onClose}>
      <div className="room-more-sheet glass" role="dialog"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.currentTarget.querySelector('[role="alertdialog"]')) onClose()
        }}
        aria-label={tr('المزيد من الأدوات', 'More tools')} onClick={(e) => e.stopPropagation()}>
        <div className="room-sheet-head">
          <strong>{tr('أدوات إضافية', 'More Tools')}</strong>
          <button type="button" ref={closeButton} className="icon-button" aria-label={tr('إغلاق القائمة', 'Close menu')} onClick={onClose}><X size={18} /></button>
        </div>

        <div className="room-more-grid">
          {canShareScreen && (
            <button type="button" className={`room-mobile-only ${screenOn ? 'primary-button' : 'secondary-button'}`} onClick={thenClose(onToggleScreenShare)}>
              <MonitorUp size={18} /> {screenOn ? tr('إيقاف مشاركة الشاشة', 'Stop Sharing Screen') : tr('مشاركة الشاشة', 'Share Screen')}
            </button>
          )}
          {onToggleWhiteboard && (
            <button type="button" className={`room-mobile-only ${whiteboardOpen ? 'primary-button' : 'secondary-button'}`} onClick={thenClose(onToggleWhiteboard)}>
              <PencilLine size={18} /> {whiteboardOpen ? tr('إخفاء السبورة', 'Hide Whiteboard') : tr('فتح السبورة', 'Open Whiteboard')}
            </button>
          )}
          <button type="button" className="secondary-button room-mobile-only" onClick={thenClose(() => onTogglePanel('participants'))}>
            <Users size={18} /> {tr(`المشاركون (${participantCount})`, `People (${participantCount})`)} {waitingBadge}
          </button>
          <button type="button" className="secondary-button room-mobile-only" onClick={thenClose(() => onTogglePanel('chat'))}>
            <MessageSquare size={18} /> {tr('المحادثة', 'Chat')} {chatBadge}
          </button>
          <button type="button" className="secondary-button" onClick={onCopyInvite}>
            <Copy size={18} /> {copied ? tr('تم نسخ الرابط', 'Link Copied') : tr('نسخ رابط الدعوة', 'Copy Invite Link')}
          </button>
        </div>

        <div className="room-more-reactions" aria-label={tr('تفاعلات سريعة', 'Quick reactions')}>
          <span>{tr('تفاعل سريع:', 'Quick reaction:')}</span>
          <div className="room-reactions-bar">
            {REACTIONS.map((emoji) => (
              <button key={emoji} type="button" className="secondary-button room-reaction-btn" onClick={thenClose(() => onSendReaction(emoji))}>
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {recording && (
          <div className="room-mobile-only">
            <RoomRecordingControl recording={recording} compact onActionDone={onClose} />
          </div>
        )}

        {role === 'host' && !room.isChildren && onUpdateAccess && (
          <RoomAccessSettings room={room} onUpdateAccess={onUpdateAccess} />
        )}
        {hostSettings && <RoomHostSettings {...hostSettings} />}
      </div>
    </div>
  )
}
