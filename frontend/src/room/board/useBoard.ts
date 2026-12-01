import { useCallback, useMemo } from 'react'
import type { LiveApi } from '../live/liveApi'
import { itemsOnLayer } from './boardStore'
import type { BoardMessage, LivePacket } from './boardPackets'
import { useBoardDocument } from './useBoardDocument'
import { useBoardImages } from './useBoardImages'
import { useBoardLive, type Sender } from './useBoardLive'
import type { BoardItem } from './model'

type Params = {
  api: LiveApi
  selfId: () => string
  publish: (packet: LivePacket) => Promise<unknown>
  allowed: (sender: Sender, layer: string) => boolean
  onError: (message: string) => void
  /** Only the host may restore deleted objects. */
  canRestore: () => boolean
}

/** One board engine for the whiteboard and for drawing over shared screens (separate layers). */
export function useBoard({ api, selfId, publish, allowed, onError, canRestore }: Params) {
  const document = useBoardDocument(api, selfId, onError, canRestore)
  const live = useBoardLive({ publish, allowed })
  const images = useBoardImages(api)
  const { receive: receiveSaved } = document
  const { confirm, previews, receive: receiveLive } = live

  const receive = useCallback((message: BoardMessage) => {
    if (message.objects) confirm(message.objects.map((object) => object.id))
    receiveSaved(message)
  }, [confirm, receiveSaved])

  /** What a layer shows: saved objects, with anything still in progress above them. */
  const layer = useCallback((name: string): BoardItem[] => {
    const saved = itemsOnLayer(document.items, name)
    const drawing = [...previews.values()]
      .filter((preview) => preview.layer === name && !document.items.has(preview.id))
      .map((preview) => ({ id: preview.id, layer: name, author: '', position: Number.MAX_SAFE_INTEGER, data: preview.data }))
    return [...saved, ...drawing]
  }, [document.items, previews])

  return useMemo(() => ({
    ...document, receive, receiveLive, layer, images,
    saved: (name: string) => itemsOnLayer(document.items, name),
    stream: live.stream, finish: live.finish, point: live.point, lasers: live.lasers, selfId,
    uploadImage: api.uploadImage,
  }), [api, document, receive, receiveLive, layer, images, live, selfId])
}

export type Board = ReturnType<typeof useBoard>
