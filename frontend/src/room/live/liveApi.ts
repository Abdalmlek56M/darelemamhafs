import { request } from '../../services/apiClient'
import type { BoardChanges, BoardOperation } from '../board/model'
import type { RecordingMode, RecordingStatus, RoomStateChange, VersionedRoomState } from './roomState'

export type LiveRecordingSnapshot = {
  enabled: boolean
  mode: RecordingMode
  paused: boolean
  status: RecordingStatus
  needsAcknowledgement: boolean
  canConfigure: boolean
}

export type LiveRecordingUpdateRequest = {
  action?: 'start' | 'pause' | 'resume' | 'stop'
  mode?: RecordingMode
  paused?: boolean
}

export type LiveRecordingUpdateResponse = {
  ok: boolean
  mode: RecordingMode
  paused: boolean
  status: RecordingStatus
}

/** The routes used from inside a running meeting, by accounts and guests alike. */
export type LiveApi = ReturnType<typeof createLiveApi>

export function createLiveApi(inviteCode: string, headers: () => Record<string, string> = () => ({})) {
  const base = `/api/v1/rooms/${encodeURIComponent(inviteCode)}/live`
  const get = <T>(path: string) => request<T>(`${base}${path}`, { headers: headers() })
  const post = <T>(path: string, body: unknown) =>
    request<T>(`${base}${path}`, { method: 'POST', body: JSON.stringify(body), headers: headers() })
  const put = <T>(path: string, body: unknown) =>
    request<T>(`${base}${path}`, { method: 'PUT', body: JSON.stringify(body), headers: headers() })

  return {
    getState: () => get<VersionedRoomState>('/state'),
    changeState: (change: RoomStateChange) => post<VersionedRoomState>('/state', change),
    getRecording: () => get<LiveRecordingSnapshot>('/recording'),
    ackRecording: () => post<LiveRecordingUpdateResponse>('/recording/ack', {}),
    updateRecording: (body: LiveRecordingUpdateRequest) => put<LiveRecordingUpdateResponse>('/recording', body),
    sendChat: (id: string, text: string) => post<{ ok: boolean }>('/chat', { id, text }),
    runCommand: (name: string) => post<{ ok: boolean }>('/command', { name }),
    readBoard: (since: number) => get<BoardChanges>(`/board?since=${since}`),
    saveBoard: (ops: BoardOperation[]) => post<{ rev: number }>('/board', { ops }),
    clearBoard: (layer: string) => post<{ rev: number }>('/board/clear', { layer }),
    uploadImage: async (image: Blob) => {
      const response = await fetch(`${base}/assets`, {
        method: 'POST', body: image, credentials: 'include', headers: { ...headers(), 'Content-Type': image.type },
      })
      const body = await response.json().catch(() => ({})) as { id?: string; message?: string }
      if (!response.ok || !body.id) throw new Error(body.message ?? 'تعذر رفع الصورة.')
      return body.id
    },
    readImage: async (assetId: string) => {
      const response = await fetch(`${base}/assets/${assetId}`, { credentials: 'include', headers: headers() })
      if (!response.ok) throw new Error('تعذر تحميل الصورة.')
      return await response.blob()
    },
  }
}
