import { useEffect, useState, type ReactNode } from 'react'
import type {
  LiveKitRoomInfo, LiveParticipantTile, ModerationAction, RoomAccessPatch,
  RaisedHands, RoomChatMessage, RoomParticipantRecord, RoomReaction, RoomRole,
} from './roomTypes'
import { INITIAL_ROOM_STATE, type RoomState, type RoomStateChange } from './live/roomState'
import RoomSidePanel from './RoomSidePanel'
import RoomStage from './RoomStage'
import RoomAudio from './RoomAudio'
import { useRoomStage } from './useRoomStage'
import { readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import RoomControlsBar from './RoomControlsBar'
import RoomTopBar from './RoomTopBar'
import RoomBanners from './RoomBanners'
import { roomAppGuards } from './roomAppGuards'
import RoomWaitingBanner from './RoomWaitingBanner'
import { useChatUnread } from './useChatUnread'
import { raisedHandQueue, waitingParticipants } from './roomHelpers'
import RoomHandBanner from './RoomHandBanner'
import ToastStack from './notices/ToastStack'
import { useRoomToasts } from './notices/useRoomToasts'
import type { Room } from 'livekit-client'
import RoomDeviceSettings, { type AudioOutputState } from './RoomDeviceSettings'
import { readDevices } from './prejoin/devicePrefs'
import type { RoomLink } from './useRoomConnection'
import type { RoomRecordingViewState } from './useRoomRecording'
import './room.css'
import './room-alerts.css'
import './room-app.css'
import './room-experience.css'
import './room-touch.css'
import { useVisualViewportHeight } from './useVisualViewport'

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
  onSendChat: (text: string) => Promise<boolean | void>
  onRunCommand?: (name: string) => void
  onLeave: () => void
  onEndRoom?: () => void
  onModerate?: (action: ModerationAction, userId: string) => void
  onUpdateAccess?: (patch: RoomAccessPatch) => void
  /** What the host decided for everyone; undefined until it arrives. */
  roomState?: RoomState
  /** The host's controls over that state. */
  onChangeState?: (change: RoomStateChange) => void
  whiteboardOpen?: boolean
  whiteboardHostActive?: boolean
  onToggleWhiteboard?: () => void
  whiteboardSlot?: ReactNode
  screenOverlay?: (tile: LiveParticipantTile) => ReactNode
  problem?: { text: string; at: number } | null
  /** Tells the person something failed (copy, end room...); shown like any room notice. */
  onNotice?: (text: string) => void
  hostMuted?: boolean
  notice?: string | null
  audioBlocked?: boolean
  onStartAudio?: () => void
  link?: RoomLink
  onRejoin?: () => void
  recording?: RoomRecordingViewState
  liveRoom?: Room | null
}

