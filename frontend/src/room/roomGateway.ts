import { guestApi } from './guestApi'
import { roomApi } from './roomApi'
import type { RoomMetaResponse, RoomTokenResponse } from './roomTypes'

export type AttendanceKind = 'join' | 'heartbeat' | 'leave'

/** How this visitor talks to the room: with their account, or with a guest key. */
export type RoomGateway = {
  guest: boolean
  /** Proves who a guest is on the in-meeting routes; accounts use their session. */
  headers: () => Record<string, string>
  getMeta: () => Promise<RoomMetaResponse>
  requestToken: () => Promise<RoomTokenResponse>
  attendance: (kind: AttendanceKind) => Promise<unknown>
}

export const accountGateway = (inviteCode: string): RoomGateway => ({
  guest: false,
  headers: () => ({}),
  getMeta: () => roomApi.getMeta(inviteCode),
  requestToken: () => roomApi.requestToken(inviteCode),
  attendance: (kind) => roomApi.attendanceEvent(inviteCode, kind),
})

export const guestSeatGateway = (inviteCode: string, key: string): RoomGateway => ({
  guest: true,
  headers: () => ({ 'X-Guest-Key': key }),
  getMeta: () => guestApi.getMeta(inviteCode, key),
  requestToken: () => guestApi.requestToken(inviteCode, key),
  attendance: (kind) => guestApi.attendanceEvent(inviteCode, key, kind),
})
