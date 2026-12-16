import { useEffect, useRef } from 'react'
import type { Track } from 'livekit-client'
import type { LiveParticipantTile } from './roomTypes'

type AudioSinkElement = HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> }

function BoostedAudioElement({
  track,
  speakerId,
  boost,
}: {
  track: Track
  speakerId?: string
  boost: number
}) {
  const audioRef = useRef<AudioSinkElement | null>(null)

  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    track.attach(el)
    return () => { track.detach(el) }
  }, [track])

  useEffect(() => {
    const el = audioRef.current
    if (!el || !speakerId || typeof el.setSinkId !== 'function') return
    void el.setSinkId(speakerId).catch(() => undefined)
  }, [speakerId])

  // When boost > 1, route the MediaStreamTrack through a Web Audio GainNode to amplify quiet mobile audio.
  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    if (boost <= 1) {
      el.muted = false
      el.volume = 1
      return
    }
    const mediaTrack = track.mediaStreamTrack
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!mediaTrack || !AudioCtx) {
      el.muted = false
      el.volume = 1
      return
    }
    let ctx: AudioContext | null = null
    try {
      ctx = new AudioCtx()
      const stream = new MediaStream([mediaTrack])
      const source = ctx.createMediaStreamSource(stream)
      const gainNode = ctx.createGain()
      gainNode.gain.value = boost
      source.connect(gainNode)
      gainNode.connect(ctx.destination)
      el.muted = true
      void ctx.resume().catch(() => undefined)
      return () => {
        el.muted = false
        try { source.disconnect() } catch { /* ignore */ }
        try { gainNode.disconnect() } catch { /* ignore */ }
        void ctx?.close().catch(() => undefined)
      }
    } catch {
      el.muted = false
      el.volume = 1
      return undefined
    }
  }, [track, boost])

  return <audio ref={(el) => { audioRef.current = el as AudioSinkElement | null }} autoPlay playsInline />
}

/** Remote voices & screen-share audio live outside the tiles, with sink switching and optional loudspeaker boost. */
export default function RoomAudio({
  tiles,
  speakerId,
  boost = 1,
}: {
  tiles: LiveParticipantTile[]
  speakerId?: string
  boost?: number
}) {
  return (
    <div className="room-audio" hidden>
      {tiles.map((tile) => tile.audioTrack && (
        <BoostedAudioElement key={tile.identity} track={tile.audioTrack} speakerId={speakerId} boost={boost} />
      ))}
      {tiles.map((tile) => tile.screenAudioTrack && (
        <BoostedAudioElement key={`screen-${tile.identity}`} track={tile.screenAudioTrack} speakerId={speakerId} boost={boost} />
      ))}
    </div>
  )
}
