import type { LivePacket } from './boardPackets'
import type { Shape } from './model'

/** The same limits the server applies; live drawing arrives straight from other participants. */
const MAX_COORDINATE = 10_000_000
const MAX_SIZE = 2_000
const MAX_PATH_NUMBERS = 8_000
const MAX_TEXT = 1_000

type Raw = Record<string, unknown>

export const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max
const isNumber = (value: unknown, max = MAX_COORDINATE): value is number =>
  typeof value === 'number' && Math.abs(value) <= max
const isPositive = (value: unknown, max = MAX_SIZE) => isNumber(value, max) && value > 0
const coordinates = (data: Raw, ...names: string[]) => names.every((name) => isNumber(data[name]))
const stroke = (data: Raw) => isText(data.color, 32) && isPositive(data.width)

/** Whether a value is complete enough to be drawn. */
export function isShape(value: unknown): value is Shape {
  if (!value || typeof value !== 'object') return false
  const data = value as Raw
  if (data.group !== undefined && !isText(data.group, 64)) return false
  switch (data.type) {
    case 'path': {
      const { points } = data
      return ['pen', 'highlighter', 'eraser'].includes(data.tool as string) && stroke(data)
        && Array.isArray(points) && points.length >= 2 && points.length <= MAX_PATH_NUMBERS
        && points.length % 2 === 0 && points.every((n) => isNumber(n))
    }
    case 'line': case 'arrow': case 'rect': case 'ellipse':
      return stroke(data) && coordinates(data, 'x1', 'y1', 'x2', 'y2')
    case 'text':
      return isText(data.color, 32) && isPositive(data.size) && coordinates(data, 'x', 'y') && isText(data.text, MAX_TEXT)
    case 'image':
      return isText(data.assetId, 64) && coordinates(data, 'x', 'y')
        && isPositive(data.w, MAX_COORDINATE) && isPositive(data.h, MAX_COORDINATE)
    default:
      return false
  }
}

/** The envelope of a live drawing packet; the shape inside is checked once its pieces are joined. */
export function isLivePacket(packet: LivePacket): boolean {
  if (!isText(packet.layer, 80)) return false
  if (packet.type === 'wb-laser') return Number.isFinite(packet.x) && Number.isFinite(packet.y)
  if (!isText(packet.id, 64) || !packet.data || typeof packet.data !== 'object') return false
  if (packet.data.type === 'path' && !Array.isArray(packet.data.points)) return false
  return packet.type !== 'wb-live' || (Number.isInteger(packet.from) && packet.from >= 0 && packet.from <= MAX_PATH_NUMBERS)
}