export default function MeetingRoomView({
  room, role, tiles, dbParticipants, micOn, cameraOn, screenOn, handRaised,
  canUnmuteMic, canUseCamera, canShareScreen, raisedHands, chat, reactions,
  onToggleMic, onToggleCamera, onToggleScreenShare, onToggleHand,
  onSendReaction, onSendChat, onRunCommand = () => undefined, onLeave, onEndRoom, onModerate, onUpdateAccess,
  roomState, onChangeState,
  whiteboardOpen = false, whiteboardHostActive = false, onToggleWhiteboard, whiteboardSlot, screenOverlay, problem, onNotice,
  hostMuted = false, notice = null, audioBlocked = false, onStartAudio,
  link = 'online', onRejoin = () => undefined, recording, liveRoom = null,
}: Props) {
  const [panelTab, setPanelTab] = useState(() => readRoomPrefs(room.inviteCode).panelTab)
  useEffect(() => { saveRoomPrefs(room.inviteCode, { panelTab }) }, [room.inviteCode, panelTab])
  const [moreOpen, setMoreOpen] = useState(false)
  const [audioOpen, setAudioOpen] = useState(false)
  const [audioOutput, setAudioOutput] = useState<AudioOutputState>(() => ({
    speakerId: readDevices().speakerId,
    boost: 1,
  }))
  const [copied, setCopied] = useState(false)
  const isHost = role === 'host'
  const state = roomState ?? INITIAL_ROOM_STATE
  const waiting = isHost ? waitingParticipants(dbParticipants) : []
  const askingToSpeak = isHost ? raisedHandQueue(tiles, raisedHands).filter((t) => !t.isLocal && !t.isHost) : []
  const chatUnread = useChatUnread(chat, panelTab === 'chat')
  const stage = useRoomStage(tiles, whiteboardOpen, room.inviteCode, roomState ? roomState.pin : undefined)
  const toasts = useRoomToasts({
    chat, reactions, problem, isHost,
    chatOpen: panelTab === 'chat',
    openChat: () => { setMoreOpen(false); setPanelTab('chat') },
    chatLocked: state.chat.locked,
  })

  const copyInvite = async () => {
    const url = `${window.location.origin}/room/${room.inviteCode}`
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Never say "copied" when it was not: show the link so it can be copied by hand.
      onNotice?.(`تعذر نسخ الرابط تلقائيًا. انسخه يدويًا: ${url}`)
    }
  }

  useVisualViewportHeight()

  return (
    <div className="room-shell" {...roomAppGuards}>
      <RoomTopBar
        room={room}
        recording={recording ? { status: recording.status, mode: recording.mode, elapsedSeconds: recording.elapsedSeconds } : undefined}
        onOpenAudioSettings={() => setAudioOpen(true)}
        audioBoosted={audioOutput.boost > 1}
        onLeave={onLeave}
        onEndRoom={isHost ? onEndRoom : undefined}
      />

      <RoomBanners
        link={link} onRejoin={onRejoin} audioBlocked={audioBlocked} onStartAudio={onStartAudio}
        notice={hostMuted || notice ? notice ?? 'المضيف كتم صوتك' : null}
        onOpenBoard={whiteboardHostActive && !whiteboardOpen ? onToggleWhiteboard : undefined}
        recordingNotice={recording && recording.needsAcknowledgement && recording.mode !== 'none'
          ? { mode: recording.mode, busy: recording.busy, onAcknowledge: () => { void recording.acknowledge() } }
          : undefined}
      />

      <ToastStack
        toasts={toasts}
        requests={onModerate && (
          <>
            <RoomWaitingBanner waiting={waiting} onModerate={onModerate} onShowAll={() => setPanelTab('participants')} />
            <RoomHandBanner raised={askingToSpeak} onAllow={(userId) => onModerate('unmute', userId)} onShowAll={() => setPanelTab('participants')} />
          </>
        )}
      />

      <RoomAudio tiles={tiles} speakerId={audioOutput.speakerId} boost={audioOutput.boost} />

      <div className="room-body">
        <RoomStage
          stage={stage}
          tiles={tiles}
          raisedHands={raisedHands}
          boardOpen={whiteboardOpen}
          whiteboardSlot={whiteboardSlot}
          screenOverlay={screenOverlay}
          onRoomPin={isHost && onChangeState
            ? (pin) => onChangeState(pin ? { pin } : { unpin: true })
            : undefined}
        />

        {panelTab && (
          <>
            <div className="room-side-overlay" onClick={() => setPanelTab(null)} aria-hidden="true" />
            <RoomSidePanel
              tab={panelTab}
              onTabChange={setPanelTab}
              onClose={() => setPanelTab(null)}
              unreadChat={chatUnread.unread}
              participants={{
                role, tiles, dbParticipants, raisedHands, onModerate, onlyHostCanUnmute: room.onlyHostCanUnmute,
                permissions: isHost && onChangeState ? {
                  state,
                  rules: { isChildren: room.isChildren, allowStudentScreenshare: room.allowStudentScreenshare },
                  onGrant: (identity, permission, allowed) => onChangeState({ grant: { identity, permission, allowed } }),
                } : undefined,
              }}
              chat={{ messages: chat, isHost, locked: state.chat.locked, onSend: onSendChat, onCommand: onRunCommand }}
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
        onCopyInvite={() => void copyInvite()}
        onUpdateAccess={onUpdateAccess}
        hostSettings={isHost && onChangeState ? { state, onChange: onChangeState } : undefined}
        recording={recording}
      />

      {audioOpen && (
        <RoomDeviceSettings
          liveRoom={liveRoom}
          canUseCamera={canUseCamera}
          micOn={micOn}
          audioOutput={audioOutput}
          onChangeAudioOutput={setAudioOutput}
          onNotice={onNotice}
          onClose={() => setAudioOpen(false)}
        />
      )}
    </div>
  )
}
