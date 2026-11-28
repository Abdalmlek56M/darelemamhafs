import { Ban, Hand, Mic, MicOff, Shield, UserMinus } from 'lucide-react'
import type { LiveParticipantTile, RoomParticipantRecord } from './roomTypes'
import RoomGuestTag from './RoomGuestTag'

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
}

export default function RoomParticipantRow({ tile, record, handOrder, onlyHostCanUnmute, actions }: Props) {
  const canSpeak = !record?.mutedByHost && (!onlyHostCanUnmute || Boolean(record?.speakAllowed))
  return (
    <div className={`room-participant-row${handOrder ? ' has-hand' : ''}`}>
      <div className="room-participant-info">
        <strong className="room-person-name">{tile.name}{tile.isLocal ? ' (أنت)' : ''}<RoomGuestTag guest={tile.isGuest} /></strong>
        <small>
          {tile.isHost && <Shield size={12} />}
          {handOrder && <span className="room-hand-tag"><Hand size={12} /> رفع يده ({handOrder})</span>}
          {tile.micEnabled ? <Mic size={12} /> : <MicOff size={12} />}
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
          <button type="button" className="room-action-btn" onClick={actions.remove}>
            <UserMinus size={14} /> إزالة
          </button>
          <button type="button" className="room-action-btn is-danger" onClick={actions.ban}>
            <Ban size={14} /> حظر
          </button>
        </div>
      )}
    </div>
  )
}
