// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyOperations, invert } from './boardStore'
import { livePacket, mergeLive } from './boardPackets'
import { bounds, hits, translate } from './geometry'
import type { BoardItem, BoardOperation, PathShape, Shape } from './model'
import { beginSelect, wordGroup } from './tools'
import { useBoardDocument } from './useBoardDocument'
import { containedRect } from './ScreenAnnotation'
import { isLivePacket, isShape } from './shapeCheck'
import { panBy, toBoard, zoomAt } from './view'
import Whiteboard from './Whiteboard'
import { INITIAL_ROOM_STATE } from '../live/roomState'
import type { LiveApi } from '../live/liveApi'
import type { Board } from './useBoard'

afterEach(() => cleanup())

const path = (points: number[], group?: string): PathShape => ({ type: 'path', tool: 'pen', color: '#000', width: 4, points, group })
const item = (id: string, data: Shape, author = 'me'): BoardItem => ({ id, layer: 'board', author, position: 1, data })
const put = (id: string, data: Shape): BoardOperation => ({ op: 'put', id, layer: 'board', data })

describe('infinite board view', () => {
  it('pans and zooms anywhere, keeping the point under the finger', () => {
    const far = panBy({ scale: 1, x: 0, y: 0 }, 90_000, 90_000)
    expect(far).toEqual({ scale: 1, x: -90_000, y: -90_000 })
    const zoomed = zoomAt(far, 2, { x: 100, y: 100 })
    expect(toBoard(zoomed, { x: 100, y: 100 })).toEqual(toBoard(far, { x: 100, y: 100 }))
  })

  it('lays annotations exactly over the shared picture', () => {
    expect(containedRect({ width: 800, height: 800 }, { width: 1600, height: 900 })).toEqual({ left: 0, top: 175, width: 800, height: 450 })
  })
})

describe('board objects', () => {
  it('moves, hit-tests and selects a word written together as one piece', () => {
    const items = [item('a', path([0, 0, 10, 10], 'w')), item('b', path([20, 0, 30, 10], 'w')), item('c', path([500, 500, 510, 510]))]
    expect(bounds(translate(items[0].data, 5, 5))).toMatchObject({ x: 3, y: 3 })
    expect(hits(items[0].data, { x: 5, y: 5 }, 2)).toBe(true)
    expect(beginSelect(items, [], { x: 5, y: 5 }, 3).selected.map((i) => i.id)).toEqual(['a', 'b'])
    expect(beginSelect(items, [], { x: 200, y: 200 }, 3).drag.kind).toBe('marquee')
  })

  it('joins strokes written soon after and close by', () => {
    const first = { group: 'g', box: { x: 0, y: 0, width: 20, height: 20 }, at: 1000 }
    expect(wordGroup(first, { x: 30, y: 0, width: 10, height: 10 }, 1500, 'n')).toBe('g')
    expect(wordGroup(first, { x: 30, y: 0, width: 10, height: 10 }, 9000, 'n')).toBe('n')
    expect(wordGroup(first, { x: 900, y: 0, width: 10, height: 10 }, 1500, 'n')).toBe('n')
  })

  it('can undo adding, moving and deleting', () => {
    const before = new Map([['a', item('a', path([0, 0]))]])
    const ops: BoardOperation[] = [put('b', path([1, 1])), { op: 'delete', id: 'a' }]
    const after = applyOperations(before, ops, 'me')
    expect([...after.keys()]).toEqual(['b'])
    expect([...applyOperations(after, invert(before, ops), 'me').keys()]).toEqual(['a'])
  })

  it('streams a stroke in pieces and rebuilds it on the other side', () => {
    const first = livePacket('board', 's', path([1, 1, 2, 2]), 0)
    const second = livePacket('board', 's', path([1, 1, 2, 2, 3, 3]), first.sent)
    expect(second.packet).toMatchObject({ from: 4, data: { points: [3, 3] } })
    const a = mergeLive(undefined, path([1, 1, 2, 2]), 0)
    expect((mergeLive(a, path([3, 3]), 4) as PathShape).points).toEqual([1, 1, 2, 2, 3, 3])
  })
})

describe('drawing received from others', () => {
  it('draws only what is complete', () => {
    expect(isShape(path([1, 1]))).toBe(true)
    for (const broken of [
      null, { type: 'path', tool: 'pen', color: '#000', width: 4 }, path([1]), { ...path([1, 1]), width: 'x' },
      { type: 'rect', color: '#000', width: 4, x1: 0, y1: 0, x2: 9 }, { type: 'script' },
    ]) expect(isShape(broken)).toBe(false)
    expect(isLivePacket({ type: 'wb-laser', layer: 'board', x: Number.NaN, y: 0 })).toBe(false)
    expect(isLivePacket({ type: 'wb-live', layer: 'board', id: 's', from: -1, data: path([1, 1]) })).toBe(false)
  })
})

