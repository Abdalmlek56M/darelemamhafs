import { useState, type ChangeEvent } from 'react'
import { PLACED_WIDTH, preparePictures } from './assets'
import { backgroundColor } from './background'
import { BOARD_LAYER, newItemId, type BoardOperation } from './model'
import { exportPng } from './render'
import type { Board } from './useBoard'
import type { Size, View } from './view'

/** Putting pictures and PDF pages on the board, and saving the board as a picture. */
export function useBoardFiles(board: Board, viewport: { view: View; size: Size; hold: () => void }, onNotice: (message: string) => void) {
  const [busy, setBusy] = useState(false)

  const add = async (file: File) => {
    setBusy(true)
    try {
      const pictures = await preparePictures(file)
      const { view, size } = viewport
      viewport.hold()
      const centre = { x: view.x + size.width / 2 / view.scale, y: view.y + size.height / 2 / view.scale }
      let top = centre.y - 200
      for (const picture of pictures) {
        const assetId = await board.uploadImage(picture.blob)
        const h = Math.round((PLACED_WIDTH * picture.height) / picture.width)
        const op: BoardOperation = {
          op: 'put', id: newItemId(), layer: BOARD_LAYER,
          data: { type: 'image', assetId, x: Math.round(centre.x - PLACED_WIDTH / 2), y: Math.round(top), w: PLACED_WIDTH, h },
        }
        board.perform([op])
        top += h + 40
      }
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'تعذر إضافة الملف.')
    } finally {
      setBusy(false)
    }
  }

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void add(file)
  }

  const download = async (background: string) => {
    const shapes = board.saved(BOARD_LAYER).map((item) => item.data)
    const blob = await exportPng(shapes, board.images.source, backgroundColor(background))
    if (!blob) { onNotice('تعذر حفظ السبورة كصورة.'); return }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'whiteboard.png'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }

  return { busy, onPick, download }
}
