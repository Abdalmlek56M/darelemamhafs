import {
  Hand, MessageSquare, Mic, MicOff, MonitorUp, MoreHorizontal,
  PencilLine, Users, Video, VideoOff,
} from 'lucide-react'
import type { LiveKitRoomInfo, RoomAccessPatch, RoomRole } from './roomTypes'
import RoomCountBadge from './RoomCountBadge'
import RoomMoreSheet from './RoomMoreSheet'
import type { HostSettings } from './RoomHostSettings'
import RoomRecordingControl from './RoomRecordingControl'
import type { RoomRecordingViewState } from './useRoomRecording'
import { useLocale } from '../i18n'

type Props = {
  room: LiveKitRoomInfo
  role: RoomRole
  micOn: boolean
  cameraOn: boolean
  screenOn: boolean
  handRaised: boolean
  hostMuted: boolean
  canUnmuteMic: boolean
  canUseCamera: boolean
  canShareScreen: boolean
  whiteboardOpen: boolean
  whiteboardHostActive: boolean
  panelTab: 'participants' | 'chat' | null
  participantCount: number
  unreadChat: number
  waitingCount: number
  /** Hands the host has not answered yet. */
  handCount: number
  moreOpen: boolean
  copied: boolean
  onToggleMic: () => void
  onToggleCamera: () => void
  onToggleScreenShare: () => void
  onToggleHand: () => void
  onToggleWhiteboard?: () => void
  onTogglePanel: (tab: 'participants' | 'chat') => void
  onToggleMore: () => void
  onCloseMore: () => void
  onSendReaction: (emoji: string) => void
  onCopyInvite: () => void
  onUpdateAccess?: (patch: RoomAccessPatch) => void
  hostSettings?: HostSettings
  recording?: RoomRecordingViewState
}