describe('saving the board', () => {
  const api = (saveBoard: LiveApi['saveBoard']) => ({
    saveBoard, readBoard: vi.fn(async () => ({ rev: 0, objects: [] })), clearBoard: vi.fn(),
  }) as unknown as LiveApi
  const self = () => 'me'
  const host = () => true

  it('shows a change at once and takes it back when the server refuses it', async () => {
    let refuse: (reason: Error) => void = () => undefined
    const onError = vi.fn()
    const server = api(vi.fn(() => new Promise<{ rev: number }>((_, reject) => { refuse = reject })))
    const { result } = renderHook(() => useBoardDocument(server, self, onError))
    act(() => result.current.perform([put('a', path([1, 1]))]))
    expect(result.current.items.has('a')).toBe(true)
    await act(async () => { refuse(new Error('المضيف لم يسمح لك بهذا على السبورة.')) })
    expect(result.current.items.has('a')).toBe(false)
    expect(onError).toHaveBeenCalled()
  })

  it('keeps an accepted change, and the host restores it under the same id', async () => {
    const save = vi.fn(async () => ({ rev: 1 }))
    const server = api(save)
    const { result } = renderHook(() => useBoardDocument(server, self, vi.fn(), host))
    await act(async () => { result.current.perform([put('a', path([1, 1]))]) })
    await act(async () => { result.current.undo() })
    expect(result.current.items.has('a')).toBe(false)
    await act(async () => { result.current.redo() })
    expect(result.current.items.has('a')).toBe(true)
    expect(save).toHaveBeenCalledTimes(3)
  })

  it('gives a participant their redone and undeleted drawing back as a new object', async () => {
    const saved: BoardOperation[][] = []
    const server = api(vi.fn(async (ops: BoardOperation[]) => { saved.push(ops); return { rev: saved.length } }))
    const { result } = renderHook(() => useBoardDocument(server, self, vi.fn()))
    await act(async () => { result.current.perform([put('a', path([1, 1]))]) })
    await act(async () => { result.current.undo() })
    await act(async () => { result.current.redo() })
    const [again] = [...result.current.items.keys()]
    expect(again).not.toBe('a')
    // The history follows the object to its new id.
    await act(async () => { result.current.undo() })
    expect(saved.at(-1)).toEqual([{ op: 'delete', id: again }])
    expect(result.current.items.size).toBe(0)

    await act(async () => { result.current.perform([put('b', path([2, 2]))]) })
    await act(async () => { result.current.perform([{ op: 'delete', id: 'b' }]) })
    await act(async () => { result.current.undo() })
    expect(saved.at(-1)?.[0]).toMatchObject({ op: 'put' })
    expect(saved.at(-1)?.[0].id).not.toBe('b')
  })

  it('cannot undo a participant back into what someone else removed', async () => {
    const save = vi.fn(async () => ({ rev: 1 }))
    const server = api(save)
    const { result } = renderHook(() => useBoardDocument(server, self, vi.fn()))
    await act(async () => { result.current.perform([put('a', path([1, 1]))]) })
    await act(async () => { result.current.perform([put('a', path([5, 5]))]) })
    await act(async () => {
      result.current.receive({ type: 'board', rev: 1, objects: [
        { id: 'a', layer: 'board', author: 'me', position: 1, data: path([5, 5]), deleted: true },
      ] })
    })
    expect(result.current.canUndo).toBe(false)
    await act(async () => { result.current.undo() })
    expect(result.current.items.size).toBe(0)
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('reads what it missed when a message skips a revision', async () => {
    const server = api(vi.fn())
    const { result } = renderHook(() => useBoardDocument(server, self, vi.fn()))
    await act(async () => { result.current.receive({ type: 'board', rev: 5, objects: [] }) })
    expect(server.readBoard).toHaveBeenCalledWith(0)
  })
})

describe('whiteboard controls', () => {
  const board = {
    layer: () => [], saved: () => [], lasers: new Map(), images: { source: () => null, loaded: 0 },
    clear: vi.fn(), perform: vi.fn(), finish: vi.fn(), stream: vi.fn(), point: vi.fn(), selfId: () => 'me',
    canUndo: false, canRedo: false, undo: vi.fn(), redo: vi.fn(),
  } as unknown as Board
  const view = (props: { isHost: boolean; canDraw: boolean; canAddFiles?: boolean }) => render(
    <Whiteboard board={board} state={INITIAL_ROOM_STATE} canAddFiles={false} onChange={vi.fn()} onNotice={vi.fn()} {...props} />,
  )

  it('offers tools only to someone allowed to draw', () => {
    view({ isHost: false, canDraw: false })
    expect(screen.queryByRole('toolbar')).toBeNull()
    expect(screen.queryByRole('button', { name: 'مسح السبورة' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('عندما يسمح لك المضيف')
  })

  it('gives the host every tool and asks before clearing', () => {
    view({ isHost: true, canDraw: true, canAddFiles: true })
    for (const name of ['قلم', 'قلم تظليل', 'ممحاة العناصر', 'ممحاة المساحة', 'نص', 'خط', 'سهم', 'مستطيل', 'دائرة', 'تحديد ونقل', 'مؤشر ليزر']) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    expect(screen.getByText('صورة / PDF')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'مسح السبورة' }))
    expect(board.clear).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد المسح' }))
    expect(board.clear).toHaveBeenCalledWith('board')
  })
})
