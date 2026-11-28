import type { SyntheticEvent } from 'react'

/** The only places where selecting, copying and the long-press menu stay available. */
const TEXT_AREAS = 'input, textarea, .room-chat-item p'

function blockOutsideText(event: SyntheticEvent) {
  const inText = event.target instanceof Element && Boolean(event.target.closest(TEXT_AREAS))
  if (!inText) event.preventDefault()
}

/** Spread on the room shell: no long-press menu and no accidental dragging, like a native app. */
export const roomAppGuards = { onContextMenu: blockOutsideText, onDragStart: blockOutsideText }
