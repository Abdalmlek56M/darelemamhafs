import { useEffect, useState } from 'react'
import {
  Volume2,
} from 'lucide-react'
import type {
  LiveKitRoomInfo, LiveParticipantTile, ModerationAction, RoomAccessPatch,
  RaisedHands, RoomChatMessage, RoomParticipantRecord, RoomReaction, RoomRole,
} from './roomTypes'
import RoomSidePanel from './RoomSidePanel'
import RoomStage from './RoomStage'
import RoomAudio from './RoomAudio'
import { useRoomStage } from './useRoomStage'
import { readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import RoomControlsBar from './RoomControlsBar'
import RoomTopBar from './RoomTopBar'
import { roomAppGuards } from './roomAppGuards'
import RoomWaitingBanner from './RoomWaitingBanner'
import { useChatUnread } from './useChatUnread'
import { raisedHandQueue, waitingParticipants } from './roomHelpers'
import RoomHandBanner from './RoomHandBanner'
import RoomConnectionBanner from './RoomConnectionBanner'
import type { RoomLink } from './useRoomConnection'
import './room.css'
import './room-alerts.css'
import './room-app.css'

type Props = {
  room: LiveKitRoomInfo
  role: RoomRole
  tiles: LiveParticipantTile[]
  dbParticipants: RoomParticipantRecord[]
  micOn: boolean
  cameraOn: boolean
  screenOn: boolean
  handRaised: boolean
  canUnmuteMic: boolean
  canUseCamera: boolean
  canShareScreen: boolean
  raisedHands: RaisedHands
  chat: RoomChatMessage[]
  reactions: RoomReaction[]
  onToggleMic: () => void
  onToggleCamera: () => void
  onToggleScreenShare: () => void
  onToggleHand: () => void
  onSendReaction: (emoji: string) => void
  onSendChat: (text: string) => Promise<void>
  onLeave: () => void
  onEndRoom?: () => void
  onModerate?: (action: ModerationAction, userId: string) => void
  onUpdateAccess?: (patch: RoomAccessPatch) => void
  whiteboardOpen?: boolean
  whiteboardHostActive?: boolean
  onToggleWhiteboard?: () => void
  whiteboardSlot?: React.ReactNode
  hostMuted?: boolean
  notice?: string | null
  audioBlocked?: boolean
  onStartAudio?: () => void
  link?: RoomLink
  onRejoin?: () => void
}

export default function MeetingRoomView({
  room, role, tiles, dbParticipants, micOn, cameraOn, screenOn, handRaised,
  canUnmuteMic, canUseCamera, canShareScreen, raisedHands, chat, reactions,
  onToggleMic, onToggleCamera, onToggleScreenShare, onToggleHand,
  onSendReaction, onSendChat, onLeave, onEndRoom, onModerate, onUpdateAccess,
  whiteboardOpen = false, whiteboardHostActive = false, onToggleWhiteboard, whiteboardSlot,
  hostMuted = false, notice = null, audioBlocked = false, onStartAudio,
  link = 'online', onRejoin = () => undefined,
}: Props) {
  const [panelTab, setPanelTab] = useState(() => readRoomPrefs(room.inviteCode).panelTab)
  useEffect(() => { saveRoomPrefs(room.inviteCode, { panelTab }) }, [room.inviteCode, panelTab])
  const [moreOpen, setMoreOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const waiting = role === 'host' ? waitingParticipants(dbParticipants) : []
  const askingToSpeak = role === 'host' ? raisedHandQueue(tiles, raisedHands).filter((t) => !t.isLocal && !t.isHost) : []
  const chatUnread = useChatUnread(chat, panelTab === 'chat')
  const stage = useRoomStage(tiles, whiteboardOpen, room.inviteCode)

  const copyInvite = () => {
    const url = `${window.location.origin}/room/${room.inviteCode}`
    void navigator.clipboard?.writeText(url)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="room-shell" {...roomAppGuards}>
      <RoomTopBar room={room} onLeave={onLeave} onEndRoom={role === 'host' ? onEndRoom : undefined} />

      <RoomConnectionBanner link={link} onRejoin={onRejoin} />

      {audioBlocked && onStartAudio && (
        <div className="room-audio-banner" role="alert">
          <span>المتصفح منع تشغيل الصوت تلقائيًا.</span>
          <button type="button" className="primary-button compact-button" onClick={onStartAudio}>
            <Volume2 size={15} /> اضغط لتفعيل الصوت
          </button>
        </div>
      )}

      {onModerate && (
        <RoomWaitingBanner waiting={waiting} onModerate={onModerate} onShowAll={() => setPanelTab('participants')} />
      )}

      {onModerate && (
        <RoomHandBanner raised={askingToSpeak} onAllow={(userId) => onModerate('unmute', userId)} onShowAll={() => setPanelTab('participants')} />
      )}

      {chatUnread.toast && (
        <button type="button" className="room-chat-toast" aria-live="polite" onClick={() => { setMoreOpen(false); setPanelTab('chat') }}>
          <strong>{chatUnread.toast.senderName}:</strong>
          <span>{chatUnread.toast.text}</span>
        </button>
      )}

      {(hostMuted || notice) && (
        <div className="room-notice-banner" role="status" aria-live="polite">
          {notice ?? 'المعلمة كتمت صوتك'}
        </div>
      )}

      {whiteboardHostActive && !whiteboardOpen && onToggleWhiteboard && (
        <div className="room-wb-prompt" role="status">
          <span>السبورة المشتركة مفتوحة الآن</span>
          <button type="button" className="primary-button compact-button" onClick={onToggleWhiteboard}>
            فتح السبورة
          </button>
        </div>
      )}

      {reactions.length > 0 && (
        <div className="room-reaction-toast-row" aria-live="polite">
          {reactions.map((r) => (
            <span className="room-reaction-pill" key={r.id}>{r.emoji} {r.senderName}</span>
          ))}
        </div>
      )}

      <RoomAudio tiles={tiles} />

      <div className="room-body">
        <RoomStage
          stage={stage}
          tiles={tiles}
          raisedHands={raisedHands}
          boardOpen={whiteboardOpen}
          whiteboardSlot={whiteboardSlot}
        />

        {panelTab && (
          <>
            <div className="room-side-overlay" onClick={() => setPanelTab(null)} aria-hidden="true" />
            <RoomSidePanel
              tab={panelTab}
              onTabChange={setPanelTab}
              onClose={() => setPanelTab(null)}
              role={role}
              onlyHostCanUnmute={room.onlyHostCanUnmute}
              tiles={tiles}
              dbParticipants={dbParticipants}
              raisedHands={raisedHands}
              chat={chat}
              unreadChat={chatUnread.unread}
              onSendChat={onSendChat}
              onModerate={onModerate}
            />
          </>
        )}
      </div>

      <RoomControlsBar
        room={room}
        role={role}
        micOn={micOn}
        cameraOn={cameraOn}
        screenOn={screenOn}
        handRaised={handRaised}
        hostMuted={hostMuted}
        canUnmuteMic={canUnmuteMic}
        canUseCamera={canUseCamera}
        canShareScreen={canShareScreen}
        whiteboardOpen={whiteboardOpen}
        whiteboardHostActive={whiteboardHostActive}
        panelTab={panelTab}
        participantCount={tiles.length}
        unreadChat={chatUnread.unread}
        waitingCount={waiting.length}
        handCount={askingToSpeak.length}
        moreOpen={moreOpen}
        copied={copied}
        onToggleMic={onToggleMic}
        onToggleCamera={onToggleCamera}
        onToggleScreenShare={onToggleScreenShare}
        onToggleHand={onToggleHand}
        onToggleWhiteboard={onToggleWhiteboard}
        onTogglePanel={(tab) => setPanelTab((cur) => (cur === tab ? null : tab))}
        onToggleMore={() => setMoreOpen((v) => !v)}
        onCloseMore={() => setMoreOpen(false)}
        onSendReaction={onSendReaction}
        onCopyInvite={copyInvite}
        onUpdateAccess={onUpdateAccess}
      />
    </div>
  )
}
