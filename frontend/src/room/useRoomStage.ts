import { useEffect, useRef, useState } from 'react'
import { hasRoomPrefs, readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import type { LiveParticipantTile } from './roomTypes'

export type StageView = 'screen' | 'whiteboard' | 'pinned'
export type StageMode = StageView | 'grid'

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
 * What fills the stage for this viewer: a shared screen (their pick, else the latest),
 * the whiteboard, a pinned person, or the grid. A new share or an opened board takes the stage.
 */
export function useRoomStage(tiles: LiveParticipantTile[], boardOpen: boolean, inviteCode = '') {
  const { saved, restoring } = useSavedStage(inviteCode)
  const [view, setView] = useState<StageView>(saved.view)
  const [pinnedId, setPinnedId] = useState<string | null>(saved.pinnedId)
  const [chosenScreenId, setChosenScreenId] = useState<string | null>(saved.screenId)
  const takeStage = (next: StageView) => { if (!restoring()) setView(next) }

  useEffect(() => {
    saveRoomPrefs(inviteCode, { view, pinnedId, screenId: chosenScreenId })
  }, [inviteCode, view, pinnedId, chosenScreenId])

  const screens = tiles.filter((t) => Boolean(t.screenTrack))
  const order = useShareOrder(screens.map((t) => t.identity), () => takeStage('screen'))
  // Declared after the share effect, so the board wins when both appear together.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (boardOpen) takeStage('whiteboard') }, [boardOpen])

  const byId = (id: string | null | undefined) => screens.find((t) => t.identity === id)
  const screenTile = byId(chosenScreenId) ?? byId(order.at(-1)) ?? screens.at(-1) ?? null
  const pinnedTile = tiles.find((t) => t.identity === pinnedId) ?? null

  const available: Record<StageView, boolean> = {
    screen: Boolean(screenTile), whiteboard: boardOpen, pinned: Boolean(pinnedTile),
  }
  const fallback: StageMode = boardOpen ? 'whiteboard' : screenTile ? 'screen' : pinnedTile ? 'pinned' : 'grid'
  const mode: StageMode = available[view] ? view : fallback

  const showScreen = (identity: string) => { setChosenScreenId(identity); setView('screen') }

  /** Tapping the person already on the stage unpins them; anyone else takes the stage. */
  const togglePin = (identity: string) => {
    if (identity === pinnedId && mode === 'pinned') {
      setPinnedId(null)
      setView(boardOpen ? 'whiteboard' : 'screen')
    } else {
      setPinnedId(identity)
      setView('pinned')
    }
  }

  return { mode, screens, screenTile, pinnedTile, pinnedId, togglePin, showScreen, showView: setView }
}

export type RoomStageState = ReturnType<typeof useRoomStage>
