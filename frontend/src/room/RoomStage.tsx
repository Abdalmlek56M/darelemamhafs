import type { ReactNode } from 'react'
import type { LiveParticipantTile, RaisedHands } from './roomTypes'
import { raisedHandQueue } from './roomHelpers'
import type { PinKind } from './live/roomState'
import type { RoomStageState } from './useRoomStage'
import RoomTile from './RoomTile'
import RoomViewSwitch from './RoomViewSwitch'
import RoomScreenSpotlight from './RoomScreenSpotlight'

type Props = {
  stage: RoomStageState
  tiles: LiveParticipantTile[]
  raisedHands: RaisedHands
  boardOpen: boolean
  whiteboardSlot?: ReactNode
  /** Drawing over a shared screen. */
  screenOverlay?: (tile: LiveParticipantTile) => ReactNode
  /** The host's pin for everyone; null unpins. */
  onRoomPin?: (pin: { identity: string; kind: PinKind } | null) => void
}

export default function RoomStage({ stage, tiles, raisedHands, boardOpen, whiteboardSlot, screenOverlay, onRoomPin }: Props) {
  const queue = raisedHandQueue(tiles, raisedHands).map((t) => t.identity)
  const { mode, screenTile, pinnedTile, roomPinTile, roomPin } = stage
  const forEveryone = (identity: string, kind: PinKind) => roomPin?.identity === identity && roomPin.kind === kind
  const roomPinToggle = (identity: string, kind: PinKind) => onRoomPin
    && (() => onRoomPin(forEveryone(identity, kind) ? null : { identity, kind }))

  const tile = (t: LiveParticipantTile, size: 'grid' | 'compact' | 'large' = 'grid') => (
    <RoomTile
      key={t.identity}
      tile={t}
      size={size}
      handOrder={queue.indexOf(t.identity) + 1 || undefined}
      pinned={t.identity === stage.pinnedId}
      onTogglePin={() => stage.togglePin(t.identity)}
      roomPinned={forEveryone(t.identity, 'person')}
      onToggleRoomPin={size === 'compact' ? undefined : roomPinToggle(t.identity, 'person')}
    />
  )
  const strip = (people: LiveParticipantTile[]) => people.length > 0 && (
    <div className="room-strip" aria-label="المشاركون">{people.map((t) => tile(t, 'compact'))}</div>
  )
  const spotlight = (t: LiveParticipantTile) => t.screenTrack && (
    <RoomScreenSpotlight
      name={t.name}
      track={t.screenTrack}
      overlay={screenOverlay?.(t)}
      roomPinned={forEveryone(t.identity, 'screen')}
      onToggleRoomPin={roomPinToggle(t.identity, 'screen')}
    />
  )

  return (
    <div className="room-main-area">
      <RoomViewSwitch stage={stage} boardOpen={boardOpen} />
      {mode === 'whiteboard' && (
        <>
          <div className="room-board-stage">{whiteboardSlot}</div>
          {strip(tiles)}
        </>
      )}
      {mode === 'screen' && screenTile && (
        <>
          {spotlight(screenTile)}
          {strip(tiles)}
        </>
      )}
      {mode === 'room' && roomPinTile && (
        <>
          {stage.roomPinShowsScreen
            ? spotlight(roomPinTile)
            : <div className="room-pinned">{tile(roomPinTile, 'large')}</div>}
          {strip(stage.roomPinShowsScreen ? tiles : tiles.filter((t) => t.identity !== roomPinTile.identity))}
        </>
      )}
      {mode === 'pinned' && pinnedTile && (
        <>
          <div className="room-pinned">{tile(pinnedTile, 'large')}</div>
          {strip(tiles.filter((t) => t.identity !== pinnedTile.identity))}
        </>
      )}
      {mode === 'grid' && <div className="room-stage">{tiles.map((t) => tile(t))}</div>}
    </div>
  )
}
