import { roomApi } from './roomApi'
import type { RoomAccessPatch, LiveKitRoomInfo } from './roomTypes'
import { useLiveKitRoom } from './useLiveKitRoom'
import type { useRoomAccess } from './useRoomAccess'
import { useHostParticipants } from './useHostParticipants'
import { useSharedBoard } from './useSharedBoard'
import MeetingRoomView from './MeetingRoomView'
import RoomStatusScreen from './RoomStatusScreen'
import Whiteboard from './board/Whiteboard'
import ScreenAnnotation from './board/ScreenAnnotation'

type Props = {
  inviteCode: string
  access: ReturnType<typeof useRoomAccess>
  room: LiveKitRoomInfo
  /** False while the device check is still on screen. */
  ready: boolean
  attempt: number
  onRejoin: () => void
  homeHref: string
}

/** The meeting itself: the live connection and everything shown while inside. */
export default function LiveMeeting({ inviteCode, access, room, ready, attempt, onRejoin, homeHref }: Props) {
  const { role, token } = access

  const live = useLiveKitRoom({
    inviteCode,
    url: access.livekitUrl,
    token: ready ? token : null,
    attempt,
    liveHeaders: access.liveHeaders,
    role,
    onlyHostCanUnmute: Boolean(room.onlyHostCanUnmute),
    allowStudentScreenshare: Boolean(room.allowStudentScreenshare),
    isChildren: Boolean(room.isChildren),
    mutedByHost: access.mutedByHost,
    speakAllowed: access.speakAllowed,
    initialRecordingMode: room.recordingMode,
    initialRecordingPaused: room.recordingPaused,
    attendance: access.attendance,
    onRoomEnded: () => access.end('تم إنهاء الاجتماع من قِبل المضيف.'),
    onRemoved: () => { void access.handleRemoved() },
  })

  const host = useHostParticipants(
    inviteCode,
    role === 'host' && Boolean(token) && !access.exit,
    (userId, muted) => { void live.notifyHostMute(userId, muted) },
  )
  const sharedBoard = useSharedBoard(inviteCode, role, live.shared)
  const isHost = role === 'host'

  if (live.link === 'duplicate') {
    return <RoomStatusScreen homeHref={homeHref} status={{ kind: 'moved' }} onContinueHere={onRejoin} />
  }

  return (
    <MeetingRoomView
      room={room}
      role={role}
      tiles={live.tiles}
      dbParticipants={host.participants}
      micOn={live.micOn}
      cameraOn={live.cameraOn}
      screenOn={live.screenOn}
      handRaised={live.handRaised}
      canUnmuteMic={live.canUnmuteMic}
      canUseCamera={live.canUseCamera}
      canShareScreen={live.canShareScreen}
      raisedHands={live.raisedHands}
      chat={live.chat}
      reactions={live.reactions}
      hostMuted={live.hostMuted}
      notice={live.mediaNotice}
      problem={live.problem}
      onNotice={live.report}
      link={live.link}
      onRejoin={onRejoin}
      audioBlocked={live.audioBlocked}
      onStartAudio={() => void live.startAudio()}
      onToggleMic={() => void live.toggleMic()}
      onToggleCamera={() => void live.toggleCamera()}
      onToggleScreenShare={() => void live.toggleScreenShare()}
      onToggleHand={live.toggleHandRaise}
      onSendReaction={(emoji) => void live.sendReaction(emoji)}
      onSendChat={live.sendChat}
      onRunCommand={(name) => void live.runCommand(name)}
      onLeave={() => { void live.leaveRoom().finally(() => window.location.assign(homeHref)) }}
      onEndRoom={isHost ? () => {
        void roomApi.endRoom(inviteCode).then(() => access.end('تم إنهاء الاجتماع للجميع.'))
          .catch((error: unknown) => live.report(error instanceof Error && error.message ? error.message : 'تعذر إنهاء الاجتماع. حاول مرة أخرى.'))
      } : undefined}
      onModerate={isHost ? host.moderate : undefined}
      onUpdateAccess={(patch: RoomAccessPatch) => {
        void roomApi.updateAccess(inviteCode, patch)
          .then((updated) => {
            access.setRoom(updated)
            void live.notifyRoomAccess(Boolean(updated.allowStudentScreenshare))
          })
          .catch((error: unknown) => live.report(error instanceof Error && error.message ? error.message : 'تعذر حفظ إعدادات الغرفة. حاول مرة أخرى.'))
      }}
      roomState={live.shared.loaded ? live.shared.state : undefined}
      onChangeState={isHost ? (change) => void live.shared.change(change) : undefined}
      recording={live.recording}
      liveRoom={live.room}
      whiteboardOpen={sharedBoard.open}
      whiteboardHostActive={sharedBoard.openForAll}
      onToggleWhiteboard={sharedBoard.toggle}
      whiteboardSlot={
        <Whiteboard
          board={live.board}
          state={live.shared.state}
          isHost={isHost}
          canDraw={live.permissions.draw}
          canAddFiles={live.permissions.files && live.permissions.draw}
          recordCanvas={isHost && sharedBoard.open && live.recording.status === 'recording' && live.recording.mode === 'voice_screen' && !live.screenOn}
          room={live.room}
          onChange={(change) => void live.shared.change(change)}
          onNotice={live.report}
          onClose={sharedBoard.toggle}
        />
      }
      screenOverlay={(tile) => tile.screenSid && (
        <ScreenAnnotation
          key={tile.screenSid}
          board={live.board}
          trackSid={tile.screenSid}
          canAnnotate={live.permissions.annotate}
          isHost={isHost}
        />
      )}
    />
  )
}
