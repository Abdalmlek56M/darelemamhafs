import { useState } from 'react'
import { Ban, Hand, Mic, MicOff, Shield, SlidersHorizontal, UserMinus } from 'lucide-react'
import type { LiveParticipantTile, RoomParticipantRecord } from './roomTypes'
import type { PermissionName, SeatPermissions } from './live/roomState'
import RoomGuestTag from './RoomGuestTag'
import RoomPermissionToggles from './RoomPermissionToggles'

type Props = {
  tile: LiveParticipantTile
  record?: RoomParticipantRecord
  /** Place in the raised-hands queue, starting at 1. */
  handOrder?: number
  onlyHostCanUnmute: boolean
  /** Present when the viewer is the host and may act on this person. */
  actions?: {
    allowSpeak: () => void
    mute: () => void
    remove: () => void
    ban: () => void
  }
  /** The host's per-person permissions. */
  grants?: {
    permissions: SeatPermissions
    /** Choices this person can never be given (guest or children circle). */
    locked: PermissionName[]
    onGrant: (permission: PermissionName, allowed: boolean) => void
  }
}

export default function RoomParticipantRow({ tile, record, handOrder, onlyHostCanUnmute, actions, grants }: Props) {
  const [open, setOpen] = useState(false)
  const canSpeak = !record?.mutedByHost && (!onlyHostCanUnmute || Boolean(record?.speakAllowed))
  return (
    <div className={`room-participant-row${handOrder ? ' has-hand' : ''}${tile.isSpeaking ? ' is-speaking' : ''}`}>
      <div className="room-participant-info">
        <strong className="room-person-name">{tile.name}{tile.isLocal ? ' (أنت)' : ''}<RoomGuestTag guest={tile.isGuest} /></strong>
        <small>
          {tile.isHost && <Shield size={12} />}
          {handOrder && <span className="room-hand-tag"><Hand size={12} /> رفع يده ({handOrder})</span>}
          <span
            className={`room-row-mic${tile.isSpeaking ? ' is-speaking' : ''}`}
            role="img"
            aria-label={tile.isSpeaking ? 'يتحدث الآن' : tile.micEnabled ? 'الميكروفون مفتوح' : 'الميكروفون مغلق'}
          >
            {tile.micEnabled ? <Mic size={13} /> : <MicOff size={13} />}
          </span>
        </small>
      </div>
      {actions && (
        <div className="room-row-actions">
          {(!canSpeak || handOrder) && (
            <button type="button" className="room-action-btn is-accept" onClick={actions.allowSpeak}>
              <Mic size={14} /> السماح بالتحدث
            </button>
          )}
          {canSpeak && (
            <button type="button" className="room-action-btn" onClick={actions.mute}>
              <MicOff size={14} /> {record?.speakAllowed ? 'كتم مرة أخرى' : 'كتم الصوت'}
            </button>
          )}
          {grants && (
            <button type="button" className="room-action-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              <SlidersHorizontal size={14} /> الصلاحيات
            </button>
          )}
          <button type="button" className="room-action-btn" onClick={actions.remove}>
            <UserMinus size={14} /> إزالة
          </button>
          <button type="button" className="room-action-btn is-danger" onClick={actions.ban}>
            <Ban size={14} /> حظر
          </button>
        </div>
      )}
      {actions && grants && open && <RoomPermissionToggles name={tile.name} {...grants} />}
    </div>
  )
}
