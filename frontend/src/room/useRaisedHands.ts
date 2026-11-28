import { useCallback, useRef, useState } from 'react'
import type { RaisedHands, RoomDataPacket } from './roomTypes'

type Params = {
  publish: (packet: RoomDataPacket) => Promise<void>
  /** My identity once connected. */
  selfId: () => string | null
}

/**
 * Who has a hand up and since when (on this device's clock). Packets carry the hand's age
 * instead of a timestamp, so phones with wrong clocks cannot jump the queue.
 */
export function useRaisedHands({ publish, selfId }: Params) {
  const [raisedHands, setRaisedHands] = useState<RaisedHands>({})
  const [handRaised, setHandRaised] = useState(false)
  const mineRef = useRef<number | null>(null)

  const record = useCallback((identity: string, raisedAt: number | null) => {
    setRaisedHands((prev) => {
      const next = { ...prev }
      if (raisedAt === null) delete next[identity]
      else next[identity] = raisedAt
      return next
    })
  }, [])

  const setMine = useCallback((raisedAt: number | null) => {
    const id = selfId()
    if (!id) return
    mineRef.current = raisedAt
    setHandRaised(raisedAt !== null)
    record(id, raisedAt)
    void publish({ type: 'hand', raised: raisedAt !== null }).catch(() => undefined)
  }, [publish, record, selfId])

  const toggleHandRaise = useCallback(() => setMine(mineRef.current === null ? Date.now() : null), [setMine])

  /** Lowers my hand if it is up and reports whether it was. */
  const lowerMine = useCallback(() => {
    if (mineRef.current === null) return false
    setMine(null)
    return true
  }, [setMine])

  const receiveHand = useCallback((sender: string, raised: boolean, ageMs = 0) => {
    record(sender, raised ? Date.now() - Math.max(0, ageMs) : null)
  }, [record])

  /** Tells a newcomer (or a host who refreshed) that my hand is still up. */
  const announceMine = useCallback(() => {
    if (mineRef.current === null) return
    void publish({ type: 'hand', raised: true, ageMs: Date.now() - mineRef.current }).catch(() => undefined)
  }, [publish])

  const forget = useCallback((identity: string) => record(identity, null), [record])

  return { raisedHands, handRaised, toggleHandRaise, lowerMine, receiveHand, announceMine, forget }
}
