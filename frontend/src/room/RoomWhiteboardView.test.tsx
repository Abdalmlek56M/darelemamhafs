// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomWhiteboard from './RoomWhiteboard'
import { useWhiteboard } from './useWhiteboard'
import { TOOLBAR_SPACE, useWhiteboardView } from './useWhiteboardView'
import { MAX_STROKE_VALUES } from './useWhiteboardGestures'
import { MAX_SYNC_BYTES, syncPackets } from './whiteboardSync'
import { contentBox, fitView, HOME, MAX_SCALE, panBy, pinch, toBoard, WORLD, zoomAt, type Point } from './whiteboardView'
import type { RoomDataPacket, WhiteboardStroke } from './roomTypes'

afterEach(cleanup)

// jsdom has no PointerEvent, so without this the pointer id and position would be dropped.
class TestPointerEvent extends MouseEvent {
  pointerId: number
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerId = init.pointerId ?? 0
  }
}
window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent

const size = { width: 600, height: 400 }
const start = fitView(HOME, size)
const stroke = (id: string, values = 40): WhiteboardStroke =>
  ({ id, color: '#fff', width: 3, points: Array.from({ length: values }, (_, i) => 1000 + i) })

describe('board view', () => {
  it('starts on the middle of a sheet much larger than the screen', () => {
    expect(start.scale).toBe(0.5)
    expect(toBoard(start, { x: 0, y: 0 })).toEqual({ x: HOME.x, y: HOME.y })
    expect(WORLD.width).toBeGreaterThanOrEqual(HOME.width * 3)
  })

  it('zooms around the pointer and stops at the limits', () => {
    const anchor = { x: 150, y: 100 }
    const zoomed = zoomAt(start, 2, anchor, size)
    expect(zoomed.scale).toBe(1)
    expect(toBoard(zoomed, anchor)).toEqual(toBoard(start, anchor))
    expect(zoomAt(start, 1000, anchor, size).scale).toBe(MAX_SCALE)
  })

  it('pans in every direction without ever losing the sheet', () => {
    const moved = panBy(start, -100, 50, size)
    expect(moved.x).toBe(start.x + 200)
    expect(moved.y).toBe(start.y - 100)
    const far = panBy(start, -1e6, -1e6, size)
    expect(toBoard(far, { x: 300, y: 200 })).toEqual({ x: WORLD.width, y: WORLD.height })
  })

  it('pinches: spreading two fingers zooms and keeps the point between them', () => {
    const before: [Point, Point] = [{ x: 250, y: 200 }, { x: 350, y: 200 }]
    const after: [Point, Point] = [{ x: 200, y: 200 }, { x: 400, y: 200 }]
    const result = pinch(start, before, after, size)
    expect(result.scale).toBe(1)
    expect(toBoard(result, { x: 300, y: 200 })).toEqual(toBoard(start, { x: 300, y: 200 }))
  })

  it('widens "show everything" to take in drawing outside the starting area', () => {
    const box = contentBox([{ id: 'a', color: '#fff', width: 3, points: [100, 100, 3500, 2300] }])
    expect(box.x).toBeLessThanOrEqual(100)
    expect(box.x + box.width).toBeGreaterThanOrEqual(3500)
  })
})

