import type { ReactNode } from 'react'
import type { LiveParticipantTile, RaisedHands } from './roomTypes'
import { raisedHandQueue } from './roomHelpers'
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
}

export default function RoomStage({ stage, tiles, raisedHands, boardOpen, whiteboardSlot }: Props) {
  const queue = raisedHandQueue(tiles, raisedHands).map((t) => t.identity)
  const tile = (t: LiveParticipantTile, size: 'grid' | 'compact' | 'large' = 'grid') => (
    <RoomTile
      key={t.identity}
      tile={t}
      size={size}
      handOrder={queue.indexOf(t.identity) + 1 || undefined}
      pinned={t.identity === stage.pinnedId}
      onTogglePin={() => stage.togglePin(t.identity)}
    />
  )
  const strip = (people: LiveParticipantTile[]) => people.length > 0 && (
    <div className="room-strip" aria-label="المشاركون">{people.map((t) => tile(t, 'compact'))}</div>
  )
  const { mode, screenTile, pinnedTile } = stage

  return (
    <div className="room-main-area">
      <RoomViewSwitch stage={stage} boardOpen={boardOpen} />
      {mode === 'whiteboard' && (
        <>
          <div className="room-board-stage">{whiteboardSlot}</div>
          {strip(tiles)}
        </>
      )}
      {mode === 'screen' && screenTile?.screenTrack && (
        <>
          <RoomScreenSpotlight name={screenTile.name} track={screenTile.screenTrack} />
          {strip(tiles)}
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
