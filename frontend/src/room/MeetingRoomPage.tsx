import { ShieldAlert } from 'lucide-react'
import { roomApi } from './roomApi'
import type { RoomAccessPatch } from './roomTypes'
import { useLiveKitRoom } from './useLiveKitRoom'
import { useRoomAccess } from './useRoomAccess'
import { useHostParticipants } from './useHostParticipants'
import MeetingRoomView from './MeetingRoomView'
import RoomStatusScreen from './RoomStatusScreen'
import RoomWhiteboard from './RoomWhiteboard'
import GuestNameScreen from './GuestNameScreen'

export default function MeetingRoomPage() {
  const pathParts = window.location.pathname.split('/').filter(Boolean)
  const inviteCode = pathParts[0] === 'room' && pathParts[1] ? pathParts[1] : ''

  const access = useRoomAccess(inviteCode)
  const { room, role, token, exit } = access

  const live = useLiveKitRoom({
    inviteCode,
    url: access.livekitUrl,
    token,
    role,
    onlyHostCanUnmute: Boolean(room?.onlyHostCanUnmute),
    allowStudentScreenshare: Boolean(room?.allowStudentScreenshare),
    isChildren: Boolean(room?.isChildren),
    mutedByHost: access.mutedByHost,
    speakAllowed: access.speakAllowed,
    attendance: access.attendance,
    onRoomEnded: () => access.end('تم إنهاء الاجتماع من قِبل المضيف.'),
    onRemoved: () => { void access.handleRemoved() },
  })

  const host = useHostParticipants(
    inviteCode,
    role === 'host' && Boolean(token) && !exit,
    (userId, muted) => { void live.notifyHostMute(userId, muted) },
  )

  if (access.loading) return <div className="auth-screen"><div className="auth-card glass"><p>جارٍ تحميل غرفة الحلقة…</p></div></div>
  const home = access.isGuest ? '/' : '/login'
  if (exit) return <RoomStatusScreen status={exit} homeHref={home} onRequestReturn={access.requestReturn} />
  if (access.error) return <div className="auth-screen"><div className="auth-card glass" role="alert"><ShieldAlert size={26} /><h1>تعذر الدخول للغرفة</h1><p>{access.error}</p><a className="secondary-button full-width" href="/login">العودة</a></div></div>
  if (!room) return null
  if (access.guestEntry) {
    return <GuestNameScreen inviteCode={inviteCode} roomTitle={access.guestEntry.title} onJoin={access.joinAsGuest} />
  }
  if (!token && access.admissionStatus === 'pending') {
    return <RoomStatusScreen homeHref={home} status={{ kind: 'waiting', roomTitle: room.title, removed: access.removed }} />
  }
  if (!token && access.admissionStatus === 'denied') return <RoomStatusScreen homeHref={home} status={{ kind: 'denied' }} />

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
      link={live.link}
      onRejoin={() => void access.rejoin()}
      audioBlocked={live.audioBlocked}
      onStartAudio={() => void live.startAudio()}
      onToggleMic={() => void live.toggleMic()}
      onToggleCamera={() => void live.toggleCamera()}
      onToggleScreenShare={() => void live.toggleScreenShare()}
      onToggleHand={live.toggleHandRaise}
      onSendReaction={(emoji) => void live.sendReaction(emoji)}
      onSendChat={(text) => live.sendChat(text)}
      onLeave={() => { void live.leaveRoom().finally(() => window.location.assign(home)) }}
      onEndRoom={role === 'host' ? () => {
        void roomApi.endRoom(inviteCode).then(() => access.end('تم إنهاء الاجتماع للجميع.')).catch(() => undefined)
      } : undefined}
      onModerate={role === 'host' ? host.moderate : undefined}
      onUpdateAccess={(patch: RoomAccessPatch) => {
        void roomApi.updateAccess(inviteCode, patch).then(access.setRoom).catch(() => undefined)
      }}
      whiteboardOpen={live.whiteboardOpen}
      whiteboardHostActive={live.whiteboardHostActive}
      onToggleWhiteboard={live.toggleWhiteboard}
      whiteboardSlot={
        <RoomWhiteboard
          role={role}
          strokes={live.strokes}
          onAddStroke={(stroke) => void live.addStroke(stroke)}
          onClear={() => void live.clearWhiteboard()}
          onClose={() => (role === 'host' ? live.toggleWhiteboard() : live.setWhiteboardOpen(false))}
        />
      }
    />
  )
}