export default function RoomControlsBar({
  room, role, micOn, cameraOn, screenOn, handRaised, hostMuted,
  canUnmuteMic, canUseCamera, canShareScreen,
  whiteboardOpen, whiteboardHostActive, panelTab, participantCount, unreadChat, waitingCount, handCount,
  moreOpen, copied,
  onToggleMic, onToggleCamera, onToggleScreenShare, onToggleHand,
  onToggleWhiteboard, onTogglePanel, onToggleMore, onCloseMore,
  onSendReaction, onCopyInvite, onUpdateAccess, hostSettings, recording,
}: Props) {
  const { tr } = useLocale()
  const waitingBadge = <RoomCountBadge count={waitingCount} label={tr('في غرفة الانتظار', 'In waiting room')} tone="waiting" />
  const chatBadge = <RoomCountBadge count={unreadChat} label={tr('رسائل جديدة', 'New messages')} tone="chat" />
  const handBadge = <RoomCountBadge count={handCount} label={tr('أيدٍ مرفوعة', 'Raised hands')} tone="hand" />
  const peopleBadges = <>{waitingBadge}{handBadge}</>

  return (
    <>
      <footer className="room-controls" aria-label={tr('أدوات التحكم', 'Meeting controls')}>
        <button
          type="button"
          className={`room-ctrl-btn ${micOn ? 'primary-button' : `secondary-button${hostMuted ? ' room-mic-muted-host' : ''}`}`}
          disabled={!micOn && !canUnmuteMic}
          aria-pressed={micOn}
          data-muted-by-host={hostMuted ? 'true' : 'false'}
          data-tour="room.mic"
          title={hostMuted ? tr('المضيف كتم صوتك', 'Muted by host') : !canUnmuteMic ? tr('فقط المضيف يمكنه السماح بالصوت', 'Only the host can enable audio') : micOn ? tr('كتم الميكروفون', 'Mute microphone') : tr('فتح الميكروفون', 'Unmute microphone')}
          onClick={onToggleMic}
        >
          {micOn ? <Mic size={18} /> : <MicOff size={18} />}
          <span>{micOn ? tr('كتم', 'Mute') : hostMuted ? tr('الميكروفون (مكتوم)', 'Mic (Muted)') : tr('الميكروفون', 'Mic')}</span>
        </button>

        <button
          type="button"
          className={`room-ctrl-btn ${cameraOn ? 'primary-button' : 'secondary-button'}`}
          data-tour="room.camera"
          disabled={!cameraOn && !canUseCamera}
          aria-pressed={cameraOn}
          onClick={onToggleCamera}
        >
          {cameraOn ? <Video size={18} /> : <VideoOff size={18} />}
          <span>{cameraOn ? tr('إيقاف الكاميرا', 'Stop Video') : tr('الكاميرا', 'Camera')}</span>
        </button>

        {canShareScreen && (
          <button
            type="button"
            className={`room-ctrl-btn room-desktop-only ${screenOn ? 'primary-button' : 'secondary-button'}`}
            aria-pressed={screenOn}
            onClick={onToggleScreenShare}
          >
            <MonitorUp size={18} />
            <span>{screenOn ? tr('إيقاف الشاشة', 'Stop Share') : tr('مشاركة الشاشة', 'Share Screen')}</span>
          </button>
        )}

        <button
          type="button"
          className={`room-ctrl-btn ${handRaised ? 'primary-button' : 'secondary-button'}`}
          data-tour="room.hand"
          aria-pressed={handRaised}
          onClick={onToggleHand}
        >
          <Hand size={18} />
          <span>{handRaised ? tr('خفض اليد', 'Lower Hand') : tr('رفع اليد', 'Raise Hand')}</span>
        </button>

        {onToggleWhiteboard && (
          <button
            type="button"
            className={`room-ctrl-btn room-desktop-only ${whiteboardOpen ? 'primary-button' : 'secondary-button'}`}
            aria-pressed={whiteboardOpen}
            onClick={onToggleWhiteboard}
          >
            <PencilLine size={18} />
            <span>{tr('السبورة', 'Whiteboard')}</span>
          </button>
        )}

        <button
          type="button"
          data-tour="room.people"
          className={`room-ctrl-btn room-desktop-only ${panelTab === 'participants' ? 'primary-button' : 'secondary-button'}`}
          onClick={() => onTogglePanel('participants')}
        >
          <Users size={18} />
          <span>{tr(`المشاركون (${participantCount})`, `People (${participantCount})`)}</span>
          {peopleBadges}
        </button>

        <button
          type="button"
          className={`room-ctrl-btn ${panelTab === 'chat' ? 'primary-button' : 'secondary-button'}`}
          data-tour="room.chat"
          aria-pressed={panelTab === 'chat'}
          onClick={() => onTogglePanel('chat')}
        >
          <MessageSquare size={18} />
          <span>{tr('المحادثة', 'Chat')}</span>
          {chatBadge}
        </button>

        {recording && <RoomRecordingControl recording={recording} />}

        <button
          type="button"
          className={`room-ctrl-btn ${moreOpen ? 'primary-button' : 'secondary-button'}`}
          data-tour="room.more"
          aria-expanded={moreOpen}
          onClick={onToggleMore}
        >
          <MoreHorizontal size={18} />
          <span>{tr('المزيد', 'More')}</span>
          {whiteboardHostActive && !whiteboardOpen && <span className="room-dot-badge" aria-hidden="true" />}
          <span className="room-more-badges room-mobile-only">{peopleBadges}</span>
        </button>
      </footer>

      {moreOpen && (
        <RoomMoreSheet
          room={room}
          role={role}
          screenOn={screenOn}
          canShareScreen={canShareScreen}
          whiteboardOpen={whiteboardOpen}
          participantCount={participantCount}
          waitingBadge={peopleBadges}
          chatBadge={chatBadge}
          copied={copied}
          onToggleScreenShare={onToggleScreenShare}
          onToggleWhiteboard={onToggleWhiteboard}
          onTogglePanel={onTogglePanel}
          onClose={onCloseMore}
          onSendReaction={onSendReaction}
          onCopyInvite={onCopyInvite}
          onUpdateAccess={onUpdateAccess}
          hostSettings={hostSettings}
          recording={recording}
        />
      )}
    </>
  )
}
