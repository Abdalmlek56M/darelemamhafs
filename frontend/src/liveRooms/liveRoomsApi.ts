import { request } from '../services/apiClient'

export type StaffLiveRoom = { title: string; circleId: string; circleName: string; participants: number; joinPath: string }
export type HomeLiveRoom = {
  title: string
  circleName: string
  participants: number
  canEnter: boolean
  /** Absent for someone who may not enter. */
  joinPath: string | null
}
export type RoomMode = 'open' | 'scheduled'
export type CircleRoomSettings = { roomMode: RoomMode; listedOnHome: boolean; canChangeListing: boolean; isChildren?: boolean }

export const liveRoomsApi = {
  staff: () => request<{ rooms: StaffLiveRoom[] }>('/api/v1/rooms/live'),
  home: () => request<{ rooms: HomeLiveRoom[] }>('/api/v1/rooms/home'),
  getSettings: (circleId: string) => request<CircleRoomSettings>(`/api/v1/rooms/circle/${circleId}/settings`),
  saveSettings: (circleId: string, settings: { roomMode: RoomMode; listedOnHome: boolean }) =>
    request<CircleRoomSettings>(`/api/v1/rooms/circle/${circleId}/settings`, { method: 'PUT', body: JSON.stringify(settings) }),
}
