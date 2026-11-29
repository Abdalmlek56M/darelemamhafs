import { useCallback, useMemo, useRef, useState } from 'react'
import type { LiveApi } from '../live/liveApi'
import { applyObjects, applyOperations, emptyHistory, invert, record, redoStep, undoStep, type History, type Items } from './boardStore'
import type { BoardMessage } from './boardPackets'
import type { BoardOperation } from './model'

export const MAX_BATCH = 200

/**
 * The saved drawing as this device knows it: what the server confirmed, plus this device's
 * changes still being saved. A refused change simply falls away.
 */
export function useBoardDocument(api: LiveApi, selfId: () => string, onError: (message: string) => void) {
  const [confirmed, setConfirmed] = useState<Items>(() => new Map())
  const [pending, setPending] = useState<BoardOperation[]>([])
  const [history, setHistory] = useState<History>(emptyHistory)
  const items = useMemo(() => applyOperations(confirmed, pending, selfId()), [confirmed, pending, selfId])

  const revRef = useRef(0)
  const queueRef = useRef<BoardOperation[]>([])
  const savingRef = useRef(false)
  const syncingRef = useRef<Promise<void> | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const historyRef = useRef(history)
  historyRef.current = history

  /** Fetches whatever this device has not seen. */
  const sync = useCallback((): Promise<void> => {
    syncingRef.current ??= (async () => {
      const since = revRef.current
      const changes = await api.readBoard(since)
      revRef.current = Math.max(revRef.current, changes.rev)
      setConfirmed((current) => applyObjects(since === 0 ? new Map() : current, changes.objects))
    })().catch(() => undefined).finally(() => { syncingRef.current = null })
    return syncingRef.current
  }, [api])

  const receive = useCallback((message: BoardMessage) => {
    if (message.rev <= revRef.current) return
    const { objects } = message
    if (!objects || message.rev !== revRef.current + 1) { void sync(); return }
    revRef.current = message.rev
    setConfirmed((current) => applyObjects(current, objects))
  }, [sync])

  /** Saves one batch at a time, so the server applies them in the order they were made. */
  const flush = useCallback(async () => {
    if (savingRef.current) return
    savingRef.current = true
    while (queueRef.current.length > 0) {
      const batch = queueRef.current.slice(0, MAX_BATCH)
      try {
        await api.saveBoard(batch)
        setConfirmed((current) => applyOperations(current, batch, selfId()))
      } catch (error) {
        onError(error instanceof Error ? error.message : 'تعذر حفظ التعديل على السبورة.')
      }
      queueRef.current = queueRef.current.slice(batch.length)
      setPending(queueRef.current)
    }
    savingRef.current = false
  }, [api, onError, selfId])

  const send = useCallback((ops: BoardOperation[]) => {
    if (ops.length === 0) return
    queueRef.current = [...queueRef.current, ...ops]
    itemsRef.current = applyOperations(itemsRef.current, ops, selfId())
    setPending(queueRef.current)
    void flush()
  }, [flush, selfId])

  /** A change the user made: it can be undone. */
  const perform = useCallback((ops: BoardOperation[]) => {
    if (ops.length === 0) return
    const undo = invert(itemsRef.current, ops)
    setHistory((current) => record(current, { undo, redo: ops }))
    send(ops)
  }, [send])

  const step = useCallback((move: typeof undoStep) => {
    const { history: next, ops } = move(historyRef.current)
    historyRef.current = next
    setHistory(next)
    send(ops)
  }, [send])

  const clear = useCallback((layer: string) => {
    setHistory(emptyHistory())
    void api.clearBoard(layer).then(sync).catch((error: unknown) =>
      onError(error instanceof Error ? error.message : 'تعذر مسح السبورة.'))
  }, [api, sync, onError])

  return {
    items, sync, receive, perform, clear,
    undo: () => step(undoStep), redo: () => step(redoStep),
    canUndo: history.done.length > 0, canRedo: history.undone.length > 0,
  }
}
