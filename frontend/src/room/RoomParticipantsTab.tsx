import { useState } from 'react'
import { Ban, Check, Hand, Mic, MicOff, Shield, UserMinus, X } from 'lucide-react'
import type { LiveParticipantTile, ModerationAction, RoomParticipantRecord, RoomRole } from './roomTypes'
import { blockedParticipants, waitingParticipants } from './roomHelpers'
import RoomConfirmDialog from './RoomConfirmDialog'

type Props = {
  role: RoomRole
  tiles: LiveParticipantTile[]
  dbParticipants: RoomParticipantRecord[]
  raisedHands: Record<string, boolean>
  onModerate?: (action: ModerationAction, userId: string) => void
}

type PendingAction = { action: 'remove' | 'ban'; userId: string; name: string }

const CONFIRM_COPY = {
  remove: { title: (name: string) => `إزالة ${name} من الاجتماع؟`, message: 'سيخرج من الاجتماع الآن، ولن يعود إلا بموافقتك.', confirm: 'تأكيد الإزالة' },
  ban: { title: (name: string) => `حظر ${name}؟`, message: 'سيخرج من الاجتماع ولن يستطيع دخول هذه الغرفة مرة أخرى.', confirm: 'تأكيد الحظر' },
}

export default function RoomParticipantsTab({ role, tiles, dbParticipants, raisedHands, onModerate }: Props) {
  const [pending, setPending] = useState<PendingAction | null>(null)
  const waiting = waitingParticipants(dbParticipants)
  const blocked = blockedParticipants(dbParticipants)
  const byUserId = new Map(dbParticipants.map((p) => [p.userId, p]))
  const isHost = role === 'host'

  return (
    <div className="room-participants-list">
      {isHost && waiting.length > 0 && (
        <div className="room-waiting-box">
          <strong>غرفة الانتظار ({waiting.length})</strong>
          {waiting.map((w) => (
            <div className="room-participant-row" key={w.userId}>
              <span className="room-person-name">{w.displayName}</span>
              <div className="room-row-actions">
                <button type="button" className="room-action-btn is-accept" onClick={() => onModerate?.('admit', w.userId)}><Check size={14} /> قبول</button>
                <button type="button" className="room-action-btn is-danger" onClick={() => onModerate?.('deny', w.userId)}><X size={14} /> رفض</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tiles.map((tile) => {
        const muted = byUserId.get(tile.identity)?.mutedByHost
        return (
          <div className="room-participant-row" key={tile.identity}>
            <div className="room-participant-info">
              <strong className="room-person-name">{tile.name}{tile.isLocal ? ' (أنت)' : ''}</strong>
              <small>
                {tile.isHost && <Shield size={12} />}
                {raisedHands[tile.identity] && <Hand size={12} className="room-hand-icon" />}
                {tile.micEnabled ? <Mic size={12} /> : <MicOff size={12} />}
              </small>
            </div>
            {isHost && !tile.isLocal && !tile.isHost && onModerate && (
              <div className="room-row-actions">
                <button type="button" className="room-action-btn" onClick={() => onModerate(muted ? 'unmute' : 'mute', tile.identity)}>
                  {muted ? <Mic size={14} /> : <MicOff size={14} />} {muted ? 'السماح بالصوت' : 'كتم الصوت'}
                </button>
                <button type="button" className="room-action-btn" onClick={() => setPending({ action: 'remove', userId: tile.identity, name: tile.name })}>
                  <UserMinus size={14} /> إزالة
                </button>
                <button type="button" className="room-action-btn is-danger" onClick={() => setPending({ action: 'ban', userId: tile.identity, name: tile.name })}>
                  <Ban size={14} /> حظر
                </button>
              </div>
            )}
          </div>
        )
      })}

      {isHost && blocked.length > 0 && (
        <div className="room-blocked-box">
          <strong>خارج الاجتماع ({blocked.length})</strong>
          {blocked.map((p) => (
            <div className="room-participant-row" key={p.userId}>
              <div className="room-participant-info">
                <span className="room-person-name">{p.displayName}</span>
                <small>{p.removed ? 'تمت الإزالة' : 'طلب مرفوض'}</small>
              </div>
              <button type="button" className="room-action-btn is-accept" onClick={() => onModerate?.('admit', p.userId)}><Check size={14} /> السماح بالدخول</button>
            </div>
          ))}
        </div>
      )}

      {pending && (
        <RoomConfirmDialog
          title={CONFIRM_COPY[pending.action].title(pending.name)}
          message={CONFIRM_COPY[pending.action].message}
          confirmLabel={CONFIRM_COPY[pending.action].confirm}
          onCancel={() => setPending(null)}
          onConfirm={() => { setPending(null); onModerate?.(pending.action, pending.userId) }}
        />
      )}
    </div>
  )
}
