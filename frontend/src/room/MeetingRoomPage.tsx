import { useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useRoomAccess } from './useRoomAccess'
import LiveMeeting from './LiveMeeting'
import RoomStatusScreen from './RoomStatusScreen'
import GuestNameScreen from './GuestNameScreen'
import PreJoinScreen from './prejoin/PreJoinScreen'
import { passedCheck } from './prejoin/devicePrefs'
import { canUseMicrophone } from './roomPermissions'

export default function MeetingRoomPage() {
  const pathParts = window.location.pathname.split('/').filter(Boolean)
  const inviteCode = pathParts[0] === 'room' && pathParts[1] ? pathParts[1] : ''

  // A refresh of this tab goes straight back in; a new visit checks the devices first.
  const [ready, setReady] = useState(() => passedCheck(inviteCode))
  const [attempt, setAttempt] = useState(0)
  const access = useRoomAccess(inviteCode, { ready })
  const { room, role, token, exit } = access

  const rejoin = () => {
    void access.rejoin().then(() => setAttempt((n) => n + 1))
  }

  if (access.loading) return <div className="auth-screen"><div className="auth-card glass"><p>جارٍ تحميل غرفة الحلقة…</p></div></div>
  const home = access.isGuest ? '/' : '/login'
  if (exit) return <RoomStatusScreen status={exit} homeHref={home} onRequestReturn={access.requestReturn} />
  if (access.error) return <div className="auth-screen"><div className="auth-card glass" role="alert"><ShieldAlert size={26} /><h1>تعذر الدخول للغرفة</h1><p>{access.error}</p><a className="secondary-button full-width" href="/login">العودة</a></div></div>
  if (!room) return null
  if (access.guestEntry) {
    return <GuestNameScreen inviteCode={inviteCode} roomTitle={access.guestEntry.title} onJoin={access.joinAsGuest} />
  }
  if (!ready && access.mayCheck) {
    const isHost = role === 'host'
    return (
      <PreJoinScreen
        inviteCode={inviteCode}
        roomTitle={room.title}
        micAllowed={isHost || canUseMicrophone(room.onlyHostCanUnmute, access.mutedByHost, access.speakAllowed)}
        cameraAllowed={isHost || !room.isChildren}
        onEnter={() => setReady(true)}
      />
    )
  }
  if (!token && access.admissionStatus === 'pending') {
    return <RoomStatusScreen homeHref={home} status={{ kind: 'waiting', roomTitle: room.title, removed: access.removed }} />
  }
  if (!token && access.admissionStatus === 'denied') return <RoomStatusScreen homeHref={home} status={{ kind: 'denied' }} />

  return (
    <LiveMeeting
      inviteCode={inviteCode} access={access} room={room} ready={ready}
      attempt={attempt} onRejoin={rejoin} homeHref={home}
    />
  )
}
