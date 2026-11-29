import { useEffect, useRef, useState } from 'react'
import { hasRoomPrefs, readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import type { RoomPin } from './live/roomState'
import type { LiveParticipantTile } from './roomTypes'

/** `room` is what the host pinned for everyone; `pinned` is this viewer's own focus. */
export type StageView = 'screen' | 'whiteboard' | 'pinned' | 'room' | 'grid'
export type StageMode = StageView

/** Shares and boards that are already running when someone returns arrive within this window. */
export const RESTORE_GRACE_MS = 5000

/** The saved stage of this room, and whether newly arriving content may still take it over. */
function useSavedStage(inviteCode: string) {
  const [saved] = useState(() => ({ ...readRoomPrefs(inviteCode), found: hasRoomPrefs(inviteCode), at: Date.now() }))
  const restoring = () => saved.found && Date.now() - saved.at < RESTORE_GRACE_MS
  return { saved, restoring }
}

/** Screen sharers in the order their shares appeared (the last one is the latest). */
function useShareOrder(sharing: string[], onNewShare: () => void) {
  const [order, setOrder] = useState<string[]>([])
  const knownRef = useRef<string[]>([])
  const key = sharing.join('|')

  useEffect(() => {
    const kept = knownRef.current.filter((id) => sharing.includes(id))
    const added = sharing.filter((id) => !kept.includes(id))
    knownRef.current = [...kept, ...added]
    setOrder(knownRef.current)
    if (added.length > 0) onNewShare()
    // `key` stands for the list; the callback only calls state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return order
}

/**
 * What fills the stage for this viewer. The host's pin takes everyone's stage when it changes;
 * afterwards each viewer may look elsewhere without affecting anyone. Unpinning returns
 * everyone to the grid. A new share or an opened board also takes the stage.
 * `roomPin` is undefined until the room's state has arrived.
 */
export function useRoomStage(
  tiles: LiveParticipantTile[], boardOpen: boolean, inviteCode = '', roomPin?: RoomPin | null,
) {
  const { saved, restoring } = useSavedStage(inviteCode)
  const [view, setView] = useState<StageView>(saved.view)
  const [pinnedId, setPinnedId] = useState<string | null>(saved.pinnedId)
  const [chosenScreenId, setChosenScreenId] = useState<string | null>(saved.screenId)
  const pinKey = roomPin === undefined ? undefined : roomPin ? `${roomPin.kind}:${roomPin.identity}` : ''
  const seenPinRef = useRef(saved.pinKey)
  const takeStage = (next: StageView) => { if (!restoring()) setView(next) }

  const screens = tiles.filter((t) => Boolean(t.screenTrack))
  const order = useShareOrder(screens.map((t) => t.identity), () => takeStage('screen'))
  // A board seen closed while in the room is opened anew later: that is not part of restoring.
  const seenClosedRef = useRef(false)
  // Declared after the share effect, so the board wins when both appear together.
  useEffect(() => {
    if (!boardOpen) seenClosedRef.current ||= roomPin !== undefined
    else if (seenClosedRef.current) setView('whiteboard')
    else takeStage('whiteboard')
    // The stage moves only when the board opens or the room's state first arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardOpen, roomPin === undefined])
  // Declared last: the pin for everyone wins over a new share or board.
  useEffect(() => {
    if (pinKey === undefined || pinKey === seenPinRef.current) return
    seenPinRef.current = pinKey
    setPinnedId(null)
    setView(pinKey ? 'room' : 'grid')
  }, [pinKey])

  useEffect(() => {
    saveRoomPrefs(inviteCode, { view, pinnedId, screenId: chosenScreenId, pinKey: seenPinRef.current })
  }, [inviteCode, view, pinnedId, chosenScreenId, pinKey])

  const byId = (id: string | null | undefined) => screens.find((t) => t.identity === id)
  const screenTile = byId(chosenScreenId) ?? byId(order.at(-1)) ?? screens.at(-1) ?? null
  const pinnedTile = tiles.find((t) => t.identity === pinnedId) ?? null
  const roomPinTile = roomPin ? tiles.find((t) => t.identity === roomPin.identity) ?? null : null
  const roomPinShowsScreen = roomPin?.kind === 'screen' && Boolean(roomPinTile?.screenTrack)

  const available: Record<StageView, boolean> = {
    screen: Boolean(screenTile), whiteboard: boardOpen, pinned: Boolean(pinnedTile),
    room: Boolean(roomPinTile), grid: true,
  }
  const fallback: StageMode = roomPinTile ? 'room'
    : boardOpen ? 'whiteboard' : screenTile ? 'screen' : pinnedTile ? 'pinned' : 'grid'
  const mode: StageMode = available[view] ? view : fallback

  const showScreen = (identity: string) => { setChosenScreenId(identity); setView('screen') }

  /** My own focus: tapping the person already focused goes back to what everyone sees. */
  const togglePin = (identity: string) => {
    if (identity === pinnedId && mode === 'pinned') {
      setPinnedId(null)
      setView(roomPinTile ? 'room' : boardOpen ? 'whiteboard' : screenTile ? 'screen' : 'grid')
    } else {
      setPinnedId(identity)
      setView('pinned')
    }
  }

  return {
    mode, screens, screenTile, pinnedTile, pinnedId, togglePin, showScreen, showView: setView,
    roomPin: roomPin ?? null, roomPinTile, roomPinShowsScreen,
  }
}

export type RoomStageState = ReturnType<typeof useRoomStage>
