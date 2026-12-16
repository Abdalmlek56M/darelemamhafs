import { request } from '../services/apiClient'

export type PublicCircleInvite = {
  circleId: string
  circleName: string
  circleCode: string | null
  teacherName: string | null
  scheduleText: string | null
  circleType: string
  isChildren: boolean
  description: string | null
  inviteEnabled: boolean
  isActive: boolean
  authenticated: boolean
  profileCompleted: boolean
  studentAccount: boolean
  membershipStatus: 'none' | 'member' | 'pending' | 'rejected'
  pendingRequestId: string | null
  reviewNote: string | null
  audienceGender?: 'female' | 'male' | null
  genderMismatch?: boolean
}

export type CircleInviteSettings = {
  circleId: string
  circleName: string
  inviteCode: string
  inviteEnabled: boolean
  chatLocked: boolean
  description: string | null
}

export type CircleJoinRequest = {
  id: string
  circleId: string
  circleName: string
  userId: string
  applicantName: string
  applicantEmail: string | null
  country: string | null
  nationality: string | null
  dateOfBirth: string | null
  phone: string | null
  whatsappPhone: string | null
  telegramHandle: string | null
  nativeLanguage: string | null
  maritalStatus: string | null
  note: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  reviewNote: string | null
  createdAt: string
  reviewedAt: string | null
}

export type MyJoinRequest = {
  id: string
  circleId: string
  circleName: string
  teacherName: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  note: string | null
  reviewNote: string | null
  createdAt: string
  reviewedAt: string | null
}

export type CircleMessage = {
  id: string
  circleId: string
  authorUserId: string
  authorName: string
  authorRole: string
  body: string
  isPinned: boolean
  createdAt: string
}

export type CirclePostKind = 'announcement' | 'lesson' | 'assignment' | 'resource'

export type CirclePost = {
  id: string
  circleId: string
  authorUserId: string
  authorName: string
  authorRole: string
  kind: CirclePostKind
  title: string
  body: string | null
  linkUrl: string | null
  attachmentName: string | null
  attachmentMime: string | null
  attachmentSize: number | null
  hasAttachment: boolean
  isPinned: boolean
  createdAt: string
}

export type CircleHubSummary = {
  circleId: string
  circleName: string
  circleCode: string | null
  teacherName: string | null
  scheduleText: string | null
  description: string | null
  circleType: string
  isChildren: boolean
  isActive: boolean
  chatLocked: boolean
  inviteEnabled: boolean
  inviteCode: string | null
  canModerate: boolean
  canApproveRequests: boolean
  canPostChat: boolean
  activeStudentCount: number
  pendingRequestCount: number
  liveRoomCode: string | null
  posts: CirclePost[]
  messages: CircleMessage[]
}

export function buildInviteUrl(inviteCode: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/join/${encodeURIComponent(inviteCode)}`
}

export const circleHubApi = {
  getPublicInvite: (code: string) =>
    request<PublicCircleInvite>(`/api/v1/circles/invite/${encodeURIComponent(code)}`),

  submitJoinRequest: (code: string, note?: string) =>
    request<MyJoinRequest>(`/api/v1/circles/invite/${encodeURIComponent(code)}/request`, {
      method: 'POST',
      body: JSON.stringify({ note: note?.trim() || null }),
    }),

  listMyRequests: () => request<MyJoinRequest[]>('/api/v1/circles/my-requests'),

  listJoinRequests: (params?: { status?: string; circleId?: string }) => {
    const qs = new URLSearchParams()
    if (params?.status) qs.set('status', params.status)
    if (params?.circleId) qs.set('circleId', params.circleId)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<CircleJoinRequest[]>(`/api/v1/circles/join-requests${suffix}`)
  },

  approveJoinRequest: (requestId: string, reviewNote?: string) =>
    request<CircleJoinRequest>(`/api/v1/circles/join-requests/${requestId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reviewNote: reviewNote?.trim() || null }),
    }),

  rejectJoinRequest: (requestId: string, reviewNote?: string) =>
    request<CircleJoinRequest>(`/api/v1/circles/join-requests/${requestId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reviewNote: reviewNote?.trim() || null }),
    }),

  getInviteSettings: (circleId: string) =>
    request<CircleInviteSettings>(`/api/v1/circles/${circleId}/invite`),

  updateInviteSettings: (circleId: string, body: { inviteEnabled?: boolean; regenerateCode?: boolean; description?: string | null }) =>
    request<CircleInviteSettings>(`/api/v1/circles/${circleId}/invite`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  getHub: (circleId: string) => request<CircleHubSummary>(`/api/v1/circles/${circleId}/hub`),

  listMessages: (circleId: string) => request<CircleMessage[]>(`/api/v1/circles/${circleId}/messages`),

  postMessage: (circleId: string, body: string) =>
    request<CircleMessage>(`/api/v1/circles/${circleId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  setChatLock: (circleId: string, locked: boolean) =>
    request<{ locked: boolean }>(`/api/v1/circles/${circleId}/chat-lock`, {
      method: 'PUT',
      body: JSON.stringify({ locked }),
    }),

  togglePinMessage: (circleId: string, messageId: string) =>
    request<void>(`/api/v1/circles/${circleId}/messages/${messageId}/pin`, { method: 'POST' }),

  deleteMessage: (circleId: string, messageId: string) =>
    request<void>(`/api/v1/circles/${circleId}/messages/${messageId}`, { method: 'DELETE' }),

  listPosts: (circleId: string) => request<CirclePost[]>(`/api/v1/circles/${circleId}/posts`),

  createPost: async (
    circleId: string,
    input: { kind: CirclePostKind; title: string; body?: string; linkUrl?: string; isPinned?: boolean; file?: File | null },
  ): Promise<CirclePost> => {
    if (input.file) {
      const form = new FormData()
      form.append('kind', input.kind)
      form.append('title', input.title)
      if (input.body) form.append('body', input.body)
      if (input.linkUrl) form.append('linkUrl', input.linkUrl)
      form.append('isPinned', String(Boolean(input.isPinned)))
      form.append('file', input.file)
      const res = await fetch(`/api/v1/circles/${circleId}/posts`, {
        method: 'POST',
        credentials: 'include',
        body: form,
      })
      if (!res.ok) {
        let message = 'تعذّر نشر المحتوى.'
        try {
          const data = await res.json() as { detail?: string; title?: string; message?: string }
          message = data.detail || data.message || data.title || message
        } catch { /* ignore */ }
        throw new Error(message)
      }
      return res.json() as Promise<CirclePost>
    }
    return request<CirclePost>(`/api/v1/circles/${circleId}/posts`, {
      method: 'POST',
      body: JSON.stringify({
        kind: input.kind,
        title: input.title,
        body: input.body || null,
        linkUrl: input.linkUrl || null,
        isPinned: Boolean(input.isPinned),
      }),
    })
  },

  deletePost: (circleId: string, postId: string) =>
    request<void>(`/api/v1/circles/${circleId}/posts/${postId}`, { method: 'DELETE' }),

  postFileUrl: (circleId: string, postId: string, download = false) =>
    `/api/v1/circles/${circleId}/posts/${postId}/file${download ? '?download=true' : ''}`,
}
