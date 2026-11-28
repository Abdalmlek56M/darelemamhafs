import { request } from '../services/apiClient'
import type { RoomMetaResponse, RoomTokenResponse } from './roomTypes'

export type GuestMetaResponse = RoomMetaResponse & {
  /** This browser's key still belongs to a seat in the room. */
  known: boolean
}

const base = (inviteCode: string) => `/api/v1/rooms/${encodeURIComponent(inviteCode)}/guest`
// The key travels in a header so it never appears in an address or a server log.
const keyed = (key: string | null): Record<string, string> => (key ? { 'X-Guest-Key': key } : {})

/** The anonymous routes of a room the host opened to guests. */
export const guestApi = {
  getMeta: (inviteCode: string, key: string | null) =>
    request<GuestMetaResponse>(base(inviteCode), { headers: keyed(key) }),

  join: (inviteCode: string, name: string) =>
    request<{ guestKey: string }>(`${base(inviteCode)}/join`, { method: 'POST', body: JSON.stringify({ name }) }),

  requestToken: (inviteCode: string, key: string) =>
    request<RoomTokenResponse>(`${base(inviteCode)}/token`, { method: 'POST', headers: keyed(key) }),

  attendanceEvent: (inviteCode: string, key: string, kind: 'join' | 'heartbeat' | 'leave') =>
    request<{ ok: boolean; attendedSeconds: number }>(`${base(inviteCode)}/attendance/${kind}`, {
      method: 'POST', headers: keyed(key),
    }),
}
