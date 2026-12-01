import type { BoardItem, BoardObject, BoardOperation } from './model'

/** Objects by id. A new map is returned whenever something changes. */
export type Items = ReadonlyMap<string, BoardItem>

export function applyObjects(items: Items, objects: BoardObject[]): Items {
  const next = new Map(items)
  for (const { deleted, ...item } of objects) {
    if (deleted) next.delete(item.id)
    else next.set(item.id, item)
  }
  return next
}

/** The effect of this device's own operations, shown before the server confirms them. */
export function applyOperations(items: Items, ops: BoardOperation[], author: string): Items {
  const next = new Map(items)
  let position = Math.max(0, ...[...items.values()].map((item) => item.position))
  for (const op of ops) {
    if (op.op === 'delete') next.delete(op.id)
    else {
      const known = next.get(op.id)
      position += 1
      next.set(op.id, {
        id: op.id, layer: known?.layer ?? op.layer, author: known?.author ?? author,
        position: known?.position ?? position, data: op.data,
      })
    }
  }
  return next
}

/** The operations that take the board back to how it was before `ops`. */
export function invert(items: Items, ops: BoardOperation[]): BoardOperation[] {
  return [...ops].reverse().flatMap((op): BoardOperation[] => {
    const before = items.get(op.id)
    if (before) return [{ op: 'put', id: before.id, layer: before.layer, data: before.data }]
    return op.op === 'put' ? [{ op: 'delete', id: op.id }] : []
  })
}

export const itemsOnLayer = (items: Items, layer: string): BoardItem[] =>
  [...items.values()].filter((item) => item.layer === layer).sort((a, b) => a.position - b.position)

export type Step = { undo: BoardOperation[]; redo: BoardOperation[] }
export type History = { done: Step[]; undone: Step[] }

export const emptyHistory = (): History => ({ done: [], undone: [] })

const mapOps = (history: History, change: (ops: BoardOperation[]) => BoardOperation[]): History => {
  const steps = (list: Step[]) => list
    .map((step) => ({ undo: change(step.undo), redo: change(step.redo) }))
    .filter((step) => step.undo.length > 0 || step.redo.length > 0)
  return { done: steps(history.done), undone: steps(history.undone) }
}

/** Drops what can no longer be undone or redone, because someone else removed the object. */
export const forget = (history: History, ids: ReadonlySet<string>): History =>
  mapOps(history, (ops) => ops.filter((op) => !ids.has(op.id)))

/**
 * Only the host may bring a deleted object back under its id. Everyone else gets their own
 * undone or redone drawing back as a new object, and the history follows it there.
 */
export function asNewObjects(history: History, ops: BoardOperation[], present: Items, newId: () => string) {
  const ids = new Map(ops.flatMap((op): [string, string][] =>
    op.op === 'put' && !present.has(op.id) ? [[op.id, newId()]] : []))
  const rename = (list: BoardOperation[]) => list.map((op) => ({ ...op, id: ids.get(op.id) ?? op.id }))
  return { history: mapOps(history, rename), ops: rename(ops) }
}
export const record = (history: History, step: Step): History =>
  ({ done: [...history.done.slice(-49), step], undone: [] })

export function undoStep(history: History): { history: History; ops: BoardOperation[] } {
  const step = history.done.at(-1)
  if (!step) return { history, ops: [] }
  return { history: { done: history.done.slice(0, -1), undone: [...history.undone, step] }, ops: step.undo }
}

export function redoStep(history: History): { history: History; ops: BoardOperation[] } {
  const step = history.undone.at(-1)
  if (!step) return { history, ops: [] }
  return { history: { done: [...history.done, step], undone: history.undone.slice(0, -1) }, ops: step.redo }
}
