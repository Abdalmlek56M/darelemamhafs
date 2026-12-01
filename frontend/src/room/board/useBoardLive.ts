import { useCallback, useEffect, useRef, useState } from 'react'
import { LASER_MS, LIVE_INTERVAL_MS, livePacket, mergeLive, PREVIEW_MS, type Laser, type LivePacket } from './boardPackets'
import type { Shape } from './model'
import { isLivePacket, isShape } from './shapeCheck'

/** The participant LiveKit says a packet came from. */
export type Sender = { identity: string; metadata?: string }

export type Preview = { id: string; layer: string; data: Shape; at: number }

type Params = {
  publish: (packet: LivePacket) => Promise<unknown>
  /** Whether this sender may write on this layer, by the server's room state. */
  allowed: (sender: Sender, layer: string) => boolean
}

/** Strokes and laser pointers seen while they happen, and this device's own being sent out. */
export function useBoardLive({ publish, allowed }: Params) {
  const [previews, setPreviews] = useState<ReadonlyMap<string, Preview>>(() => new Map())
  const [lasers, setLasers] = useState<ReadonlyMap<string, Laser>>(() => new Map())
  const outgoing = useRef({ id: '', sent: 0, at: 0 })
  const laserAt = useRef(0)
  const latest = useRef({ publish, allowed })
  latest.current = { publish, allowed }

  const send = (packet: LivePacket) => { void latest.current.publish(packet).catch(() => undefined) }

  const setPreview = (id: string, change: (old?: Preview) => Preview | null) => setPreviews((current) => {
    const next = new Map(current)
    const value = change(current.get(id))
    if (value) next.set(id, value)
    else next.delete(id)
    return next
  })

  const receive = useCallback((packet: LivePacket, sender: Sender) => {
    if (!isLivePacket(packet) || !latest.current.allowed(sender, packet.layer)) return
    if (packet.type === 'wb-laser') {
      setLasers((current) => new Map(current).set(sender.identity, { layer: packet.layer, x: packet.x, y: packet.y, at: Date.now() }))
      return
    }
    const { id, layer, data } = packet
    const from = packet.type === 'wb-live' ? packet.from : 0
    setPreview(id, (old) => {
      const merged = mergeLive(old?.data, data, from)
      // An incomplete or malformed drawing is ignored.
      return isShape(merged) ? { id, layer, data: merged, at: Date.now() } : old ?? null
    })
  }, [])

  /** Sends my stroke as it grows, at most once per interval. */
  const stream = useCallback((layer: string, id: string, data: Shape) => {
    const state = outgoing.current
    const now = Date.now()
    if (state.id !== id) outgoing.current = { id, sent: 0, at: 0 }
    else if (now - state.at < LIVE_INTERVAL_MS) return
    const next = livePacket(layer, id, data, outgoing.current.sent)
    outgoing.current = { id, sent: next.sent, at: now }
    send(next.packet)
  }, [])

  const finish = useCallback((layer: string, id: string, data: Shape) => send({ type: 'wb-live-end', layer, id, data }), [])

  const point = useCallback((layer: string, x: number, y: number) => {
    const now = Date.now()
    if (now - laserAt.current < LIVE_INTERVAL_MS) return
    laserAt.current = now
    setLasers((current) => new Map(current).set('me', { layer, x, y, at: now }))
    send({ type: 'wb-laser', layer, x: Math.round(x), y: Math.round(y) })
  }, [])

  /** Drops previews the server has now confirmed. */
  const confirm = useCallback((ids: string[]) => setPreviews((current) => {
    if (!ids.some((id) => current.has(id))) return current
    const next = new Map(current)
    for (const id of ids) next.delete(id)
    return next
  }), [])

  const busy = previews.size > 0 || lasers.size > 0
  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => {
      const now = Date.now()
      const fresh = <T extends { at: number }>(current: ReadonlyMap<string, T>, life: number) => {
        const kept = [...current].filter(([, value]) => now - value.at < life)
        return kept.length === current.size ? current : new Map(kept)
      }
      setLasers((current) => fresh(current, LASER_MS))
      setPreviews((current) => fresh(current, PREVIEW_MS))
    }, 300)
    return () => window.clearInterval(timer)
  }, [busy])

  return { previews, lasers, receive, stream, finish, point, confirm }
}
