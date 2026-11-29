import { useEffect, useState } from 'react'
import { readRoomPrefs, saveRoomPrefs } from './roomPrefs'
import type { RoomStateHandle } from './live/useRoomState'
import type { RoomRole } from './roomTypes'

/**
 * The host opens and closes the whiteboard for everyone. Anyone else may hide it on their own
 * screen while it is open, and that choice is remembered.
 */
export function useSharedBoard(inviteCode: string, role: RoomRole, shared: Pick<RoomStateHandle, 'state' | 'change'>) {
  const [hidden, setHidden] = useState(() => readRoomPrefs(inviteCode).boardOpen === false)
  const openForAll = shared.state.board.open
  const isHost = role === 'host'

  // Opening the board anew shows it again to someone who hid the earlier one.
  const [wasOpen, setWasOpen] = useState<boolean | null>(null)
  useEffect(() => {
    if (wasOpen === false && openForAll) {
      setHidden(false)
      saveRoomPrefs(inviteCode, { boardOpen: null })
    }
    setWasOpen(openForAll)
    // Only a change of the room's board matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openForAll])

  const open = openForAll && (isHost || !hidden)
  const toggle = () => {
    if (isHost) { void shared.change({ boardOpen: !openForAll }); return }
    saveRoomPrefs(inviteCode, { boardOpen: !hidden ? false : null })
    setHidden((value) => !value)
  }

  return { open, openForAll, toggle: isHost || openForAll ? toggle : undefined }
}