describe('board controls', () => {
  it('shows the whole drawing above the floating toolbar', () => {
    const drawing = [{ id: 'a', color: '#fff', width: 3, points: [0, 0, 3600, 2400] }]
    const { result } = renderHook(() => useWhiteboardView(null, drawing))
    const { view, size: area } = result.current
    const bottom = (contentBox(drawing).y + contentBox(drawing).height - view.y) * view.scale
    expect(bottom).toBeLessThanOrEqual(area.height - TOOLBAR_SPACE + 0.5)
  })

  const setup = (role: 'host' | 'participant') => {
    const onAddStroke = vi.fn()
    render(<RoomWhiteboard role={role} strokes={[]} onAddStroke={onAddStroke} onClear={vi.fn()} />)
    const canvas = screen.getByLabelText(/لوحة الرسم/)
    const zoom = () => screen.getByLabelText('نسبة التكبير').textContent
    const drag = (id: number, from: Point, to: Point) => {
      fireEvent.pointerDown(canvas, { pointerId: id, clientX: from.x, clientY: from.y, button: 0 })
      fireEvent.pointerMove(canvas, { pointerId: id, clientX: to.x, clientY: to.y })
      fireEvent.pointerUp(canvas, { pointerId: id, clientX: to.x, clientY: to.y })
    }
    return { onAddStroke, canvas, zoom, drag }
  }

  it('zooms with the buttons and the wheel, and "show everything" puts it back', () => {
    const { canvas, zoom } = setup('participant')
    const initial = zoom()
    fireEvent.click(screen.getByRole('button', { name: 'تكبير' }))
    expect(zoom()).not.toBe(initial)
    fireEvent.click(screen.getByRole('button', { name: /إظهار الكل/ }))
    expect(zoom()).toBe(initial)
    fireEvent.wheel(canvas, { deltaY: 100 })
    expect(Number.parseInt(zoom()!, 10)).toBeLessThan(Number.parseInt(initial!, 10))
  })

  it('never lets a viewer draw: dragging only moves their own view', () => {
    const { onAddStroke, drag } = setup('participant')
    drag(1, { x: 10, y: 10 }, { x: 80, y: 60 })
    expect(onAddStroke).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'القلم' })).toBeNull()
  })

  it('draws in board units with the pen, and not with the hand tool', () => {
    const { onAddStroke, drag } = setup('host')
    drag(1, { x: 0, y: 0 }, { x: 90, y: 45 })
    expect(onAddStroke).toHaveBeenCalledTimes(1)
    const points: number[] = onAddStroke.mock.calls[0][0].points
    expect(points[0]).toBeGreaterThan(0)
    expect(points).toHaveLength(4)

    fireEvent.click(screen.getByRole('button', { name: 'تحريك السبورة' }))
    drag(2, { x: 0, y: 0 }, { x: 90, y: 45 })
    expect(onAddStroke).toHaveBeenCalledTimes(1)
  })

  it('treats a second finger as a pinch and drops the line the first one began', () => {
    const { onAddStroke, canvas, zoom } = setup('host')
    const initial = zoom()
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 100, button: 0 })
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 200, clientY: 100, button: 0 })
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 320, clientY: 100 })
    fireEvent.pointerUp(canvas, { pointerId: 1 })
    fireEvent.pointerUp(canvas, { pointerId: 2 })
    expect(onAddStroke).not.toHaveBeenCalled()
    expect(zoom()).not.toBe(initial)
  })

  it('sends a very long line in joined pieces', () => {
    const { onAddStroke, canvas } = setup('host')
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 0, clientY: 0, button: 0 })
    for (let i = 1; i <= 250; i += 1) fireEvent.pointerMove(canvas, { pointerId: 1, clientX: i * 4, clientY: (i % 2) * 8 })
    fireEvent.pointerUp(canvas, { pointerId: 1 })
    const [first, second] = onAddStroke.mock.calls.map(([line]) => line.points as number[])
    expect(first).toHaveLength(MAX_STROKE_VALUES)
    expect(second.slice(0, 2)).toEqual(first.slice(-2))
  })
})

describe('keeping the drawing in step', () => {
  const strokes = Array.from({ length: 200 }, (_, i) => stroke(`s${i}`, 100))

  it('splits a large drawing into packets that fit, with nothing lost', () => {
    const packets = syncPackets(true, strokes) as Extract<RoomDataPacket, { type: 'wb-sync' }>[]
    expect(packets.length).toBeGreaterThan(1)
    for (const packet of packets) expect(JSON.stringify(packet).length).toBeLessThan(MAX_SYNC_BYTES + 200)
    expect(packets.map((p) => p.append ?? false)).toEqual(packets.map((_, i) => i > 0))
    expect(packets.flatMap((p) => p.strokes)).toEqual(strokes)
    expect(syncPackets(false, [])).toEqual([{ type: 'wb-sync', open: false, strokes: [] }])
  })

  it('rebuilds the same drawing on a newcomer', () => {
    const { result } = renderHook(() => useWhiteboard('abc', 'participant', async () => {}))
    act(() => { result.current.receive({ type: 'wb-stroke', stroke: stroke('stale') }) })
    act(() => { for (const packet of syncPackets(true, strokes)) result.current.receive(packet) })
    expect(result.current.strokes.map((s) => s.id)).toEqual(strokes.map((s) => s.id))
  })
})
