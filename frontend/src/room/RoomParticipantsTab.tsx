import { useState } from 'react'
import { Check, X } from 'lucide-react'
import type { LiveParticipantTile, ModerationAction, RaisedHands, RoomParticipantRecord, RoomRole } from './roomTypes'
import { blockedParticipants, raisedHandQueue, waitingParticipants } from './roomHelpers'
import RoomParticipantRow from './RoomParticipantRow'
import RoomConfirmDialog from './RoomConfirmDialog'
import RoomGuestTag from './RoomGuestTag'
import { resolvePermissions, type PermissionName, type RoomRules, type RoomState } from './live/roomState'

type Props = {
  role: RoomRole
  tiles: LiveParticipantTile[]
  dbParticipants: RoomParticipantRecord[]
  raisedHands: RaisedHands
  onlyHostCanUnmute: boolean
  onModerate?: (action: ModerationAction, userId: string) => void
  /** The host's per-person permissions; absent for everyone else. */
  permissions?: {
    state: RoomState
    rules: RoomRules
    onGrant: (identity: string, permission: PermissionName, allowed: boolean) => void
  }
}

type PendingAction = { action: 'remove' | 'ban'; userId: string; name: string }

const CONFIRM_COPY = {
  remove: { title: (name: string) => `إزالة ${name} من الاجتماع؟`, message: 'سيخرج من الاجتماع الآن، ولن يعود إلا بموافقتك.', confirm: 'تأكيد الإزالة' },
  ban: { title: (name: string) => `حظر ${name}؟`, message: 'سيخرج من الاجتماع ولن يستطيع دخول هذه الغرفة مرة أخرى.', confirm: 'تأكيد الحظر' },
}

export default function RoomParticipantsTab({ role, tiles, dbParticipants, raisedHands, onlyHostCanUnmute, onModerate, permissions }: Props) {
  const [pending, setPending] = useState<PendingAction | null>(null)
  const waiting = waitingParticipants(dbParticipants)
  const blocked = blockedParticipants(dbParticipants)
  const byUserId = new Map(dbParticipants.map((p) => [p.userId, p]))
  const isHost = role === 'host'
  const queue = raisedHandQueue(tiles, raisedHands)
  // Raised hands first, in the order they went up; everyone else keeps their place.
  const ordered = [...queue, ...tiles.filter((t) => !queue.includes(t))]

  return (
    <div className="room-participants-list">
      {isHost && waiting.length > 0 && (
        <div className="room-waiting-box">
          <strong>غرفة الانتظار ({waiting.length})</strong>
          {waiting.map((w) => (
            <div className="room-participant-row" key={w.userId}>
              <span className="room-person-name">{w.displayName}<RoomGuestTag guest={w.isGuest} /></span>
              <div className="room-row-actions">
                <button type="button" className="room-action-btn is-accept" onClick={() => onModerate?.('admit', w.userId)}><Check size={14} /> قبول</button>
                <button type="button" className="room-action-btn is-danger" onClick={() => onModerate?.('deny', w.userId)}><X size={14} /> رفض</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {ordered.map((tile) => (
        <RoomParticipantRow
          key={tile.identity}
          tile={tile}
          record={byUserId.get(tile.identity)}
          handOrder={queue.indexOf(tile) + 1 || undefined}
          onlyHostCanUnmute={onlyHostCanUnmute}
          actions={isHost && !tile.isLocal && !tile.isHost && onModerate ? {
            allowSpeak: () => onModerate('unmute', tile.identity),
            mute: () => onModerate('mute', tile.identity),
            remove: () => setPending({ action: 'remove', userId: tile.identity, name: tile.name }),
            ban: () => setPending({ action: 'ban', userId: tile.identity, name: tile.name }),
          } : undefined}
          grants={permissions && !tile.isLocal && !tile.isHost ? {
            permissions: resolvePermissions(permissions.state, tile, permissions.rules),
            locked: permissions.rules.isChildren ? ['share', 'files'] : tile.isGuest ? ['files'] : [],
            onGrant: (permission, allowed) => permissions.onGrant(tile.identity, permission, allowed),
          } : undefined}
        />
      ))}

      {isHost && blocked.length > 0 && (
        <div className="room-blocked-box">
          <strong>خارج الاجتماع ({blocked.length})</strong>
          {blocked.map((p) => (
            <div className="room-participant-row" key={p.userId}>
              <div className="room-participant-info">
                <span className="room-person-name">{p.displayName}<RoomGuestTag guest={p.isGuest} /></span>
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
