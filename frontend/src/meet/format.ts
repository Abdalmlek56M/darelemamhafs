import type { MeetEvent, MeetFilter, MeetRecordingMode } from './types'
import { CAIRO_TIME_ZONE } from '../lib/cairoDate'

const CAIRO = CAIRO_TIME_ZONE

export { cairoDayKey } from '../lib/cairoDate'

/** Calendar times are stored in UTC and always displayed in Africa/Cairo (docs/01). */
export function cairoDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: CAIRO,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function cairoTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: CAIRO,
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export const filterLabels: Record<MeetFilter, string> = {
  all: 'الكل',
  linked: 'مرتبطة بحلقة',
  unlinked: 'غير مرتبطة',
  recording: 'ستُسجَّل',
  cancelled: 'ملغاة',
}

export const recordingModeLabels: Record<MeetRecordingMode, string> = {
  inherit: 'حسب اختيار الحلقة',
  force: 'تسجيل دائمًا',
  exclude: 'عدم التسجيل',
}

export function eventStatusLabel(event: MeetEvent): string {
  if (event.googleStatus === 'cancelled') return 'ملغى'
  if (event.googleStatus === 'tentative') return 'مبدئي'
  return 'مؤكد'
}

export function eventBadgeClass(event: MeetEvent): string {
  if (event.googleStatus === 'cancelled') return 'status-pill status-archived'
  return event.recordingEligible ? 'status-pill status-active' : 'status-pill status-archived'
}

export function recordingLabel(event: MeetEvent): string {
  if (event.googleStatus === 'cancelled') return 'ملغى'
  if (event.recordingMode === 'exclude') return 'مستبعد'
  if (event.recordingEligible) return 'سيُسجَّل'
  if (event.recordingMode === 'force') return 'إلزامي (بانتظار الربط)'
  return event.circleId ? 'الحلقة غير مختارة' : 'بانتظار الربط'
}

export function durationLabel(seconds: number | null) {
  if (!seconds || seconds <= 0) return '—'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

export function sizeLabel(bytes: number | null) {
  if (!bytes || bytes <= 0) return '—'
  const mb = bytes / (1024 * 1024)
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`
}
