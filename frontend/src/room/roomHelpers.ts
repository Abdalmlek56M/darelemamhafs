import { DisconnectReason, Track, type Participant } from 'livekit-client'
import type { LiveParticipantTile, RaisedHands, RoomParticipantRecord } from './roomTypes'
import { isGuestParticipant, isHostParticipant } from './roomPermissions'

export type DisconnectOutcome =
  | { kind: 'ended' }
  | { kind: 'removed' }
  | { kind: 'duplicate' }
  | { kind: 'local' }

export const WHITEBOARD_CAPTURE_TRACK_NAME = 'dar-whiteboard-capture'

export type PublishKind = 'microphone' | 'camera' | 'screen'
export type ScreenShareSupport = 'ok' | 'insecure' | 'unsupported'

export const HOST_MUTED_NOTICE = 'المضيف كتم صوتك'
export const SPEAK_ALLOWED_NOTICE = 'المضيف سمح لك بالتحدث. اضغط على الميكروفون للكلام.'
export const SPEAKING_NOW_NOTICE = 'المضيف سمح لك بالتحدث. الميكروفون مفتوح الآن.'
export const SCREEN_SHARE_INSECURE_NOTICE =
  'مشاركة الشاشة تعمل فقط عبر اتصال آمن (HTTPS). افتح رابط الغرفة بعنوان يبدأ بـ https:// ثم حاول مرة أخرى.'
export const SCREEN_AUDIO_MISSING_NOTICE =
  'الشاشة تُشارَك بدون صوت. لمشاركة الصوت استخدم Chrome أو Edge على الحاسوب، واختر «تبويب» أو الشاشة كاملة وفعّل «مشاركة الصوت».'
export const SCREEN_SHARE_UNSUPPORTED_NOTICE =
  'مشاركة الشاشة غير متاحة من متصفح الهاتف (قيود نظام Android و iOS). لمشاركة شاشتك افتح الحلقة من جهاز كمبيوتر أو لابتوب (Chrome / Edge).'
const SCREEN_SHARE_FAILED_NOTICE = 'تعذرت مشاركة الشاشة. تأكد من السماح بالمشاركة ثم حاول مرة أخرى.'

export function buildTile(p: Participant, isLocal: boolean): LiveParticipantTile {
  const camPub = p.getTrackPublication(Track.Source.Camera)
  const micPub = p.getTrackPublication(Track.Source.Microphone)
  const rawScreenPub = p.getTrackPublication(Track.Source.ScreenShare)
  const screenPub = rawScreenPub?.trackName === WHITEBOARD_CAPTURE_TRACK_NAME ? undefined : rawScreenPub
  const screenAudio = p.getTrackPublication(Track.Source.ScreenShareAudio)
  return {
    identity: p.identity,
    name: p.name || p.identity,
    isLocal,
    isHost: isHostParticipant(p),
    isGuest: isGuestParticipant(p),
    micEnabled: Boolean(micPub && !micPub.isMuted),
    cameraEnabled: Boolean(camPub && !camPub.isMuted),
    screenEnabled: Boolean(screenPub && !screenPub.isMuted),
    videoTrack: camPub?.track && !camPub.isMuted ? camPub.track : null,
    screenTrack: screenPub?.track && !screenPub.isMuted && screenPub.track.mediaStreamTrack?.readyState !== 'ended'
      ? screenPub.track
      : null,
    audioTrack: !isLocal && micPub?.track && !micPub.isMuted ? micPub.track : null,
    screenAudioTrack: !isLocal && screenAudio?.track && !screenAudio.isMuted ? screenAudio.track : null,
    screenSid: screenPub?.trackSid,
    isSpeaking: Boolean(p.isSpeaking && micPub && !micPub.isMuted),
  }
}

export function resolveDisconnectOutcome(reason?: DisconnectReason): DisconnectOutcome {
  if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
    return { kind: 'removed' }
  }
  if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
    return { kind: 'duplicate' }
  }
  if (reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.ROOM_CLOSED) {
    return { kind: 'ended' }
  }
  return { kind: 'local' }
}

/** People in the room with a hand up, earliest first. */
export function raisedHandQueue(tiles: LiveParticipantTile[], hands: RaisedHands): LiveParticipantTile[] {
  return tiles.filter((t) => hands[t.identity] !== undefined)
    .sort((a, b) => hands[a.identity] - hands[b.identity])
}

/** People asking to enter right now. */
export function waitingParticipants(list: RoomParticipantRecord[]): RoomParticipantRecord[] {
  return list.filter((p) => p.admissionStatus === 'pending' && p.isWaiting)
}

/** Removed or denied people the host can still let back in (bans are final). */
export function blockedParticipants(list: RoomParticipantRecord[]): RoomParticipantRecord[] {
  return list.filter((p) => p.admissionStatus === 'denied'
    || (p.removed && p.admissionStatus === 'pending' && !p.isWaiting))
}

/** Decides whether getDisplayMedia can work at all (secure page + browser support). */
export function getScreenShareSupport(env?: { secure: boolean; hasApi: boolean }): ScreenShareSupport {
  const secure = env?.secure ?? (typeof window === 'undefined' ? true : window.isSecureContext !== false)
  const hasApi = env?.hasApi
    ?? Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia)
  if (!secure) return 'insecure'
  return hasApi ? 'ok' : 'unsupported'
}

export function screenShareSupportNotice(support: ScreenShareSupport): string {
  if (support === 'insecure') return SCREEN_SHARE_INSECURE_NOTICE
  if (support === 'unsupported') return SCREEN_SHARE_UNSUPPORTED_NOTICE
  return ''
}

function errorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) return String((err as { name: unknown }).name)
  return ''
}

/**
 * Maps a failed publish attempt to a friendly Arabic notice.
 * Returns null when the user simply dismissed the browser picker (no message needed).
 */
export function formatPublishError(kind: PublishKind, err: unknown, hostMuted: boolean): string | null {
  const name = errorName(err)
  const lowered = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase()

  if (kind === 'screen') {
    if (name === 'NotAllowedError' || name === 'AbortError') return null
    const support = getScreenShareSupport()
    if (support !== 'ok') return screenShareSupportNotice(support)
    if (name === 'NotSupportedError' || name === 'TypeError') return SCREEN_SHARE_UNSUPPORTED_NOTICE
    return SCREEN_SHARE_FAILED_NOTICE
  }

  if (kind === 'microphone') {
    if (hostMuted) return HOST_MUTED_NOTICE
    if (name === 'NotAllowedError') return 'تم رفض إذن الميكروفون. اسمح للمتصفح باستخدام الميكروفون من إعدادات الموقع.'
    if (name === 'NotFoundError') return 'لم يتم العثور على ميكروفون على هذا الجهاز.'
    if (lowered.includes('permission') || lowered.includes('publish')) return HOST_MUTED_NOTICE
    return 'تعذر تشغيل الميكروفون.'
  }

  if (name === 'NotAllowedError') return 'تم رفض إذن الكاميرا. اسمح للمتصفح باستخدام الكاميرا من إعدادات الموقع.'
  if (name === 'NotFoundError') return 'لم يتم العثور على كاميرا على هذا الجهاز.'
  return 'تعذر تشغيل الكاميرا.'
}
