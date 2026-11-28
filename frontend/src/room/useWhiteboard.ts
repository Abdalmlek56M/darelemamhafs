import { useCallback, useRef, useState } from 'react'
import { readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import type { RoomDataPacket, RoomRole, WhiteboardStroke } from './roomTypes'
import { syncPackets } from './whiteboardSync'

type Publish = (packet: RoomDataPacket) => Promise<void>

export const MAX_STROKES = 800

/** The shared whiteboard: the host opens it for everyone; strokes travel as data packets. */
export function useWhiteboard(inviteCode: string, role: RoomRole, publish: Publish) {
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([])
  const [whiteboardOpen, setWhiteboardOpen] = useState(false)
  const [whiteboardHostActive, setWhiteboardHostActive] = useState(false)
  const strokesRef = useRef<WhiteboardStroke[]>([])
  const openRef = useRef(false)
  const keepClosedRef = useRef(false)
  strokesRef.current = strokes
  openRef.current = whiteboardOpen

  const send = useCallback((packet: RoomDataPacket) => publish(packet).catch(() => undefined), [publish])
  const append = (stroke: WhiteboardStroke) => setStrokes((prev) => [...prev.slice(-MAX_STROKES), stroke])

  const shareBoard = useCallback((open: boolean = openRef.current) => {
    for (const packet of syncPackets(open, strokesRef.current)) void send(packet)
  }, [send])

  /** The host brings a newcomer up to date. */
  const welcome = useCallback(() => {
    if (role === 'host' && (openRef.current || strokesRef.current.length > 0)) shareBoard()
  }, [role, shareBoard])

  /** Opening or closing the board is the user's choice, so it is remembered. */
  const chooseOpen = useCallback((open: boolean) => {
    keepClosedRef.current = false
    setWhiteboardOpen(open)
    saveRoomPrefs(inviteCode, { boardOpen: open })
  }, [inviteCode])

  /** After (re)joining: a returning host reopens the board; everyone asks for its drawing. */
  const restore = useCallback(() => {
    const saved = readRoomPrefs(inviteCode).boardOpen
    keepClosedRef.current = role !== 'host' && saved === false
    const reopen = role === 'host' && saved === true
    if (reopen) {
      setWhiteboardOpen(true)
      setWhiteboardHostActive(true)
      void send({ type: 'wb-state', open: true })
    }
    if (reopen || role !== 'host') void send({ type: 'wb-sync-request' })
  }, [inviteCode, role, send])

  /** Returns true when the packet belonged to the whiteboard. */
  const receive = useCallback((packet: RoomDataPacket, fromHost = false) => {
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
        keepClosedRef.current = false
        setWhiteboardHostActive(packet.open)
        setWhiteboardOpen(packet.open)
        return true
      case 'wb-sync-request':
        // A host who refreshed lost the drawing; anyone who still has it hands it back.
        if (role === 'host') shareBoard()
        else if (fromHost && strokesRef.current.length > 0) shareBoard(true)
        return true
      case 'wb-sync':
        setStrokes((prev) => {
          if (!packet.append) return packet.strokes.slice(-MAX_STROKES)
          const known = new Set(prev.map((stroke) => stroke.id))
          return [...prev, ...packet.strokes.filter((stroke) => !known.has(stroke.id))].slice(-MAX_STROKES)
        })
        setWhiteboardHostActive(packet.open)
        if (packet.open && !keepClosedRef.current) setWhiteboardOpen(true)
        return true
      default:
        return false
    }
  }, [role, shareBoard])

  const toggleWhiteboard = () => {
    const next = !openRef.current
    chooseOpen(next)
    if (role !== 'host') return
    setWhiteboardHostActive(next)
    void send({ type: 'wb-state', open: next })
    if (next && strokesRef.current.length > 0) shareBoard(true)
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
    strokes, whiteboardOpen, whiteboardHostActive, setWhiteboardOpen: chooseOpen,
    toggleWhiteboard, addStroke, clearWhiteboard, welcome, restore, receive,
  }
}
