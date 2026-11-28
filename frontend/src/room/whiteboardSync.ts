import type { RoomDataPacket, WhiteboardStroke } from './roomTypes'

/** LiveKit drops data packets much larger than this. */
export const MAX_SYNC_BYTES = 12_000

/**
 * The whole drawing as packets that each fit on the wire. The first replaces what the receiver
 * has; the following ones add to it. Packets arrive in the order they were sent.
 */
export function syncPackets(open: boolean, strokes: WhiteboardStroke[]): RoomDataPacket[] {
  const encoder = new TextEncoder()
  const groups: WhiteboardStroke[][] = [[]]
  let used = 0
  for (const stroke of strokes) {
    const bytes = encoder.encode(JSON.stringify(stroke)).length + 1
    if (used + bytes > MAX_SYNC_BYTES && groups[groups.length - 1].length > 0) {
      groups.push([])
      used = 0
    }
    groups[groups.length - 1].push(stroke)
    used += bytes
  }
  return groups.map((group, index) => ({ type: 'wb-sync', open, strokes: group, ...(index > 0 ? { append: true } : {}) }))
}
