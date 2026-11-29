import { MediaElement } from './RoomTile'
import type { LiveParticipantTile } from './roomTypes'

/** Remote voices live outside the tiles, so changing the layout never interrupts the sound. */
export default function RoomAudio({ tiles }: { tiles: LiveParticipantTile[] }) {
  return (
    <div className="room-audio" hidden>
      {tiles.map((tile) => tile.audioTrack && <MediaElement key={tile.identity} track={tile.audioTrack} kind="audio" />)}
      {tiles.map((tile) => tile.screenAudioTrack
        && <MediaElement key={`screen-${tile.identity}`} track={tile.screenAudioTrack} kind="audio" />)}
    </div>
  )
}
