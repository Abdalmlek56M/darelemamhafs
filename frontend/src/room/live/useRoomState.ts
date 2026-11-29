import { useCallback, useRef, useState } from 'react'
import type { LiveApi } from './liveApi'
import { INITIAL_ROOM_STATE, readRoomState, type RoomStateChange, type VersionedRoomState } from './roomState'

/**
 * The shared room state on this device. It arrives from the server when connecting and through
 * the room's metadata afterwards; an older copy never replaces a newer one.
 */
export function useRoomState(api: LiveApi, onError: (message: string) => void) {
  const [state, setState] = useState(INITIAL_ROOM_STATE)
  const [loaded, setLoaded] = useState(false)
  const versionRef = useRef(0)
  const stateRef = useRef(state)
  stateRef.current = state

  const accept = useCallback((incoming: VersionedRoomState) => {
    if (incoming.version < versionRef.current) return
    versionRef.current = incoming.version
    const next = readRoomState(incoming.state)
    stateRef.current = next
    setState(next)
    setLoaded(true)
  }, [])

  const acceptMetadata = useCallback((metadata: string | undefined) => {
    if (!metadata) return
    try {
      const parsed = JSON.parse(metadata) as VersionedRoomState
      if (typeof parsed.version === 'number') accept(parsed)
    } catch { /* not ours */ }
  }, [accept])

  const refresh = useCallback(() => api.getState().then(accept).catch(() => undefined), [api, accept])

  /** The host's controls. */
  const change = useCallback((patch: RoomStateChange) => api.changeState(patch)
    .then(accept)
    .catch((error: unknown) => onError(error instanceof Error ? error.message : 'تعذر تنفيذ الإجراء.')),
  [api, accept, onError])

  return { state, loaded, stateRef, acceptMetadata, refresh, change }
}

export type RoomStateHandle = ReturnType<typeof useRoomState>
