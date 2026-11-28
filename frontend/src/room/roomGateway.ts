import { guestApi } from './guestApi'
import { roomApi } from './roomApi'
import type { RoomMetaResponse, RoomTokenResponse } from './roomTypes'

export type AttendanceKind = 'join' | 'heartbeat' | 'leave'

/** How this visitor talks to the room: with their account, or with a guest key. */
export type RoomGateway = {
  guest: boolean
  getMeta: () => Promise<RoomMetaResponse>
  requestToken: () => Promise<RoomTokenResponse>
  attendance: (kind: AttendanceKind) => Promise<unknown>
}

export const accountGateway = (inviteCode: string): RoomGateway => ({
  guest: false,
  getMeta: () => roomApi.getMeta(inviteCode),
  requestToken: () => roomApi.requestToken(inviteCode),
  attendance: (kind) => roomApi.attendanceEvent(inviteCode, kind),
})

export const guestSeatGateway = (inviteCode: string, key: string): RoomGateway => ({
  guest: true,
  getMeta: () => guestApi.getMeta(inviteCode, key),
  requestToken: () => guestApi.requestToken(inviteCode, key),
  attendance: (kind) => guestApi.attendanceEvent(inviteCode, key, kind),
})
