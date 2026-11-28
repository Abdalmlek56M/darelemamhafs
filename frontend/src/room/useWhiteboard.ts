import { useCallback, useRef, useState } from 'react'
import type { RoomDataPacket, RoomRole, WhiteboardStroke } from './roomTypes'

type Publish = (packet: RoomDataPacket) => Promise<void>

const MAX_STROKES = 300

/** The shared whiteboard: the host opens it for everyone; strokes travel as data packets. */
export function useWhiteboard(role: RoomRole, publish: Publish) {
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([])
  const [whiteboardOpen, setWhiteboardOpen] = useState(false)
  const [whiteboardHostActive, setWhiteboardHostActive] = useState(false)
  const strokesRef = useRef<WhiteboardStroke[]>([])
  const openRef = useRef(false)
  strokesRef.current = strokes
  openRef.current = whiteboardOpen

  const send = useCallback((packet: RoomDataPacket) => publish(packet).catch(() => undefined), [publish])
  const append = (stroke: WhiteboardStroke) => setStrokes((prev) => [...prev.slice(-MAX_STROKES), stroke])

  const shareBoard = useCallback(() => {
    void send({ type: 'wb-sync', open: openRef.current, strokes: strokesRef.current })
  }, [send])

  /** The host brings a newcomer up to date. */
  const welcome = useCallback(() => {
    if (role === 'host' && (openRef.current || strokesRef.current.length > 0)) shareBoard()
  }, [role, shareBoard])

  /** Returns true when the packet belonged to the whiteboard. */
  const receive = useCallback((packet: RoomDataPacket) => {
    switch (packet.type) {
      case 'wb-stroke':
        append(packet.stroke)
        setWhiteboardHostActive(true)
        setWhiteboardOpen(true)
        return true
      case 'wb-clear':
        setStrokes([])
        return true
      case 'wb-state':
        setWhiteboardHostActive(packet.open)
        setWhiteboardOpen(packet.open)
        return true
      case 'wb-sync-request':
        if (role === 'host') shareBoard()
        return true
      case 'wb-sync':
        setStrokes(packet.strokes.slice(-MAX_STROKES))
        setWhiteboardHostActive(packet.open)
        if (packet.open) setWhiteboardOpen(true)
        return true
      default:
        return false
    }
  }, [role, shareBoard])

  const toggleWhiteboard = () => {
    const next = !openRef.current
    setWhiteboardOpen(next)
    if (role !== 'host') return
    setWhiteboardHostActive(next)
    void send({ type: 'wb-state', open: next })
    if (next && strokesRef.current.length > 0) void send({ type: 'wb-sync', open: true, strokes: strokesRef.current })
  }

  const addStroke = async (stroke: WhiteboardStroke) => {
    append(stroke)
    await send({ type: 'wb-stroke', stroke })
  }

  const clearWhiteboard = async () => {
    setStrokes([])
    await send({ type: 'wb-clear' })
  }

  return {
    strokes, whiteboardOpen, whiteboardHostActive, setWhiteboardOpen,
    toggleWhiteboard, addStroke, clearWhiteboard, welcome, receive,
  }
}
